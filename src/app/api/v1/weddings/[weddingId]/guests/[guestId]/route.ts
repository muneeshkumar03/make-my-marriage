import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { resolveHouseholdWorkspace } from "@/modules/guests/api-access";
import { serializeGuest } from "@/modules/guests/serialization";
import type { GuestRecord } from "@/modules/guests/types";
import { parseGuestContactPatch } from "@/modules/guests/validation";

export const runtime = "nodejs";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

async function resolve(weddingId: string, guestId: string) {
  const access = await resolveHouseholdWorkspace(weddingId);
  if (!access.ok) {
    const status = access.reason === "demo" || access.reason === "unavailable" ? 503 : access.reason === "unauthenticated" ? 401 : access.reason === "forbidden" ? 403 : 400;
    return { error: errorResponse(status, access.reason.toUpperCase(), "Request not authorized.") };
  }
  if (!ObjectId.isValid(guestId)) {
    return { error: errorResponse(400, "INVALID_REQUEST", "Invalid guest identifier.") };
  }
  return { workspace: access.workspace, guestObjectId: new ObjectId(guestId) };
}

async function readBody(request: NextRequest) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return { error: errorResponse(415, "UNSUPPORTED_MEDIA_TYPE", "Send guest details as JSON.") };
  }
  if (Number(request.headers.get("content-length") ?? 0) > 8192) {
    return { error: errorResponse(413, "PAYLOAD_TOO_LARGE", "Guest details are too large.") };
  }
  try {
    const raw = await request.text();
    if (raw.length > 8192) return { error: errorResponse(413, "PAYLOAD_TOO_LARGE", "Guest details are too large.") };
    return { body: JSON.parse(raw) as unknown };
  } catch {
    return { error: errorResponse(400, "INVALID_REQUEST", "Enter valid guest details.") };
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string; guestId: string }> },
) {
  if (!requestHasSameOrigin(request)) return errorResponse(403, "INVALID_ORIGIN", "Request origin could not be verified.");
  const { weddingId, guestId } = await params;
  const access = await resolve(weddingId, guestId);
  if ("error" in access) return access.error;
  const parsedBody = await readBody(request);
  if ("error" in parsedBody) return parsedBody.error;
  const parsed = parseGuestContactPatch(parsedBody.body);
  if (!parsed.ok) return errorResponse(400, "INVALID_REQUEST", parsed.message);
  try {
    const client = await getMongoClient();
    const db = await getDatabase();
    const updated = await client.withSession((session) =>
      session.withTransaction(async () => {
        const result = await db.collection<GuestRecord>(collections.guests).findOneAndUpdate(
          { _id: access.guestObjectId, weddingId: access.workspace.weddingObjectId },
          { $set: { ...parsed.value, updatedAt: new Date() } },
          { returnDocument: "after", session },
        );
        if (!result) return null;
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: access.workspace.weddingObjectId,
            actorId: access.workspace.user.id,
            action: "guest.updated",
            entityType: "guest",
            entityId: access.guestObjectId,
            summary: {},
            createdAt: new Date(),
          },
          { session },
        );
        return result;
      }),
    );
    if (!updated) return errorResponse(404, "GUEST_NOT_FOUND", "Guest not found.");
    return NextResponse.json({ data: { guest: serializeGuest(updated) } });
  } catch {
    return errorResponse(503, "GUEST_UPDATE_FAILED", "The guest could not be updated.");
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string; guestId: string }> },
) {
  if (!requestHasSameOrigin(request)) return errorResponse(403, "INVALID_ORIGIN", "Request origin could not be verified.");
  const { weddingId, guestId } = await params;
  const access = await resolve(weddingId, guestId);
  if ("error" in access) return access.error;
  try {
    const client = await getMongoClient();
    const db = await getDatabase();
    const updated = await client.withSession((session) =>
      session.withTransaction(async () => {
        const result = await db.collection<GuestRecord>(collections.guests).findOneAndUpdate(
          { _id: access.guestObjectId, weddingId: access.workspace.weddingObjectId, status: "active" },
          { $set: { status: "inactive", updatedAt: new Date() } },
          { returnDocument: "after", session },
        );
        if (!result) return null;
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: access.workspace.weddingObjectId,
            actorId: access.workspace.user.id,
            action: "guest.deactivated",
            entityType: "guest",
            entityId: access.guestObjectId,
            summary: {},
            createdAt: new Date(),
          },
          { session },
        );
        return result;
      }),
    );
    if (!updated) return errorResponse(404, "GUEST_NOT_FOUND", "Active guest not found.");
    return NextResponse.json({ data: { guest: serializeGuest(updated) } });
  } catch {
    return errorResponse(503, "GUEST_UPDATE_FAILED", "The guest could not be removed.");
  }
}
