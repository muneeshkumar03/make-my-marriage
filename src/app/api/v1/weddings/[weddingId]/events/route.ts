import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { getWorkspaceContext } from "@/modules/auth/server";
import type { EventRecord } from "@/modules/events/types";
import { parseEventInput } from "@/modules/events/validation";

export const runtime = "nodejs";

function apiError(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

async function authorizedWedding(weddingId: string) {
  if (isDemoMode()) return { error: apiError("DEMO_MODE", "Event management is unavailable in demo mode.", 503) };
  if (!ObjectId.isValid(weddingId)) {
    return { error: apiError("INVALID_REQUEST", "Invalid wedding identifier.", 400) };
  }
  try {
    const context = await getWorkspaceContext();
    if (!context) return { error: apiError("UNAUTHENTICATED", "Sign in to manage events.", 401) };
    if (context.wedding.id !== weddingId || context.membership.weddingId !== weddingId) {
      return { error: apiError("FORBIDDEN", "You cannot access this wedding.", 403) };
    }
    return { weddingId: new ObjectId(weddingId), context };
  } catch {
    return { error: apiError("UNAVAILABLE", "Events are temporarily unavailable.", 503) };
  }
}

function serializeEvent(event: EventRecord) {
  return {
    ...event,
    _id: event._id.toHexString(),
    weddingId: event.weddingId.toHexString(),
    startAt: event.startAt.toISOString(),
    endAt: event.endAt?.toISOString() ?? null,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ weddingId: string }> },
) {
  const { weddingId } = await params;
  const access = await authorizedWedding(weddingId);
  if ("error" in access) return access.error;
  try {
    const db = await getDatabase();
    const events = await db
      .collection<EventRecord>(collections.events)
      .find({ weddingId: access.weddingId })
      .sort({ startAt: 1, createdAt: 1 })
      .toArray();
    return NextResponse.json({ data: { events: events.map(serializeEvent) } });
  } catch {
    return apiError("EVENTS_UNAVAILABLE", "Events could not be loaded.", 503);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string }> },
) {
  if (!requestHasSameOrigin(request)) {
    return apiError("INVALID_ORIGIN", "Request origin could not be verified.", 403);
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return apiError("UNSUPPORTED_MEDIA_TYPE", "Send event details as JSON.", 415);
  }
  if (Number(request.headers.get("content-length") ?? 0) > 16_384) {
    return apiError("PAYLOAD_TOO_LARGE", "Event details are too large.", 413);
  }
  const { weddingId } = await params;
  const access = await authorizedWedding(weddingId);
  if ("error" in access) return access.error;
  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 16_384) {
      return apiError("PAYLOAD_TOO_LARGE", "Event details are too large.", 413);
    }
    body = JSON.parse(raw);
  } catch {
    return apiError("INVALID_REQUEST", "Enter valid event details.", 400);
  }
  const parsed = parseEventInput(body, access.context.wedding.timeZone);
  if (!parsed.ok) return apiError("INVALID_REQUEST", parsed.message, 400);
  try {
    const now = new Date();
    const event: EventRecord = {
      _id: new ObjectId(),
      weddingId: access.weddingId,
      ...parsed.value,
      createdAt: now,
      updatedAt: now,
    };
    const client = await getMongoClient();
    const db = await getDatabase();
    await client.withSession((session) =>
      session.withTransaction(async () => {
        await db.collection<EventRecord>(collections.events).insertOne(event, { session });
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: access.weddingId,
            actorId: access.context.user.id,
            action: "event.created",
            entityType: "event",
            entityId: event._id,
            summary: { status: event.status },
            createdAt: now,
          },
          { session },
        );
      }),
    );
    return NextResponse.json({ data: { event: serializeEvent(event) } }, { status: 201 });
  } catch {
    return apiError("EVENT_CREATE_FAILED", "The event could not be created.", 503);
  }
}
