import type { ObjectId } from "mongodb";

/** A session record stores only the hash of its opaque browser token. */
export type SessionRecord = {
  _id: ObjectId;
  userId: string;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  lastSeenAt: Date;
  revokedAt: Date | null;
  userAgent: string | null;
  ipAddressHash: string | null;
};
