import { ObjectId } from "mongodb";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import {
  openInvitationToken,
  type SealedInvitationToken,
} from "@/modules/auth/invitation-seal";
import { hashToken } from "@/modules/auth/credentials";
import type { AuthTokenRecord, MembershipRecord } from "@/modules/auth/types";
import type { EmailDeliveryRecord } from "@/modules/email/types";
import {
  emailDeliveryMode,
  getEmailProvider,
} from "@/modules/email/provider";
import { captureLocalInvitation } from "@/infrastructure/email/local-inbox";
import type { JobRecord } from "@/modules/jobs/types";
import type { WeddingRecord } from "@/modules/weddings/types";

type ManagerInvitationPayload = {
  kind: "manager_invitation";
  authTokenId: string;
  emailDeliveryId: string;
  sealedToken: SealedInvitationToken;
};

function parsePayload(job: JobRecord): ManagerInvitationPayload | null {
  const payload = job.payload;
  const sealed = payload.sealedToken;
  if (
    payload.kind !== "manager_invitation" ||
    typeof payload.authTokenId !== "string" ||
    !ObjectId.isValid(payload.authTokenId) ||
    typeof payload.emailDeliveryId !== "string" ||
    !ObjectId.isValid(payload.emailDeliveryId) ||
    !sealed ||
    typeof sealed !== "object" ||
    (sealed as Record<string, unknown>).version !== 1 ||
    typeof (sealed as Record<string, unknown>).iv !== "string" ||
    typeof (sealed as Record<string, unknown>).tag !== "string" ||
    typeof (sealed as Record<string, unknown>).ciphertext !== "string"
  ) {
    return null;
  }
  return payload as unknown as ManagerInvitationPayload;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const escapes: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return escapes[character];
  });
}

