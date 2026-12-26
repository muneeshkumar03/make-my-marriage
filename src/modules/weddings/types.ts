import type { ObjectId } from "mongodb";

export type WeddingRecord = {
  _id: ObjectId;
  name: string;
  slug: string;
  locale: "en";
  timeZone: string;
  currency: string;
  weddingDate?: string;
  location?: string;
  lifecycle: "active" | "archived" | "deletion_pending" | "deleted";
  retentionChoice: "indefinite" | "archive" | "delete";
  albumPublicUntil: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
