import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { listHouseholds } from "@/modules/guests/repository";
import { resolveHouseholdWorkspace } from "@/modules/guests/api-access";
import { serializeHousehold } from "@/modules/guests/serialization";
import type { GuestRecord, HouseholdRecord } from "@/modules/guests/types";
import { parseGuestInput, parseHouseholdInput } from "@/modules/guests/validation";

export const runtime = "nodejs";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

function accessError(reason: string) {
  const status =
    reason === "demo" || reason === "unavailable"
      ? 503
      : reason === "unauthenticated"
        ? 401
        : reason === "forbidden"
          ? 403
          : 400;
  return errorResponse(status, reason.toUpperCase(), "Request not authorized.");
}

async function readRequestBody(request: NextRequest) {
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    return { error: errorResponse(415, "UNSUPPORTED_MEDIA_TYPE", "Send household details as JSON.") };
  }
  if (Number(request.headers.get("content-length") ?? 0) > 16_384) {
    return { error: errorResponse(413, "PAYLOAD_TOO_LARGE", "Household details are too large.") };
  }
  try {
    const raw = await request.text();
    if (raw.length > 16_384) {
      return { error: errorResponse(413, "PAYLOAD_TOO_LARGE", "Household details are too large.") };
    }
    return { body: JSON.parse(raw) as unknown };
  } catch {
    return { error: errorResponse(400, "INVALID_REQUEST", "Enter valid household details.") };
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string }> },
) {
  const { weddingId } = await params;
  const access = await resolveHouseholdWorkspace(weddingId);
  if (!access.ok) return accessError(access.reason);
  const query = request.nextUrl.searchParams.get("q") ?? "";
  if (query.length > 100) {
    return errorResponse(400, "INVALID_REQUEST", "Search text is too long.");
  }
  const cursor = request.nextUrl.searchParams.get("after");
  if (cursor && !ObjectId.isValid(cursor)) {
    return errorResponse(400, "INVALID_REQUEST", "Invalid household cursor.");
  }
  const status = request.nextUrl.searchParams.get("status") ?? "all";
  if (status !== "all" && status !== "active" && status !== "inactive") {
    return errorResponse(400, "INVALID_REQUEST", "Invalid household status filter.");
  }
  try {
    const result = await listHouseholds(access.workspace.weddingObjectId, {
      query,
      after: cursor ? new ObjectId(cursor) : undefined,
      status,
    });
    return NextResponse.json({
      data: {
        households: result.households.map(serializeHousehold),
        nextCursor: result.nextCursor,
      },
    });
  } catch {
    return errorResponse(503, "HOUSEHOLDS_UNAVAILABLE", "Households could not be loaded.");
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string }> },
) {
  if (!requestHasSameOrigin(request)) {
    return errorResponse(403, "INVALID_ORIGIN", "Request origin could not be verified.");
  }
  const { weddingId } = await params;
  const access = await resolveHouseholdWorkspace(weddingId);
  if (!access.ok) return accessError(access.reason);
  const parsedBody = await readRequestBody(request);
  if ("error" in parsedBody) return parsedBody.error;
  if (!parsedBody.body || typeof parsedBody.body !== "object" || Array.isArray(parsedBody.body)) {
    return errorResponse(400, "INVALID_REQUEST", "Enter valid household details.");
  }
  const body = parsedBody.body as Record<string, unknown>;
  const householdInput = parseHouseholdInput(body);
  if (!householdInput.ok) return errorResponse(400, "INVALID_REQUEST", householdInput.message);

  let guestInputs: ReturnType<typeof parseGuestInput>[] = [];
  if (body.guests !== undefined) {
    if (!Array.isArray(body.guests) || body.guests.length > 30) {
      return errorResponse(400, "INVALID_REQUEST", "Add no more than 30 guests at a time.");
    }
    guestInputs = body.guests.map(parseGuestInput);
    const invalidGuest = guestInputs.find((guest) => !guest.ok);
    if (invalidGuest && !invalidGuest.ok) {
      return errorResponse(400, "INVALID_REQUEST", invalidGuest.message);
    }
  }

  const now = new Date();
  const householdId = new ObjectId();
  const household: HouseholdRecord = {
    _id: householdId,
    weddingId: access.workspace.weddingObjectId,
    ...householdInput.value,
    status: "active",
    createdAt: now,
    updatedAt: now,
  };
  const guests: GuestRecord[] = guestInputs.flatMap((input) =>
    input.ok
      ? [{
          _id: new ObjectId(),
          weddingId: access.workspace.weddingObjectId,
          householdId,
          ...input.value,
          status: "active" as const,
          createdAt: now,
          updatedAt: now,
        }]
      : [],
  );

  try {
    const client = await getMongoClient();
    const db = await getDatabase();
    await client.withSession((session) =>
      session.withTransaction(async () => {
        await db.collection<HouseholdRecord>(collections.households).insertOne(household, { session });
        if (guests.length) {
          await db.collection<GuestRecord>(collections.guests).insertMany(guests, { session });
        }
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: access.workspace.weddingObjectId,
            actorId: access.workspace.user.id,
            action: "household.created",
            entityType: "household",
            entityId: householdId,
            summary: { guestCount: guests.length },
            createdAt: now,
          },
          { session },
        );
      }),
    );
    return NextResponse.json(
      { data: { household: serializeHousehold({ ...household, guests }) } },
      { status: 201 },
    );
  } catch {
    return errorResponse(503, "HOUSEHOLD_CREATE_FAILED", "The household could not be created.");
  }
}