export async function sendManagerInvitation(job: JobRecord) {
  const payload = parsePayload(job);
  if (!payload || !job.weddingId) return "cancelled" as const;
  const db = await getDatabase();
  const weddingId = job.weddingId;
  const deliveryId = new ObjectId(payload.emailDeliveryId);
  const authTokenId = new ObjectId(payload.authTokenId);
  const delivery = await db
    .collection<EmailDeliveryRecord>(collections.emailDeliveries)
    .findOne({
      _id: deliveryId,
      weddingId,
      template: "manager_invitation",
    });
  if (
    !delivery ||
    delivery.status === "cancelled" ||
    delivery.status === "failed"
  ) {
    return "cancelled" as const;
  }
  if (delivery.status === "accepted" && delivery.providerMessageId) {
    return "accepted" as const;
  }
  if (delivery.status !== "queued") return "cancelled" as const;
  const rawToken = openInvitationToken(payload.sealedToken);
  const authToken = await db
    .collection<AuthTokenRecord>(collections.authTokens)
    .findOne({
      _id: authTokenId,
      tokenHash: hashToken(rawToken),
      purpose: { $in: ["manager_invite", "admin_invite"] },
      usedAt: null,
      expiresAt: { $gt: new Date() },
    });
  if (!delivery || !authToken?.membershipId) return "cancelled" as const;
  const membership = await db
    .collection<MembershipRecord>(collections.memberships)
    .findOne({
      _id: authToken.membershipId,
      weddingId,
      emailNormalized: delivery.recipientEmail,
      role: authToken.purpose === "admin_invite" ? "admin" : "manager",
      status: "invited",
    });
  const wedding = await db
    .collection<WeddingRecord>(collections.weddings)
    .findOne({
      _id: weddingId,
      lifecycle: "active",
    });
  if (!membership || !wedding) return "cancelled" as const;
  const invitedRole = membership.role === "admin" ? "Admin" : "Manager";

  const baseUrl = new URL(process.env.APP_BASE_URL || "http://localhost:3000");
  if (process.env.NODE_ENV === "production" && baseUrl.protocol !== "https:") {
    throw new Error("APP_BASE_URL_INVALID");
  }
  const invitationUrl = new URL(`/invite/${rawToken}`, baseUrl).toString();
  const recipientName = delivery.recipientName || "there";
  const safeName = escapeHtml(recipientName);
  const safeWedding = escapeHtml(wedding.name);
  const safeUrl = escapeHtml(invitationUrl);
  const mode = emailDeliveryMode();
  let providerMessageId: string;
  if (mode === "local") {
    providerMessageId = captureLocalInvitation({
      key: delivery.deliveryKey,
      recipient: delivery.recipientEmail,
      subject: `You're invited to plan ${wedding.name}`,
      invitationUrl,
      expiresAt: authToken.expiresAt,
    });
  } else if (mode === "resend") {
    const from = process.env.EMAIL_FROM;
    if (!from || /[\r\n]/.test(from)) throw new Error("EMAIL_FROM_INVALID");
    const provider = getEmailProvider();
    if (provider.mode !== "live") throw new Error("EMAIL_PROVIDER_UNAVAILABLE");
    const result = await provider.client.emails.send(
      {
        from,
        to: delivery.recipientEmail,
        subject: `You're invited to plan ${wedding.name}`,
        text: `Hello ${recipientName},\n\nYou have been invited to join ${wedding.name} as an ${invitedRole}. Set up your account using this one-time link: ${invitationUrl}\n\nThe link expires in seven days.`,
        html: `<p>Hello ${safeName},</p><p>You have been invited to join <strong>${safeWedding}</strong> as an ${invitedRole}.</p><p><a href="${safeUrl}">Set up your account</a></p><p>This one-time link expires in seven days.</p>`,
      },
      { idempotencyKey: delivery.deliveryKey },
    );
    if (result.error) {
      const providerCode = result.error.name;
      const senderDomainUnverified =
        providerCode === "invalid_from_address" ||
        /domain.{0,80}(not verified|verify)/i.test(result.error.message);
      const failureCode = senderDomainUnverified
        ? "sender_domain_unverified"
        : `resend_${providerCode}`;
      throw Object.assign(new Error("EMAIL_PROVIDER_REJECTED"), {
        failureCode,
      });
    }
    if (!result.data?.id) {
      throw Object.assign(new Error("EMAIL_PROVIDER_MISSING_MESSAGE_ID"), {
        failureCode: "resend_missing_message_id",
      });
    }
    providerMessageId = result.data.id;
  } else {
    throw new Error("EMAIL_PROVIDER_UNAVAILABLE");
  }

  const now = new Date();
  await db
    .collection<EmailDeliveryRecord>(collections.emailDeliveries)
    .updateOne(
      { _id: deliveryId, weddingId, status: "queued" },
      {
        $set: {
          status: "accepted",
          providerMessageId,
          deliveryProvider: mode,
          attempts: job.attempts,
          failureCode: null,
          acceptedAt: now,
          updatedAt: now,
        },
      },
    );
  return "accepted" as const;
}

export async function markManagerInvitationCancelled(job: JobRecord) {
  const payload = parsePayload(job);
  if (!payload || !job.weddingId) return;
  await (
    await getDatabase()
  )
    .collection<EmailDeliveryRecord>(collections.emailDeliveries)
    .updateOne(
      {
        _id: new ObjectId(payload.emailDeliveryId),
        weddingId: job.weddingId,
        status: "queued",
      },
      { $set: { status: "cancelled", updatedAt: new Date() } },
    );
}

export async function markManagerInvitationFailed(job: JobRecord) {
  const payload = parsePayload(job);
  if (!payload || !job.weddingId) return;
  await (
    await getDatabase()
  )
    .collection<EmailDeliveryRecord>(collections.emailDeliveries)
    .updateOne(
      {
        _id: new ObjectId(payload.emailDeliveryId),
        weddingId: job.weddingId,
        status: "queued",
      },
      {
        $set: {
          status: "failed",
          attempts: job.attempts,
          failureCode: "email_send_failed",
          updatedAt: new Date(),
        },
      },
    );
}
