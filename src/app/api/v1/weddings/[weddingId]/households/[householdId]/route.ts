import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { resolveHouseholdWorkspace } from "@/modules/guests/api-access";
import { readHousehold } from "@/modules/guests/repository";
import { serializeHousehold } from "@/modules/guests/serialization";
import type { HouseholdRecord } from "@/modules/guests/types";
import { parseHouseholdInput } from "@/modules/guests/validation";

export const runtime = "nodejs";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

function accessError(reason: string) {
  const status = reason === "demo" || reason === "unavailable" ? 503 : reason === "unauthenticated" ? 401 : reason === "forbidden" ? 403 : 400;
  return errorResponse(status, reason.toUpperCase(), "Request not authorized.");
}

async function resolve(request: NextRequest, weddingId: string, householdId: string) {
  const workspace = await resolveHouseholdWorkspace(weddingId);
  if (!workspace.ok) return { error: accessError(workspace.reason) };
  if (!ObjectId.isValid(householdId)) {
    return { error: errorResponse(400, "INVALID_REQUEST", "Invalid household identifier.") };
  }
  return { workspace: workspace.workspace, householdObjectId: new ObjectId(householdId), request };
}

async function readBody(request: NextRequest) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return { error: errorResponse(415, "UNSUPPORTED_MEDIA_TYPE", "Send household details as JSON.") };
  }
  if (Number(request.headers.get("content-length") ?? 0) > 8192) {
    return { error: errorResponse(413, "PAYLOAD_TOO_LARGE", "Household details are too large.") };
  }
  try {
    const raw = await request.text();
    if (raw.length > 8192) return { error: errorResponse(413, "PAYLOAD_TOO_LARGE", "Household details are too large.") };
    return { body: JSON.parse(raw) as unknown };
  } catch {
    return { error: errorResponse(400, "INVALID_REQUEST", "Enter valid household details.") };
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string; householdId: string }> },
) {
  const { weddingId, householdId } = await params;
  const access = await resolve(request, weddingId, householdId);
  if ("error" in access) return access.error;
  try {
    const household = await readHousehold(access.workspace.weddingObjectId, access.householdObjectId);
    if (!household) return errorResponse(404, "HOUSEHOLD_NOT_FOUND", "Household not found.");
    return NextResponse.json({ data: { household: serializeHousehold(household) } });
  } catch {
    return errorResponse(503, "HOUSEHOLDS_UNAVAILABLE", "Household details could not be loaded.");
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string; householdId: string }> },
) {
  if (!requestHasSameOrigin(request)) return errorResponse(403, "INVALID_ORIGIN", "Request origin could not be verified.");
  const { weddingId, householdId } = await params;
  const access = await resolve(request, weddingId, householdId);
  if ("error" in access) return access.error;
  const parsedBody = await readBody(request);
  if ("error" in parsedBody) return parsedBody.error;
  const parsed = parseHouseholdInput(parsedBody.body);
  if (!parsed.ok) return errorResponse(400, "INVALID_REQUEST", parsed.message);
  try {
    const client = await getMongoClient();
    const db = await getDatabase();
    const updated = await client.withSession((session) =>
      session.withTransaction(async () => {
        const result = await db.collection<HouseholdRecord>(collections.households).findOneAndUpdate(
          { _id: access.householdObjectId, weddingId: access.workspace.weddingObjectId },
          { $set: { ...parsed.value, updatedAt: new Date() } },
          { returnDocument: "after", session },
        );
        if (!result) return null;
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: access.workspace.weddingObjectId,
            actorId: access.workspace.user.id,
            action: "household.updated",
            entityType: "household",
            entityId: access.householdObjectId,
            summary: {},
            createdAt: new Date(),
          },
          { session },
        );
        return result;
      }),
    );
    if (!updated) return errorResponse(404, "HOUSEHOLD_NOT_FOUND", "Household not found.");
    const household = await readHousehold(access.workspace.weddingObjectId, access.householdObjectId);
    return NextResponse.json({ data: { household: serializeHousehold(household ?? { ...updated, guests: [] }) } });
  } catch {
    return errorResponse(503, "HOUSEHOLD_UPDATE_FAILED", "The household could not be updated.");
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string; householdId: string }> },
) {
  if (!requestHasSameOrigin(request)) return errorResponse(403, "INVALID_ORIGIN", "Request origin could not be verified.");
  const { weddingId, householdId } = await params;
  const access = await resolve(request, weddingId, householdId);
  if ("error" in access) return access.error;
  if (access.workspace.membership.role !== "admin") {
    return errorResponse(403, "FORBIDDEN", "Only an Admin can deactivate a household.");
  }
  try {
    const client = await getMongoClient();
    const db = await getDatabase();
    const updated = await client.withSession((session) =>
      session.withTransaction(async () => {
        const result = await db.collection<HouseholdRecord>(collections.households).findOneAndUpdate(
          { _id: access.householdObjectId, weddingId: access.workspace.weddingObjectId, status: "active" },
          { $set: { status: "inactive", updatedAt: new Date() } },
          { returnDocument: "after", session },
        );
        if (!result) return null;
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: access.workspace.weddingObjectId,
            actorId: access.workspace.user.id,
            action: "household.deactivated",
            entityType: "household",
            entityId: access.householdObjectId,
            summary: { status: "inactive" },
            createdAt: new Date(),
          },
          { session },
        );
        return result;
      }),
    );
    if (!updated) return errorResponse(404, "HOUSEHOLD_NOT_FOUND", "Active household not found.");
    const household = await readHousehold(access.workspace.weddingObjectId, access.householdObjectId);
    return NextResponse.json({ data: { household: serializeHousehold(household ?? { ...updated, guests: [] }) } });
  } catch {
    return errorResponse(503, "HOUSEHOLD_UPDATE_FAILED", "The household could not be deactivated.");
  }
}
