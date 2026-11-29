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

async function authorize(weddingId: string, eventId: string) {
  if (isDemoMode()) return { error: apiError("DEMO_MODE", "Event management is unavailable in demo mode.", 503) };
  if (!ObjectId.isValid(weddingId) || !ObjectId.isValid(eventId)) {
    return { error: apiError("INVALID_REQUEST", "Invalid event identifier.", 400) };
  }
  try {
    const context = await getWorkspaceContext();
    if (!context) return { error: apiError("UNAUTHENTICATED", "Sign in to manage events.", 401) };
    if (context.wedding.id !== weddingId || context.membership.weddingId !== weddingId) {
      return { error: apiError("FORBIDDEN", "You cannot access this wedding.", 403) };
    }
    return {
      weddingObjectId: new ObjectId(weddingId),
      eventObjectId: new ObjectId(eventId),
      role: context.membership.role,
      context,
    };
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
  { params }: { params: Promise<{ weddingId: string; eventId: string }> },
) {
  const { weddingId, eventId } = await params;
  const access = await authorize(weddingId, eventId);
  if ("error" in access) return access.error;
  try {
    const event = await (await getDatabase())
      .collection<EventRecord>(collections.events)
      .findOne({ _id: access.eventObjectId, weddingId: access.weddingObjectId });
    if (!event) return apiError("EVENT_NOT_FOUND", "Event not found.", 404);
    return NextResponse.json({ data: { event: serializeEvent(event) } });
  } catch {
    return apiError("EVENTS_UNAVAILABLE", "Event could not be loaded.", 503);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string; eventId: string }> },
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
  const { weddingId, eventId } = await params;
  const access = await authorize(weddingId, eventId);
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
    const client = await getMongoClient();
    const db = await getDatabase();
    const result = await client.withSession((session) =>
      session.withTransaction(async () => {
        const updated = await db.collection<EventRecord>(collections.events).findOneAndUpdate(
          { _id: access.eventObjectId, weddingId: access.weddingObjectId },
          { $set: { ...parsed.value, updatedAt: new Date() } },
          { returnDocument: "after", session },
        );
        if (!updated) return null;
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: access.weddingObjectId,
            actorId: access.context.user.id,
            action: "event.updated",
            entityType: "event",
            entityId: access.eventObjectId,
            summary: { status: updated.status },
            createdAt: new Date(),
          },
          { session },
        );
        return updated;
      }),
    );
    if (!result) return apiError("EVENT_NOT_FOUND", "Event not found.", 404);
    return NextResponse.json({ data: { event: serializeEvent(result) } });
  } catch {
    return apiError("EVENT_UPDATE_FAILED", "The event could not be updated.", 503);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ weddingId: string; eventId: string }> },
) {
  if (!requestHasSameOrigin(request)) {
    return apiError("INVALID_ORIGIN", "Request origin could not be verified.", 403);
  }
  const { weddingId, eventId } = await params;
  const access = await authorize(weddingId, eventId);
  if ("error" in access) return access.error;
  if (access.role !== "admin") {
    return apiError("FORBIDDEN", "Only an Admin can cancel an event.", 403);
  }
  try {
    const client = await getMongoClient();
    const db = await getDatabase();
    const result = await client.withSession((session) =>
      session.withTransaction(async () => {
        const updated = await db.collection<EventRecord>(collections.events).findOneAndUpdate(
          { _id: access.eventObjectId, weddingId: access.weddingObjectId, status: { $ne: "cancelled" } },
          { $set: { status: "cancelled", updatedAt: new Date() } },
          { returnDocument: "after", session },
        );
        if (!updated) return null;
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: access.weddingObjectId,
            actorId: access.context.user.id,
            action: "event.cancelled",
            entityType: "event",
            entityId: access.eventObjectId,
            summary: { status: "cancelled" },
            createdAt: new Date(),
          },
          { session },
        );
        return updated;
      }),
    );
    if (!result) return apiError("EVENT_NOT_FOUND", "Event not found.", 404);
    return NextResponse.json({ data: { event: serializeEvent(result) } });
  } catch {
    return apiError("EVENT_UPDATE_FAILED", "The event could not be cancelled.", 503);
  }
}
