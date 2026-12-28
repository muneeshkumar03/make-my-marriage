import { ObjectId, type Db, type ClientSession } from "mongodb";
import type { JobRecord } from "@/modules/jobs/types";
import type { PhotoRecord } from "./types";

export async function schedule(
  db: Db,
  session: ClientSession,
  p: PhotoRecord,
  type: "photo.process" | "photo.delete",
  abandoned = false,
) {
  const now = new Date(),
    _id = new ObjectId();
  const runAt =
    type === "photo.process"
      ? now
      : new Date(
          Math.max(+now, +p.uploadUntil + (abandoned ? 3600000 : 30000)),
        );
  const job: JobRecord = {
    _id,
    type,
    weddingId: p.weddingId,
    payload: { photoId: p._id, albumId: p.albumId, abandoned },
    state: "queued",
    runAt,
    attempts: 0,
    maxAttempts: 3,
    priority: 0,
    idempotencyKey: `${type}:${p._id}:${_id}`,
    createdAt: now,
    updatedAt: now,
  };
  await db.collection<JobRecord>("jobs").insertOne(job, { session });
  return _id;
}
