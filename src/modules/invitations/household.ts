import { ObjectId } from "mongodb";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections as c } from "@/infrastructure/mongodb/collections";
import { createOpaqueToken, hashToken } from "@/modules/auth/credentials";
import { sealInvitationToken } from "@/modules/auth/invitation-seal";
import type { EmailDeliveryRecord } from "@/modules/email/types";
import type { JobRecord } from "@/modules/jobs/types";
import type { HouseholdRecord } from "@/modules/guests/types";
import type { EventRecord } from "@/modules/events/types";
import type { WeddingRecord } from "@/modules/weddings/types";

type Invite = {
  _id: ObjectId;
  weddingId: ObjectId;
  householdId: ObjectId;
  eventId: ObjectId;
  deliveryId: ObjectId;
  tokenHash: string;
  status: "shared" | "revoked";
  createdAt: Date;
  updatedAt: Date;
  sharedAt: Date;
  expiresAt: Date | null;
};
type Delivery = EmailDeliveryRecord & { householdId: ObjectId };

// One secret per email. Bind its digest to each event so every indexed hash is unique.
function digest(secret: string, eventId: ObjectId) {
  return hashToken(secret + "." + eventId.toHexString());
}

export async function queueHousehold(
  weddingId: ObjectId,
  actorId: string,
  householdId: ObjectId,
  email: string,
  eventIds: ObjectId[],
) {
  const db = await getDatabase();
  const client = await getMongoClient();
  return client.withSession((session) =>
    session.withTransaction(async () => {
      const household = await db
        .collection<HouseholdRecord>(c.households)
        .findOne(
          {
            _id: householdId,
            weddingId,
            status: "active",
            emailNormalized: email,
          },
          { session },
        );
      const wedding = await db
        .collection<WeddingRecord>(c.weddings)
        .findOne({ _id: weddingId, lifecycle: "active" }, { session });
      const events = await db
        .collection<EventRecord>(c.events)
        .find(
          { weddingId, _id: { $in: eventIds }, status: "published" },
          { session },
        )
        .toArray();
      if (!household || !wedding || events.length !== eventIds.length)
        throw Error("STALE");
      const now = new Date(),
        deliveryId = new ObjectId(),
        secret = createOpaqueToken();
      const deliveryKey = "event-invite:" + deliveryId.toHexString();
      const invitations = db.collection<Invite>(c.eventInvitations);
      for (const eventId of eventIds) {
        const scope = { weddingId, householdId, eventId };
        const existing = await invitations.findOne(scope, { session });
        if (existing && existing.status !== "shared") throw Error("STALE");
        const fields = {
          deliveryId,
          tokenHash: digest(secret, eventId),
          status: "shared" as const,
          updatedAt: now,
          sharedAt: now,
          expiresAt: null,
        };
        await invitations.updateOne(
          scope,
          { $set: fields, $setOnInsert: { createdAt: now } },
          { session, upsert: true },
        );
        await db
          .collection(c.rsvps)
          .updateOne(
            scope,
            {
              $setOnInsert: {
                response: "pending",
                attendingCount: null,
                respondedAt: null,
                updatedAt: now,
              },
            },
            { session, upsert: true },
          );
      }
      await db
        .collection<Delivery>(c.emailDeliveries)
        .insertOne(
          {
            _id: deliveryId,
            weddingId,
            householdId,
            recipientEmail: email,
            deliveryKey,
            template: "event_invitation",
            status: "queued",
            providerMessageId: null,
            attempts: 0,
            failureCode: null,
            acceptedAt: null,
            deliveredAt: null,
            createdAt: now,
            updatedAt: now,
          },
          { session },
        );
      await db
        .collection<JobRecord>(c.jobs)
        .insertOne(
          {
            _id: deliveryId,
            weddingId,
            type: "email.send",
            payload: {
              kind: "event_invitation",
              emailDeliveryId: deliveryId.toHexString(),
              sealedToken: sealInvitationToken(secret),
            },
            state: "queued",
            priority: 10,
            runAt: now,
            attempts: 0,
            maxAttempts: 5,
            idempotencyKey: deliveryKey,
            createdAt: now,
            updatedAt: now,
          },
          { session },
        );
      await db
        .collection(c.auditEvents)
        .insertOne(
          {
            weddingId,
            actorId,
            action: "household.invited",
            entityType: "household",
            entityId: householdId,
            summary: { eventCount: eventIds.length },
            createdAt: now,
          },
          { session },
        );
      return deliveryId;
    }),
  );
}

export async function resolveInvitation(
  deliveryId: ObjectId,
  secret: string,
  expectedWedding?: ObjectId,
) {
  const db = await getDatabase();
  const delivery = await db
    .collection<Delivery>(c.emailDeliveries)
    .findOne({
      _id: deliveryId,
      template: "event_invitation",
      ...(expectedWedding ? { weddingId: expectedWedding } : {}),
    });
  if (
    !delivery ||
    !delivery.householdId ||
    ["cancelled", "failed"].includes(delivery.status)
  )
    return null;
  const { weddingId, householdId } = delivery;
  const rows = await db
    .collection<Invite>(c.eventInvitations)
    .find({
      weddingId,
      householdId,
      deliveryId,
      status: "shared",
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    })
    .toArray();
  const ids = rows
    .filter((row) => row.tokenHash === digest(secret, row.eventId))
    .map((row) => row.eventId);
  if (!ids.length) return null;
  const [household, wedding, events] = await Promise.all([
    db
      .collection<HouseholdRecord>(c.households)
      .findOne({
        _id: householdId,
        weddingId,
        status: "active",
        emailNormalized: delivery.recipientEmail,
      }),
    db
      .collection<WeddingRecord>(c.weddings)
      .findOne({ _id: weddingId, lifecycle: "active" }),
    db
      .collection<EventRecord>(c.events)
      .find({ weddingId, _id: { $in: ids }, status: "published" })
      .sort({ startAt: 1 })
      .toArray(),
  ]);
  if (!household || !wedding || !events.length) return null;
  return {
    delivery,
    details: {
      wedding: wedding.name,
      household: household.name,
      events: events.map((e) => ({
        name: e.name,
        when: new Intl.DateTimeFormat("en-IN", {
          dateStyle: "full",
          timeStyle: "long",
          timeZone: e.timeZone,
        }).format(e.startAt),
        venue: e.venue?.name,
        address: e.venue?.address,
        instructions: e.guestInstructions,
      })),
    },
  };
}
