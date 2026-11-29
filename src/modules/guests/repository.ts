import "server-only";

import { ObjectId } from "mongodb";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import type { GuestRecord, HouseholdRecord } from "@/modules/guests/types";

const PAGE_SIZE = 50;

export async function listHouseholds(
  weddingId: ObjectId,
  {
    query = "",
    after,
    status = "all",
  }: { query?: string; after?: ObjectId; status?: "all" | "active" | "inactive" } = {},
) {
  const db = await getDatabase();
  const normalizedQuery = query.trim().slice(0, 100);
  const escapedQuery = normalizedQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const guestMatches = escapedQuery
    ? await db
        .collection<GuestRecord>(collections.guests)
        .find({
          weddingId,
          name: { $regex: escapedQuery, $options: "i" },
        })
        .project<{ householdId: ObjectId }>({ householdId: 1 })
        .toArray()
    : [];
  const filter: Record<string, unknown> = {
    weddingId,
    ...(status === "all" ? {} : { status }),
    ...(after ? { _id: { $lt: after } } : {}),
  };
  if (escapedQuery) {
    filter.$or = [
      { name: { $regex: escapedQuery, $options: "i" } },
      { _id: { $in: guestMatches.map((guest) => guest.householdId) } },
      { emailNormalized: { $regex: escapedQuery, $options: "i" } },
      { phone: { $regex: escapedQuery, $options: "i" } },
    ];
  }
  const households = await db
    .collection<HouseholdRecord>(collections.households)
    .find(filter)
    .sort({ _id: -1 })
    .limit(PAGE_SIZE + 1)
    .toArray();
  const hasMore = households.length > PAGE_SIZE;
  const page = hasMore ? households.slice(0, PAGE_SIZE) : households;
  const guests = page.length
    ? await db
        .collection<GuestRecord>(collections.guests)
        .find({
          weddingId,
          householdId: { $in: page.map((household) => household._id) },
        })
        .sort({ createdAt: 1 })
        .toArray()
    : [];
  const guestsByHousehold = new Map<string, GuestRecord[]>();
  for (const guest of guests) {
    const key = guest.householdId.toHexString();
    const current = guestsByHousehold.get(key) ?? [];
    current.push(guest);
    guestsByHousehold.set(key, current);
  }
  return {
    households: page.map((household) => ({
      ...household,
      guests: guestsByHousehold.get(household._id.toHexString()) ?? [],
    })),
    nextCursor: hasMore ? page.at(-1)?._id.toHexString() ?? null : null,
  };
}

export async function readHousehold(
  weddingId: ObjectId,
  householdId: ObjectId,
) {
  const db = await getDatabase();
  const household = await db
    .collection<HouseholdRecord>(collections.households)
    .findOne({ _id: householdId, weddingId });
  if (!household) return null;
  const guests = await db
    .collection<GuestRecord>(collections.guests)
    .find({ weddingId, householdId })
    .sort({ createdAt: 1 })
    .toArray();
  return { ...household, guests };
}
