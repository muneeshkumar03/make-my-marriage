import type { ObjectId } from "mongodb";
export type AlbumRecord = {
  _id: ObjectId;
  weddingId: ObjectId;
  tokenHash: string;
  publicFrom?: Date;
  publicUntil?: Date;
  uploadCount?: number;
  uploadEnabled: boolean;
  status: "active" | "disabled" | "expired" | "archived";
  createdAt: Date;
  updatedAt: Date;
};
export const maxBytes = 10 * 1024 * 1024;
export const formats = ["image/jpeg", "image/png", "image/webp"];
export type Gallery = {
  name: string;
  admin: boolean;
  active: boolean;
  uploads: boolean;
  until: string | null;
  total: number;
  next: string | null;
  photos: { id: string; status: string; url?: string }[];
};
