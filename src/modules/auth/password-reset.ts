import { ObjectId } from "mongodb";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { createOpaqueToken, derivePassword, hashToken } from "@/modules/auth/credentials";
import { sealInvitationToken } from "@/modules/auth/invitation-seal";
import type { SessionRecord } from "@/modules/auth/session";
import type { AuthTokenRecord, MembershipRecord, UserRecord } from "@/modules/auth/types";
import type { EmailDeliveryRecord } from "@/modules/email/types";
import type { JobRecord } from "@/modules/jobs/types";
import type { WeddingRecord } from "@/modules/weddings/types";

const RESET_LIFETIME_MS = 30 * 60 * 1000;

/** Requests never reveal whether an account exists. */
export async function queuePasswordReset(emailNormalized: string) {
  const db = await getDatabase();
  const client = await getMongoClient();
  const session = client.startSession();
  try {
    return await session.withTransaction(async () => {
      const user = await db.collection<UserRecord>(collections.users).findOne(
        { emailNormalized, status: "active" }, { session },
      );
      if (!user) return "no_active_user" as const;
      const memberships = await db.collection<MembershipRecord>(collections.memberships)
        .find({ userId: user._id, status: "active" }, { session }).sort({ createdAt: 1 }).toArray();
      if (!memberships.length) return "no_active_membership" as const;
      const wedding = await db.collection<WeddingRecord>(collections.weddings).findOne(
        { _id: { $in: memberships.map((membership) => membership.weddingId) }, lifecycle: "active" },
        { session },
      );
      if (!wedding) return "no_active_wedding" as const;
      const now = new Date();
      const token = createOpaqueToken();
      const tokenId = new ObjectId();
      const deliveryId = new ObjectId();
      const deliveryKey = `password-reset:${tokenId.toHexString()}`;
      const tokenRecord: AuthTokenRecord = {
        _id: tokenId, purpose: "password_reset", tokenHash: hashToken(token),
        userId: user._id, emailNormalized, expiresAt: new Date(now.getTime() + RESET_LIFETIME_MS),
        usedAt: null, createdAt: now,
      };
      const delivery: EmailDeliveryRecord = {
        _id: deliveryId, weddingId: wedding._id, deliveryKey, recipientEmail: emailNormalized,
        recipientName: user.displayName, template: "password_reset", providerMessageId: null,
        status: "queued", attempts: 0, failureCode: null, acceptedAt: null, deliveredAt: null,
        createdAt: now, updatedAt: now,
      };
      const job: JobRecord = {
        _id: deliveryId, type: "email.send", weddingId: wedding._id,
        payload: { kind: "password_reset", authTokenId: tokenId.toHexString(),
          emailDeliveryId: deliveryId.toHexString(), sealedToken: sealInvitationToken(token) },
        state: "queued", priority: 20, runAt: now, attempts: 0, maxAttempts: 5,
        idempotencyKey: deliveryKey, createdAt: now, updatedAt: now,
      };
      await db.collection<AuthTokenRecord>(collections.authTokens).insertOne(tokenRecord, { session });
      await db.collection<EmailDeliveryRecord>(collections.emailDeliveries).insertOne(delivery, { session });
      await db.collection<JobRecord>(collections.jobs).insertOne(job, { session });
      return "queued" as const;
    });
  } finally { await session.endSession(); }
}

export async function resetPassword(token: string, password: string) {
  const db = await getDatabase();
  const tokens = db.collection<AuthTokenRecord>(collections.authTokens);
  const tokenHash = hashToken(token);
  const valid = await tokens.findOne({
    tokenHash, purpose: "password_reset", usedAt: null, expiresAt: { $gt: new Date() },
  });
  if (!valid?.userId) return false;
  const credential = await derivePassword(password);
  const session = (await getMongoClient()).startSession();
  try {
    return await session.withTransaction(async () => {
      const now = new Date();
      const claimed = await tokens.findOneAndUpdate(
        { _id: valid._id, tokenHash, purpose: "password_reset", usedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now } }, { session, returnDocument: "after" },
      );
      if (!claimed?.userId) return false;
      const updated = await db.collection<UserRecord>(collections.users).updateOne(
        { _id: claimed.userId, status: "active", emailNormalized: claimed.emailNormalized },
        { $set: { passwordCredential: credential, updatedAt: now } }, { session },
      );
      if (!updated.matchedCount) throw new Error("RESET_ACCOUNT_UNAVAILABLE");
      await tokens.updateMany(
        { userId: claimed.userId, purpose: "password_reset", usedAt: null },
        { $set: { usedAt: now } }, { session },
      );
      await db.collection<SessionRecord>(collections.sessions).updateMany(
        { userId: claimed.userId, revokedAt: null }, { $set: { revokedAt: now } }, { session },
      );
      return true;
    });
  } finally { await session.endSession(); }
}
