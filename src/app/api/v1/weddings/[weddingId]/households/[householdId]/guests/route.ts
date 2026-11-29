import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { resolveHouseholdWorkspace } from "@/modules/guests/api-access";
import { serializeGuest } from "@/modules/guests/serialization";
import type { GuestRecord, HouseholdRecord } from "@/modules/guests/types";
import { parseGuestInput } from "@/modules/guests/validation";

export const runtime = "nodejs";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string; householdId: string }> },
) {
  if (!requestHasSameOrigin(request)) return errorResponse(403, "INVALID_ORIGIN", "Request origin could not be verified.");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return errorResponse(415, "UNSUPPORTED_MEDIA_TYPE", "Send guest details as JSON.");
  }
  if (Number(request.headers.get("content-length") ?? 0) > 8192) {
    return errorResponse(413, "PAYLOAD_TOO_LARGE", "Guest details are too large.");
  }
  const { weddingId, householdId } = await params;
  const access = await resolveHouseholdWorkspace(weddingId);
  if (!access.ok) {
    const status = access.reason === "demo" || access.reason === "unavailable" ? 503 : access.reason === "unauthenticated" ? 401 : access.reason === "forbidden" ? 403 : 400;
    return errorResponse(status, access.reason.toUpperCase(), "Request not authorized.");
  }
  if (!ObjectId.isValid(householdId)) return errorResponse(400, "INVALID_REQUEST", "Invalid household identifier.");
  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 8192) return errorResponse(413, "PAYLOAD_TOO_LARGE", "Guest details are too large.");
    body = JSON.parse(raw);
  } catch {
    return errorResponse(400, "INVALID_REQUEST", "Enter valid guest details.");
  }
  const parsed = parseGuestInput(body);
  if (!parsed.ok) return errorResponse(400, "INVALID_REQUEST", parsed.message);

  const weddingObjectId = access.workspace.weddingObjectId;
  const householdObjectId = new ObjectId(householdId);
  const now = new Date();
  const guest: GuestRecord = {
    _id: new ObjectId(),
    weddingId: weddingObjectId,
    householdId: householdObjectId,
    ...parsed.value,
    status: "active",
    createdAt: now,
    updatedAt: now,
  };
  try {
    const client = await getMongoClient();
    const db = await getDatabase();
    const created = await client.withSession((session) =>
      session.withTransaction(async () => {
        const household = await db.collection<HouseholdRecord>(collections.households).findOne(
          { _id: householdObjectId, weddingId: weddingObjectId, status: "active" },
          { session, projection: { _id: 1 } },
        );
        if (!household) return false;
        await db.collection<GuestRecord>(collections.guests).insertOne(guest, { session });
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: weddingObjectId,
            actorId: access.workspace.user.id,
            action: "guest.added",
            entityType: "guest",
            entityId: guest._id,
            summary: { householdId: householdObjectId },
            createdAt: now,
          },
          { session },
        );
        return true;
      }),
    );
    if (!created) return errorResponse(404, "HOUSEHOLD_NOT_FOUND", "Active household not found.");
    return NextResponse.json({ data: { guest: serializeGuest(guest) } }, { status: 201 });
  } catch {
    return errorResponse(503, "GUEST_CREATE_FAILED", "The guest could not be added.");
  }
}
