import type { ObjectId } from "mongodb";

export type EventRecord = {
  _id: ObjectId;
  weddingId: ObjectId;
  name: string;
  description: string | null;
  startAt: Date;
  endAt: Date | null;
  timeZone: string;
  venue: { name: string; address: string; mapUrl: string | null } | null;
  guestInstructions: string | null;
  status: "draft" | "published" | "cancelled";
  createdAt: Date;
  updatedAt: Date;
};

export type EventInput = {
  name: string;
  description: string | null;
  startAt: Date;
  endAt: Date | null;
  timeZone: string;
  venue: { name: string; address: string; mapUrl: string | null } | null;
  guestInstructions: string | null;
  status: "draft" | "published";
};
