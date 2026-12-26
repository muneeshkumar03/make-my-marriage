import { ObjectId } from "mongodb";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { captureLocalInvitation } from "@/infrastructure/email/local-inbox";
import { hashToken } from "@/modules/auth/credentials";
import { openInvitationToken, type SealedInvitationToken } from "@/modules/auth/invitation-seal";
import type { AuthTokenRecord, UserRecord } from "@/modules/auth/types";
import { emailDeliveryMode, getEmailProvider } from "@/modules/email/provider";
import type { EmailDeliveryRecord } from "@/modules/email/types";
import type { JobRecord } from "@/modules/jobs/types";

export async function sendPasswordReset(job: JobRecord) {
  const { authTokenId, emailDeliveryId, sealedToken } = job.payload;
  if (!job.weddingId || typeof authTokenId !== "string" || !ObjectId.isValid(authTokenId) ||
      typeof emailDeliveryId !== "string" || !ObjectId.isValid(emailDeliveryId) ||
      !sealedToken || typeof sealedToken !== "object") return "cancelled" as const;
  const sealed = sealedToken as SealedInvitationToken;
  if (sealed.version !== 1 || typeof sealed.iv !== "string" ||
      typeof sealed.tag !== "string" || typeof sealed.ciphertext !== "string") return "cancelled" as const;
  const db = await getDatabase();
  const deliveryId = new ObjectId(emailDeliveryId);
  const delivery = await db.collection<EmailDeliveryRecord>(collections.emailDeliveries)
    .findOne({ _id: deliveryId, weddingId: job.weddingId, template: "password_reset" });
  if (delivery?.status === "accepted" && delivery.providerMessageId) return "accepted" as const;
  if (!delivery || delivery.status !== "queued") return "cancelled" as const;
  const token = openInvitationToken(sealed);
  const record = await db.collection<AuthTokenRecord>(collections.authTokens).findOne({
    _id: new ObjectId(authTokenId), tokenHash: hashToken(token), purpose: "password_reset",
    emailNormalized: delivery.recipientEmail, usedAt: null, expiresAt: { $gt: new Date() },
  });
  if (!record?.userId) return "cancelled" as const;
  const user = await db.collection<UserRecord>(collections.users).findOne({
    _id: record.userId, emailNormalized: record.emailNormalized, status: "active",
  });
  if (!user) return "cancelled" as const;
  const base = new URL(process.env.APP_BASE_URL || "http://localhost:3000");
  if (process.env.NODE_ENV === "production" && base.protocol !== "https:") throw new Error("APP_BASE_URL_INVALID");
  const url = new URL("/reset-password", base);
  url.hash = new URLSearchParams({ token }).toString();
  const resetUrl = url.toString();
  const mode = emailDeliveryMode();
  let providerMessageId: string;
  if (mode === "local") {
    providerMessageId = captureLocalInvitation({
      key: delivery.deliveryKey, recipient: delivery.recipientEmail, subject: "Reset your TheGather password",
      invitationUrl: resetUrl, expiresAt: record.expiresAt, linkLabel: "Reset password",
    });
  } else if (mode === "resend") {
    const from = process.env.EMAIL_FROM;
    if (!from || /[\r\n]/.test(from)) throw new Error("EMAIL_FROM_INVALID");
    const provider = getEmailProvider();
    if (provider.mode !== "live") throw new Error("EMAIL_PROVIDER_UNAVAILABLE");
    const safeUrl = resetUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const result = await provider.client.emails.send({
      from, to: delivery.recipientEmail, subject: "Reset your TheGather password",
      text: `A password reset was requested for your TheGather account. Use this one-time link within 30 minutes: ${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
      html: `<p>A password reset was requested for your TheGather account.</p><p><a href="${safeUrl}">Reset password</a></p><p>This link expires in 30 minutes. If you did not request this, you can ignore this email.</p>`,
    }, { idempotencyKey: delivery.deliveryKey });
    if (result.error) throw Object.assign(new Error("EMAIL_PROVIDER_REJECTED"), { failureCode: "resend_rejected" });
    if (!result.data?.id) throw new Error("EMAIL_PROVIDER_MISSING_MESSAGE_ID");
    providerMessageId = result.data.id;
  } else throw new Error("EMAIL_PROVIDER_UNAVAILABLE");
  const now = new Date();
  await db.collection<EmailDeliveryRecord>(collections.emailDeliveries).updateOne(
    { _id: deliveryId, weddingId: job.weddingId, status: "queued" },
    { $set: { status: "accepted", providerMessageId, deliveryProvider: mode, attempts: job.attempts,
      failureCode: null, acceptedAt: now, updatedAt: now } },
  );
  return "accepted" as const;
}
