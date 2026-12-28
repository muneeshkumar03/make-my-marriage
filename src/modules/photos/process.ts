import { randomUUID, createHash } from "node:crypto";
import { ObjectId, type Filter } from "mongodb";
import sharp from "sharp";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { original, putImage, removeImage } from "@/infrastructure/r2/photos";
import type { JobRecord } from "@/modules/jobs/types";
import { maxBytes, formats } from "@/modules/albums/types";
import { objectKeys, type PhotoRecord } from "./types";

class InvalidImage extends Error {}
async function transform(p: PhotoRecord) {
  if (p.byteSize > maxBytes || p.byteSize < 1 || !formats.includes(p.mediaType))
    throw new InvalidImage();
  const bytes = await original(p);
  if (createHash("sha256").update(bytes).digest("base64") !== p.checksum)
    throw new InvalidImage();
  // Reject unexpected containers before passing untrusted bytes to a decoder.
  const header = bytes.subarray(0, 12).toString("hex");
  if (!(
    header.startsWith("ffd8ff") ||
    header.startsWith("89504e470d0a1a0a") ||
    /^52494646.{8}57454250$/.test(header)
  ))
    throw new InvalidImage();
  const keys = objectKeys(p.weddingId, p.albumId, p._id);
  const image = sharp(bytes, { limitInputPixels: 48000000, failOn: "warning" });
  const { format, width, height, pages } = await image.metadata();
  if (
    !width ||
    !height ||
    (pages ?? 1) > 1 ||
    "image/" + format !== p.mediaType
  )
    throw new InvalidImage();
  const render = (size: number) =>
    image
      .clone()
      .rotate()
      .resize(size, size, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 83 })
      .timeout({ seconds: 15 })
      .toBuffer();
  const display = await render(2048),
    thumb = await render(480);
  await putImage(keys.displayKey, display);
  await putImage(keys.thumbnailKey, thumb);
  return { ...keys, dimensions: { width, height } };
}

// Both Next after() and the standalone worker use a fresh fence for each claim.
export async function processPhoto(jobId?: ObjectId) {
  const db = await getDatabase(),
    jobs = db.collection<JobRecord>("jobs"),
    photos = db.collection<PhotoRecord>("photos");
  const now = new Date(),
    lockedBy = randomUUID();
  const filter: Filter<JobRecord> = {
    type: { $in: ["photo.process", "photo.delete"] },
    ...(jobId ? { _id: jobId } : {}),
    $or: [
      { state: "queued", runAt: { $lte: now } },
      { state: "running", lockedUntil: { $lte: now } },
    ],
  };
  const job = await jobs.findOneAndUpdate(
    filter,
    {
      $inc: { attempts: 1 },
      $set: {
        state: "running",
        lockedBy,
        lockedUntil: new Date(+now + 150000),
        updatedAt: now,
      },
    },
    { sort: { runAt: 1 }, returnDocument: "after" },
  );
  if (!job) return false;
  const fence = { _id: job._id, lockedBy, state: "running" as const };
  const { photoId, albumId, abandoned } = job.payload;
  const deleting = job.type === "photo.delete";
  const match: Filter<PhotoRecord> = {
    _id: photoId as ObjectId,
    weddingId: job.weddingId,
    albumId: albumId as ObjectId,
    jobId: job._id,
    status: deleting
      ? {
          $in: abandoned
            ? ["awaiting_upload", "deletion_pending"]
            : ["deletion_pending"],
        }
      : { $in: ["queued", "processing"] },
  };
  const p =
    job.weddingId instanceof ObjectId &&
    photoId instanceof ObjectId &&
    albumId instanceof ObjectId
      ? await photos.findOneAndUpdate(
          match,
          {
            $set: {
              status: deleting ? "deletion_pending" : "processing",
              updatedAt: now,
            },
          },
          { returnDocument: "after" },
        )
      : null;
  if (!p) {
    await jobs.updateOne(fence, {
      $set: { state: "cancelled", updatedAt: now },
    });
    return true;
  }
  let changes: Partial<PhotoRecord> = {},
    failure = "";
  try {
    if (job.attempts > job.maxAttempts) throw Error("Lease expired");
    const keys = objectKeys(p.weddingId, p.albumId, p._id);
    if (p.originalKey !== keys.originalKey) throw new InvalidImage();
    if (deleting) {
      for (const key of Object.values(keys)) await removeImage(key);
      changes.status = "deleted";
    } else changes = { ...(await transform(p)), status: "ready" };
  } catch (e) {
    failure =
      e instanceof InvalidImage
        ? "invalid_image"
        : deleting
          ? "delete_failed"
          : "processing_failed";
  }
  const retry =
    !!failure && failure !== "invalid_image" && job.attempts < job.maxAttempts;
  const updatedAt = new Date();
  await db.client.withSession((session) =>
    session.withTransaction(async () => {
      const result = await jobs.updateOne(
        fence,
        {
          $unset: { lockedBy: "", lockedUntil: "" },
          $set: {
            updatedAt,
            ...(failure
              ? {
                  lastError: failure,
                  runAt: new Date(+updatedAt + job.attempts * 15000),
                }
              : { completedAt: updatedAt }),
            state: retry ? "queued" : failure ? "failed" : "completed",
          },
        },
        { session },
      );
      if (!result.matchedCount) return;
      if (failure)
        changes = {
          status: retry ? (deleting ? "deletion_pending" : "queued") : "failed",
          failureCode: failure,
        };
      const updated = await photos.updateOne(
        match,
        {
          $set: { ...changes, updatedAt },
          ...(!failure ? { $unset: { failureCode: "" } } : {}),
        },
        { session },
      );
      if (updated.modifiedCount && changes.status === "deleted")
        await db
          .collection("albums")
          .updateOne(
            { _id: p.albumId, weddingId: p.weddingId, uploadCount: { $gt: 0 } },
            { $inc: { uploadCount: -1 } },
            { session },
          );
    }),
  );
  return true;
}
