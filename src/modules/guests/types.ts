import type { ObjectId } from "mongodb";

export type HouseholdRecord = {
  _id: ObjectId;
  weddingId: ObjectId;
  name: string;
  emailNormalized: string | null;
  phone: string | null;
  notes: string | null;
  status: "active" | "inactive";
  createdAt: Date;
  updatedAt: Date;
};
export type GuestRecord = {
  _id: ObjectId;
  weddingId: ObjectId;
  householdId: ObjectId;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: "active" | "inactive";
  createdAt: Date;
  updatedAt: Date;
};
