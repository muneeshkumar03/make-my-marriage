import "server-only";

import { ObjectId } from "mongodb";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import type { EventRecord } from "@/modules/events/types";
import type { WeddingRecord } from "@/modules/weddings/types";

export async function listWeddingEvents(weddingId: ObjectId) {
  const db = await getDatabase();
  return db
    .collection<EventRecord>(collections.events)
    .find({ weddingId })
    .sort({ startAt: 1, createdAt: 1 })
    .toArray();
}

export async function listPublishedEventsBySlug(slug: string) {
  const db = await getDatabase();
  const wedding = await db
    .collection<WeddingRecord>(collections.weddings)
    .findOne({ slug, lifecycle: "active" });
  if (!wedding) return null;
  const events = await db
    .collection<EventRecord>(collections.events)
    .find({ weddingId: wedding._id, status: "published" })
    .sort({ startAt: 1 })
    .toArray();
  return { wedding, events };
}
