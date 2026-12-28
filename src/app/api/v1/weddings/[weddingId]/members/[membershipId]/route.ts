import { unassignOpenTasks } from "@/modules/tasks/service";
import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { resolveAdminWorkspace } from "@/modules/auth/admin-workspace";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import type { AuthTokenRecord, MembershipRecord } from "@/modules/auth/types";

function response(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string; membershipId: string }> },
) {
  if (!requestHasSameOrigin(request))
    return response(403, "ORIGIN_REJECTED", "Request not authorized.");
  if (isDemoMode())
    return response(
      503,
      "DEMO_MODE",
      "Member management is unavailable in demo mode.",
    );
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    return response(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Send a JSON member update.",
    );
  }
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

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 4096)
      return response(
        413,
        "PAYLOAD_TOO_LARGE",
        "The request could not be completed.",
      );
    body = JSON.parse(raw);
  } catch {
    return response(400, "INVALID_REQUEST", "Choose active or revoked status.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return response(400, "INVALID_REQUEST", "Choose active or revoked status.");
  }
  const { status: nextStatus } = body as Record<string, unknown>;
  if (nextStatus !== "active" && nextStatus !== "revoked") {
    return response(400, "INVALID_REQUEST", "Choose active or revoked status.");
  }

  const weddingObjectId = new ObjectId(weddingId);
  const membershipObjectId = new ObjectId(membershipId);
  const now = new Date();
  try {
    const db = await getDatabase();
    const client = await getMongoClient();
    const session = client.startSession();
    try {
      const changed = await session.withTransaction(async () => {
        const memberships = db.collection<MembershipRecord>(
          collections.memberships,
        );
        const membership = await memberships.findOne(
          {
            _id: membershipObjectId,
            weddingId: weddingObjectId,
            $or: [
              { role: "manager" },
              { role: "admin", userId: null, status: { $in: ["invited", "revoked"] } },
            ],
          },
          { session },
        );
        if (!membership) throw new Error("MEMBERSHIP_NOT_FOUND");
        if (nextStatus === "active" && !membership.userId) {
          throw new Error("MANAGER_NOT_ACTIVATED");
        }
        if (membership.status === nextStatus) return false;

        await memberships.updateOne(
          {
            _id: membershipObjectId,
            weddingId: weddingObjectId,
            role: membership.role,
          },
          {
            $set: {
              status: nextStatus,
              updatedAt: now,
              ...(nextStatus === "active"
                ? { activatedAt: now }
                : { revokedAt: now }),
            },
            ...(nextStatus === "active" ? { $unset: { revokedAt: "" } } : {}),
          },
          { session },
        );
        if (nextStatus === "revoked") {
          await unassignOpenTasks(db, session, weddingObjectId, membershipObjectId, access.context.user.id, now);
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
        }
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: weddingObjectId,
            actorId: access.context.user.id,
            action:
              nextStatus === "revoked"
                ? "manager.revoked"
                : "manager.reactivated",
            entityType: "membership",
            entityId: membershipObjectId,
            summary: { role: membership.role },
            createdAt: now,
          },
          { session },
        );
        return true;
      });
      return NextResponse.json({
        data: { membershipId, status: changed ? nextStatus : undefined },
      });
    } catch (error) {
      if (error instanceof Error && error.message === "MEMBERSHIP_NOT_FOUND") {
        return response(
          404,
          "MEMBERSHIP_NOT_FOUND",
          "Manager membership not found.",
        );
      }
      if (error instanceof Error && error.message === "MANAGER_NOT_ACTIVATED") {
        return response(
          409,
          "MANAGER_NOT_ACTIVATED",
          "A Manager must accept the invitation before access can be restored.",
        );
      }
      throw error;
    } finally {
      await session.endSession();
    }
  } catch {
    return response(
      503,
      "MEMBERSHIP_UPDATE_FAILED",
      "Member status could not be changed. Check database availability.",
    );
  }
}

export const runtime = "nodejs";
