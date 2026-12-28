import type { ObjectId } from "mongodb";
export type PhotoRecord = {
  _id: ObjectId;
  weddingId: ObjectId;
  albumId: ObjectId;
  originalKey: string;
  displayKey?: string;
  thumbnailKey?: string;
  byteSize: number;
  checksum: string;
  mediaType: string;
  dimensions?: { width: number; height: number };
  status:
    | "awaiting_upload"
    | "queued"
    | "processing"
    | "ready"
    | "failed"
    | "deletion_pending"
    | "deleted";
  failureCode?: string;
  createdAt: Date;
  updatedAt: Date;
  uploadUntil: Date;
  jobId?: ObjectId;
  tokenHash?: string;
};
export function objectKeys(
  weddingId: ObjectId,
  albumId: ObjectId,
  id: ObjectId,
) {
  const root = `weddings/${weddingId}/albums/${albumId}`;
  return {
    originalKey: `${root}/original/${id}`,
    displayKey: `${root}/display/${id}.webp`,
    thumbnailKey: `${root}/thumbnail/${id}.webp`,
  };
}
