import { scheduleAuthEmail } from "@/modules/email/schedule";
import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { resolveAdminWorkspace } from "@/modules/auth/admin-workspace";
import { invitationEncryptionConfigured } from "@/modules/auth/invitation-seal";
import { queueManagerInvitation } from "@/modules/auth/manager-invitations";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import type { AuthTokenRecord, MembershipRecord } from "@/modules/auth/types";
import type { EmailDeliveryRecord } from "@/modules/email/types";
import type { WeddingRecord } from "@/modules/weddings/types";
import { emailDeliveryMode } from "@/modules/email/provider";
import {
  managerInviteIsRateLimited,
  recordManagerInviteAttempt,
} from "@/modules/auth/rate-limit";

function response(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string; membershipId: string }> },
) {
  if (!requestHasSameOrigin(request))
    return response(403, "ORIGIN_REJECTED", "Request not authorized.");
  if (isDemoMode())
    return response(
      503,
      "DEMO_MODE",
      "Manager invitations are unavailable in demo mode.",
    );
  const { weddingId, membershipId } = await params;
  if (!ObjectId.isValid(weddingId) || !ObjectId.isValid(membershipId)) {
    return response(400, "INVALID_REQUEST", "Invalid identifier.");
  }
  const access = await resolveAdminWorkspace(weddingId);
  if (!access.ok) {
    const status =
      access.reason === "unavailable"
        ? 503
        : access.reason === "unauthenticated"
          ? 401
          : 403;
    return response(
      status,
      access.reason.toUpperCase(),
      "Request not authorized.",
    );
  }
  const forwarded = request.headers.get("x-forwarded-for");
  const clientIp =
    request.headers.get("x-real-ip") ??
    forwarded?.split(",").at(-1)?.trim() ??
    "unknown";
  if (managerInviteIsRateLimited(access.context.user.id, clientIp)) {
    return response(
      429,
      "RATE_LIMITED",
      "Too many invitations. Try again later.",
    );
  }
  recordManagerInviteAttempt(access.context.user.id, clientIp);
  if (!invitationEncryptionConfigured() || emailDeliveryMode() === "unavailable") {
    return response(
      503,
      "INVITATION_DELIVERY_UNAVAILABLE",
      "Configure Resend email delivery and the private token-encryption key before inviting Managers.",
    );
  }

  const weddingObjectId = new ObjectId(weddingId);
  const membershipObjectId = new ObjectId(membershipId);
  const now = new Date();
  try {
    const db = await getDatabase();
    const client = await getMongoClient();
    const wedding = await db
      .collection<WeddingRecord>(collections.weddings)
      .findOne({
        _id: weddingObjectId,
        lifecycle: "active",
      });
    if (!wedding)
      return response(404, "WEDDING_NOT_FOUND", "Workspace not found.");

    const session = client.startSession();
    try {
      const result = await session.withTransaction(async () => {
        const memberships = db.collection<MembershipRecord>(
          collections.memberships,
        );
        const membership = await memberships.findOne(
          {
            _id: membershipObjectId,
            weddingId: weddingObjectId,
            role: { $in: ["admin", "manager"] },
          },
          { session },
        );
        if (!membership || membership.userId)
          throw new Error("MEMBERSHIP_NOT_PENDING");
        if (
          membership.status !== "invited" &&
          membership.status !== "revoked"
        ) {
          throw new Error("MEMBERSHIP_NOT_PENDING");
        }
        const updated = await memberships.updateOne(
          {
            _id: membershipObjectId,
            weddingId: weddingObjectId,
            status: membership.status,
          },
          {
            $set: { status: "invited", updatedAt: now },
            $unset: { revokedAt: "" },
          },
          { session },
        );
        if (updated.matchedCount !== 1)
          throw new Error("MEMBERSHIP_NOT_PENDING");
        await db
          .collection<AuthTokenRecord>(collections.authTokens)
          .updateMany(
            {
              membershipId: membershipObjectId,
              purpose: { $in: ["manager_invite", "admin_invite"] },
              usedAt: null,
            },
            { $set: { usedAt: now } },
            { session },
          );
        const previousDelivery = await db
          .collection<EmailDeliveryRecord>(collections.emailDeliveries)
          .findOne(
            {
              weddingId: weddingObjectId,
              recipientEmail: membership.emailNormalized,
              template: "manager_invitation",
            },
            { sort: { createdAt: -1 }, session },
          );
        const invitation = await queueManagerInvitation({
          db,
          session,
          wedding,
          membership: { ...membership, status: "invited", updatedAt: now },
          recipientName: previousDelivery?.recipientName || "there",
        });
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: weddingObjectId,
            actorId: access.context.user.id,
            action: "manager.invitation_resent",
            entityType: "membership",
            entityId: membershipObjectId,
            summary: { role: "manager" },
            createdAt: now,
          },
          { session },
        );
        return invitation;
      });
      if (!result)
        return response(
          503,
          "INVITATION_FAILED",
          "The invitation could not be queued.",
        );
      scheduleAuthEmail(result.deliveryId);
      return NextResponse.json(
        {
          data: {
            membershipId,
            status: "invited",
            emailStatus: "queued",
            expiresAt: result.expiresAt.toISOString(),
          },
        },
        { status: 202 },
      );
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "MEMBERSHIP_NOT_PENDING"
      ) {
        return response(
          409,
          "MEMBERSHIP_NOT_PENDING",
          "This Manager cannot receive another setup link.",
        );
      }
      throw error;
    } finally {
      await session.endSession();
    }
  } catch {
    return response(
      503,
      "INVITATION_FAILED",
      "The invitation could not be queued. Check database availability.",
    );
  }
}

export const runtime = "nodejs";

export const maxDuration = 60;
