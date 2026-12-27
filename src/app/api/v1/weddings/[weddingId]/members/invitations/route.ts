import { scheduleAuthEmail } from "@/modules/email/schedule";
import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { resolveAdminWorkspace } from "@/modules/auth/admin-workspace";
import { invitationEncryptionConfigured } from "@/modules/auth/invitation-seal";
import { isValidEmail, normalizeEmail } from "@/modules/auth/server";
import { queueManagerInvitation } from "@/modules/auth/manager-invitations";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import type { MembershipRecord } from "@/modules/auth/types";
import type { WeddingRecord } from "@/modules/weddings/types";
import { emailDeliveryMode } from "@/modules/email/provider";
import {
  managerInviteIsRateLimited,
  recordManagerInviteAttempt,
} from "@/modules/auth/rate-limit";

function getClientIp(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for");
  const address = forwarded?.split(",").at(-1)?.trim();
  return request.headers.get("x-real-ip") ?? address ?? "unknown";
}

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string }> },
) {
  if (!requestHasSameOrigin(request)) {
    return errorResponse(403, "ORIGIN_REJECTED", "Request not authorized.");
  }
  if (isDemoMode()) {
    return errorResponse(
      503,
      "DEMO_MODE",
      "Manager invitations are unavailable in demo mode.",
    );
  }
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    return errorResponse(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Send a JSON invitation request.",
    );
  }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 8192) {
    return errorResponse(
      413,
      "PAYLOAD_TOO_LARGE",
      "The request could not be completed.",
    );
  }

  const { weddingId } = await params;
  if (!ObjectId.isValid(weddingId)) {
    return errorResponse(400, "INVALID_REQUEST", "Invalid wedding identifier.");
  }
  const access = await resolveAdminWorkspace(weddingId);
  if (!access.ok) {
    const status =
      access.reason === "unavailable"
        ? 503
        : access.reason === "unauthenticated"
          ? 401
          : 403;
    return errorResponse(
      status,
      access.reason.toUpperCase(),
      "Request not authorized.",
    );
  }
  const clientIp = getClientIp(request);
  if (managerInviteIsRateLimited(access.context.user.id, clientIp)) {
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: "Too many invitations. Try again later.",
        },
      },
      { status: 429, headers: { "Retry-After": "900" } },
    );
  }
  recordManagerInviteAttempt(access.context.user.id, clientIp);

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 8192) {
      return errorResponse(
        413,
        "PAYLOAD_TOO_LARGE",
        "The request could not be completed.",
      );
    }
    body = JSON.parse(raw);
  } catch {
    return errorResponse(
      400,
      "INVALID_REQUEST",
      "Enter a name and valid email address.",
    );
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return errorResponse(
      400,
      "INVALID_REQUEST",
      "Enter a name and valid email address.",
    );
  }
  const { displayName, email, role = "manager" } = body as Record<string, unknown>;
  if (
    typeof displayName !== "string" ||
    !displayName.trim() ||
    displayName.trim().length > 100 ||
    typeof email !== "string" ||
    !isValidEmail(email.trim()) || (role !== "admin" && role !== "manager")
  ) {
    return errorResponse(
      400,
      "INVALID_REQUEST",
      "Enter a name and valid email address.",
    );
  }
  if (!invitationEncryptionConfigured() || emailDeliveryMode() === "unavailable") {
    return errorResponse(
      503,
      "INVITATION_DELIVERY_UNAVAILABLE",
      "Configure Resend email delivery and the private token-encryption key before inviting Managers.",
    );
  }

  const emailNormalized = normalizeEmail(email);
  const now = new Date();
  const weddingObjectId = new ObjectId(weddingId);
  const membership: MembershipRecord = {
    _id: new ObjectId(),
    weddingId: weddingObjectId,
    emailNormalized,
    role,
    status: "invited",
    invitedBy: access.context.user.id,
    activatedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const db = await getDatabase();
    const client = await getMongoClient();
    const wedding = await db
      .collection<WeddingRecord>(collections.weddings)
      .findOne({ _id: weddingObjectId, lifecycle: "active" });
    if (!wedding)
      return errorResponse(404, "WEDDING_NOT_FOUND", "Workspace not found.");

    const session = client.startSession();
    try {
      const result = await session.withTransaction(async () => {
        const existing = await db
          .collection<MembershipRecord>(collections.memberships)
          .findOne(
            { weddingId: weddingObjectId, emailNormalized },
            { session },
          );
        if (existing) throw new Error("MEMBERSHIP_EXISTS");
        await db
          .collection<MembershipRecord>(collections.memberships)
          .insertOne(membership, { session });
        const invitation = await queueManagerInvitation({
          db,
          session,
          wedding,
          membership,
          recipientName: displayName.trim(),
        });
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: weddingObjectId,
            actorId: access.context.user.id,
            action: "team.invited",
            entityType: "membership",
            entityId: membership._id,
            summary: { role },
            createdAt: now,
          },
          { session },
        );
        return invitation;
      });
      if (!result)
        return errorResponse(
          503,
          "INVITATION_FAILED",
          "The invitation could not be created.",
        );
      scheduleAuthEmail(result.deliveryId);
      return NextResponse.json(
        {
          data: {
            membershipId: membership._id.toHexString(),
            status: "invited",
            emailStatus: "queued",
            expiresAt: result.expiresAt.toISOString(),
          },
        },
        { status: 202 },
      );
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof Error && error.message === "MEMBERSHIP_EXISTS") {
      return errorResponse(
        409,
        "MEMBERSHIP_EXISTS",
        "This email already has a membership in this workspace.",
      );
    }
    if ((error as { code?: number } | null)?.code === 11000) {
      return errorResponse(
        409,
        "MEMBERSHIP_EXISTS",
        "This email already has a membership in this workspace.",
      );
    }
    return errorResponse(
      503,
      "INVITATION_FAILED",
      "The invitation could not be created. Check database availability.",
    );
  }
}

export const runtime = "nodejs";

export const maxDuration = 60;
