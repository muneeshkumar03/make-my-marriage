import type { GuestRecord, HouseholdRecord } from "@/modules/guests/types";

export function serializeGuest(guest: GuestRecord) {
  return {
    ...guest,
    _id: guest._id.toHexString(),
    weddingId: guest.weddingId.toHexString(),
    householdId: guest.householdId.toHexString(),
    createdAt: guest.createdAt.toISOString(),
    updatedAt: guest.updatedAt.toISOString(),
  };
}

export function serializeHousehold(
  household: HouseholdRecord & { guests?: GuestRecord[] },
) {
  return {
    ...household,
    _id: household._id.toHexString(),
    weddingId: household.weddingId.toHexString(),
    createdAt: household.createdAt.toISOString(),
    updatedAt: household.updatedAt.toISOString(),
    guests: household.guests?.map(serializeGuest) ?? [],
  };
}
