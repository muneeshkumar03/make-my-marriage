import { ObjectId, type ClientSession, type Filter } from "mongodb";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { signUpload, signView, uploaded } from "@/infrastructure/r2/photos";
import { albumUploadLimited } from "@/modules/auth/rate-limit";
import { getWorkspaceContext } from "@/modules/auth/server";
import { hashToken, createOpaqueToken } from "@/modules/auth/credentials";
import { objectKeys, type PhotoRecord } from "@/modules/photos/types";
import { schedule } from "@/modules/photos/queue";
import { formats, maxBytes, type AlbumRecord, type Gallery } from "./types";

export class AlbumError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
function id(v: unknown) {
  if (typeof v !== "string" || !/^[a-f0-9]{24}$/.test(v))
    throw new AlbumError("Invalid photo reference.");
  return new ObjectId(v);
}
function monthAfter(start: Date) {
  const d = new Date(start);
  d.setUTCMonth(d.getUTCMonth() + 1, 1);
  const last = new Date(d);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  d.setUTCDate(Math.min(start.getUTCDate(), last.getUTCDate()));
  return d;
}
function open(a: AlbumRecord) {
  return (
    a.status === "active" &&
    !!a.publicFrom &&
    !!a.publicUntil &&
    a.publicFrom <= new Date() &&
    a.publicUntil > new Date()
  );
}
const closed = () =>
  new AlbumError("This album link is unavailable or has expired.", 403);
