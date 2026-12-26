import { ObjectId, type ClientSession, type Db } from "mongodb";
import { collections } from "@/infrastructure/mongodb/collections";
import { createOpaqueToken, hashToken } from "@/modules/auth/credentials";
import { sealInvitationToken } from "@/modules/auth/invitation-seal";
import type { AuthTokenRecord, MembershipRecord } from "@/modules/auth/types";
import type { EmailDeliveryRecord } from "@/modules/email/types";
import type { JobRecord } from "@/modules/jobs/types";
import type { WeddingRecord } from "@/modules/weddings/types";

export const MANAGER_INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export async function queueManagerInvitation(input: {
  db: Db;
  session: ClientSession;
  wedding: WeddingRecord;
  membership: MembershipRecord;
  recipientName: string;
}) {
  const now = new Date();
  const rawToken = createOpaqueToken(32);
  const authTokenId = new ObjectId();
  const deliveryId = new ObjectId();
  const tokenRecord: AuthTokenRecord = {
    _id: authTokenId,
    purpose: input.membership.role === "admin" ? "admin_invite" : "manager_invite",
    tokenHash: hashToken(rawToken),
    membershipId: input.membership._id,
    emailNormalized: input.membership.emailNormalized,
    expiresAt: new Date(now.getTime() + MANAGER_INVITATION_LIFETIME_MS),
    usedAt: null,
    createdAt: now,
  };
  const deliveryKey = `manager-invite:${input.membership._id.toHexString()}:${authTokenId.toHexString()}`;
  const delivery: EmailDeliveryRecord = {
    _id: deliveryId,
    weddingId: input.wedding._id,
    deliveryKey,
    recipientEmail: input.membership.emailNormalized,
    recipientName: input.recipientName,
    template: "manager_invitation",
    providerMessageId: null,
    status: "queued",
    attempts: 0,
    failureCode: null,
    acceptedAt: null,
    deliveredAt: null,
    createdAt: now,
    updatedAt: now,
  };
  const job: JobRecord = {
    _id: deliveryId,
    type: "email.send",
    weddingId: input.wedding._id,
    payload: {
      kind: "manager_invitation",
      authTokenId: authTokenId.toHexString(),
      emailDeliveryId: deliveryId.toHexString(),
      sealedToken: sealInvitationToken(rawToken),
    },
    state: "queued",
    priority: 20,
    runAt: now,
    attempts: 0,
    maxAttempts: 5,
    idempotencyKey: deliveryKey,
    createdAt: now,
    updatedAt: now,
  };

  await input.db
    .collection<AuthTokenRecord>(collections.authTokens)
    .insertOne(tokenRecord, { session: input.session });
  await input.db
    .collection<EmailDeliveryRecord>(collections.emailDeliveries)
    .insertOne(delivery, { session: input.session });
  await input.db
    .collection<JobRecord>(collections.jobs)
    .insertOne(job, { session: input.session });

  return { deliveryId, expiresAt: tokenRecord.expiresAt };
}