export async function albumAction(
  input: Record<string, unknown>,
  limits: { ip: string; browser: string },
  dispatch: (id: ObjectId) => void,
) {
  const { action, token } = input;
  const guest = token !== undefined;
  if (
    guest &&
    (typeof token !== "string" || !/^[-_a-zA-Z0-9]{43}$/.test(token))
  )
    throw closed();
  const staff = guest ? null : await getWorkspaceContext();
  const admin = staff?.membership.role === "admin";
  if (!guest && !admin && staff?.membership.role !== "manager")
    throw new AlbumError("Sign in to open this album.", 401);
  const db = await getDatabase(),
    albums = db.collection<AlbumRecord>("albums"),
    photos = db.collection<PhotoRecord>("photos");
  const now = new Date();
  const album = await albums.findOne(
    staff
      ? { weddingId: id(staff.wedding.id) }
      : { tokenHash: hashToken(token as string) },
  );
  if (guest && (!album || !open(album))) throw closed();
  const weddingId = staff ? id(staff.wedding.id) : album!.weddingId;
  const wedding = await db
    .collection("weddings")
    .findOne(
      { _id: weddingId, lifecycle: "active" },
      { projection: { name: 1 } },
    );
  if (!wedding || album?.status === "archived") throw closed();
  const albumId = album?._id ?? weddingId;
  const scope = { albumId, weddingId };
  const active = !!album && open(album);
  const ttl = (seconds: number) => {
    if (!guest) return seconds;
    const left = Math.floor((+album!.publicUntil! - Date.now()) / 1000);
    if (left < 1) throw closed();
    return Math.min(seconds, left);
  };
  const audit = (
    session: ClientSession,
    entityId: ObjectId,
    entityType: string,
  ) =>
    db.collection("auditEvents").insertOne(
      {
        weddingId,
        actorId: staff!.user.id,
        entityId,
        entityType,
        action: entityType + "." + action,
        createdAt: now,
      },
      { session },
    );
  if (action === "list") {
    const filter: Filter<PhotoRecord> = {
      ...scope,
      status: guest ? "ready" : { $nin: ["deleted", "awaiting_upload"] },
    };
    const [total, rows] = await Promise.all([
      photos.countDocuments(filter),
      photos
        .find({
          ...filter,
          ...(input.cursor !== undefined
            ? { _id: { $lt: id(input.cursor) } }
            : {}),
        })
        .sort({ _id: -1 })
        .limit(25)
        .toArray(),
    ]);
    // Let workspace refreshes resume one due job even on a serverless deployment.
    if (staff) {
      const due = await db.collection("jobs").findOne(
        {
          weddingId,
          "payload.albumId": albumId,
          type: { $in: ["photo.process", "photo.delete"] },
          $or: [
            { state: "queued", runAt: { $lte: now } },
            { state: "running", lockedUntil: { $lte: now } },
          ],
        },
        { projection: { _id: 1 } },
      );
      if (due) dispatch(due._id);
    }
    const items = await Promise.all(
      rows.slice(0, 24).map(async (p) => ({
        id: p._id.toHexString(),
        status:
          p.failureCode === "delete_failed" && p.status === "failed"
            ? "delete_failed"
            : p.status,
        ...(p.status === "ready"
          ? {
              url: await signView(
                objectKeys(weddingId, albumId, p._id).thumbnailKey,
                ttl(300),
              ),
            }
          : {}),
      })),
    );
    return {
      name: wedding.name,
      admin,
      active,
      uploads: !!album?.uploadEnabled,
      until: album?.publicUntil?.toISOString() ?? null,
      total,
      next: rows.length > 24 ? items[23].id : null,
      photos: items,
    } satisfies Gallery;
  }
  if (
    action === "activate" ||
    action === "rotate" ||
    action === "disable" ||
    action === "uploads"
  ) {
    if (!admin) throw closed();
    if (action === "activate" && album?.publicUntil)
      throw new AlbumError("This album has already been activated.", 409);
    if (
      action !== "activate" &&
      (!album?.publicUntil || album.publicUntil <= now)
    )
      throw closed();
    if (action === "uploads" && (!active || typeof input.enabled !== "boolean"))
      throw closed();
    const link =
      action === "activate" || action === "rotate" ? createOpaqueToken() : null;
    const until = album?.publicUntil ?? monthAfter(now);
    await db.client.withSession((session) =>
      session.withTransaction(async () => {
        if (!album)
          await albums.insertOne(
            {
              _id: albumId,
              weddingId,
              tokenHash: hashToken(link!),
              publicFrom: now,
              publicUntil: until,
              uploadEnabled: true,
              status: "active",
              createdAt: now,
              updatedAt: now,
            },
            { session },
          );
        else {
          const result = await albums.updateOne(
            { _id: albumId, weddingId, updatedAt: album.updatedAt },
            {
              $set: {
                updatedAt: now,
                ...(link
                  ? {
                      tokenHash: hashToken(link),
                      status: "active" as const,
                      ...(action === "activate"
                        ? {
                            publicFrom: now,
                            publicUntil: until,
                            uploadEnabled: true,
                          }
                        : {}),
                    }
                  : action === "disable"
                    ? { status: "disabled" as const }
                    : { uploadEnabled: input.enabled as boolean }),
              },
            },
            { session },
          );
          if (!result.matchedCount)
            throw new AlbumError("Refresh and try again.", 409);
        }
        const changed = await db.collection("weddings").updateOne(
          { _id: weddingId, lifecycle: "active" },
          {
            $set: {
              albumPublicUntil: action === "disable" ? null : until,
              updatedAt: now,
            },
          },
          { session },
        );
        if (!changed.matchedCount) throw closed();
        await audit(session, albumId, "album");
      }),
    );
    return { link };
  }
  if (!album && action !== "upload") throw closed();
  if (guest && action !== "view" && !album?.uploadEnabled) throw closed();
  if (action === "upload") {
    const { size, type, checksum, contentMD5 } = input;
    if (
      typeof contentMD5 !== "string" ||
      !/^[A-Za-z0-9+/]{22}==$/.test(contentMD5) ||
      typeof size !== "number" ||
      !Number.isSafeInteger(size) ||
      size < 1 ||
      size > maxBytes ||
      typeof type !== "string" ||
      !formats.includes(type) ||
      typeof checksum !== "string" ||
      !/^([A-Za-z0-9+/]{43})=$/.test(checksum)
    )
      throw new AlbumError("Choose a JPEG, PNG or WebP up to 10 MiB.");
    const actor = staff ? "user:" + staff.user.id : "guest:" + limits.browser;
    if (albumUploadLimited(limits.ip, albumId.toHexString(), actor))
      throw new AlbumError(
        "Upload limit reached. Please try again later.",
        429,
      );
    const _id = new ObjectId(),
      seconds = ttl(300);
    const p: PhotoRecord = {
      _id,
      ...scope,
      originalKey: objectKeys(weddingId, albumId, _id).originalKey,
      byteSize: size,
      mediaType: type,
      checksum,
      status: "awaiting_upload",
      createdAt: now,
      updatedAt: now,
      uploadUntil: new Date(+now + seconds * 1000),
      ...(guest ? { tokenHash: album!.tokenHash } : {}),
    };
    const url = await signUpload(p, seconds, contentMD5);
    await db.client.withSession((session) =>
      session.withTransaction(async () => {
        // Staff can prepare photos privately before starting the public month.
        if (!album && staff)
          await albums.updateOne(
            { _id: albumId, weddingId },
            {
              $setOnInsert: {
                status: "disabled",
                tokenHash: hashToken(createOpaqueToken()),
                uploadEnabled: false,
                createdAt: now,
                updatedAt: now,
              },
            },
            { session, upsert: true },
          );
        const slot = await albums.updateOne(
          {
            _id: albumId,
            weddingId,
            ...(guest
              ? {
                  tokenHash: album!.tokenHash,
                  status: "active" as const,
                  uploadEnabled: true,
                  publicUntil: { $gt: new Date() },
                }
              : {}),
            $or: [
              { uploadCount: { $exists: false } },
              { uploadCount: { $lt: 25000 } },
            ],
          },
          { $inc: { uploadCount: 1 } },
          { session },
        );
        if (!slot.matchedCount)
          throw new AlbumError("Uploads are closed or the album is full.", 409);
        p.jobId = await schedule(db, session, p, "photo.delete", true);
        await photos.insertOne(p, { session });
      }),
    );
    return { id: _id.toHexString(), url };
  }
  const p = await photos.findOne({ ...scope, _id: id(input.id) });
  if (!p) throw new AlbumError("Photo not found.", 404);
  if (action === "view" && p.status === "ready")
    return {
      url: await signView(
        objectKeys(weddingId, albumId, p._id).displayKey,
        ttl(300),
      ),
    };
  if (action === "complete") {
    if (guest && p.tokenHash !== album!.tokenHash) throw closed();
    if (["ready", "processing", "queued"].includes(p.status))
      return { accepted: true };
    if (
      p.status !== "awaiting_upload" ||
      +p.uploadUntil + 3600000 < Date.now() ||
      !(await uploaded(p))
    )
      throw new AlbumError("Upload could not be verified.");
  } else if (
    !staff ||
    !(
      (action === "retry" && p.status === "failed") ||
      (action === "delete" && ["ready", "failed"].includes(p.status))
    )
  )
    throw closed();
  const remove = action === "delete" || p.failureCode === "delete_failed";
  const job = await db.client.withSession((session) =>
    session.withTransaction(async () => {
      const jobId = await schedule(
        db,
        session,
        p,
        remove ? "photo.delete" : "photo.process",
      );
      const changed = await photos.updateOne(
        { ...scope, _id: p._id, status: p.status, jobId: p.jobId },
        {
          $set: {
            status: remove ? "deletion_pending" : "queued",
            updatedAt: now,
            jobId,
          },
          $unset: { failureCode: "" },
        },
        { session },
      );
      if (!changed.matchedCount)
        throw new AlbumError(
          "This photo has changed. Refresh to see its status.",
          409,
        );
      if (action !== "complete") await audit(session, p._id, "photo");
      else
        await db
          .collection("jobs")
          .updateOne(
            { _id: p.jobId, weddingId, state: "queued" },
            { $set: { state: "cancelled", updatedAt: now } },
            { session },
          );
      return jobId;
    }),
  );
  dispatch(job);
  return { accepted: true };
}

export async function albumSummary(weddingId: ObjectId) {
  const db = await getDatabase();
  const album = await db
    .collection<AlbumRecord>("albums")
    .findOne({ weddingId });
  if (!album) return { label: "Not activated", count: 0 };
  const count = await db
    .collection<PhotoRecord>("photos")
    .countDocuments({ weddingId, albumId: album._id, status: "ready" });
  return {
    label: open(album)
      ? album.uploadEnabled
        ? "Open"
        : "View only"
      : "Private",
    count,
  };
}
