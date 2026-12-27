import { getDatabase } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { captureLocalInvitation } from "@/infrastructure/email/local-inbox";
import {
  openInvitationToken,
  type SealedInvitationToken,
} from "@/modules/auth/invitation-seal";
import { resolveInvitation } from "@/modules/invitations/household";
import { emailDeliveryMode, getEmailProvider } from "@/modules/email/provider";
import type { EmailDeliveryRecord } from "@/modules/email/types";
import type { JobRecord } from "@/modules/jobs/types";

export async function sendEventInvitation(job: JobRecord) {
  if (!job.weddingId || job.payload.emailDeliveryId !== job._id.toHexString())
    return "cancelled" as const;
  const secret = openInvitationToken(
    job.payload.sealedToken as SealedInvitationToken,
  );
  const invitation = await resolveInvitation(job._id, secret, job.weddingId);
  if (!invitation) return "cancelled" as const;
  const { delivery } = invitation;
  if (delivery.providerMessageId) return "accepted" as const;
  if (delivery.status !== "queued") return "cancelled" as const;
  const link = new URL("/i/view", process.env.APP_BASE_URL);
  link.hash = delivery._id.toHexString() + "." + secret;
  const mode = emailDeliveryMode();
  const subject = "Your wedding invitation from TheGather";
  let providerMessageId: string;
  if (mode === "local") {
    providerMessageId = captureLocalInvitation({
      key: delivery.deliveryKey,
      recipient: delivery.recipientEmail,
      subject,
      invitationUrl: link.href,
      linkLabel: "View invitation",
      expiresAt: new Date(Date.now() + 86400000),
    });
  } else if (mode === "resend") {
    const provider = getEmailProvider();
    if (provider.mode !== "live" || !process.env.EMAIL_FROM)
      throw Error("EMAIL_UNAVAILABLE");
    const result = await provider.client.emails.send(
      {
        from: process.env.EMAIL_FROM,
        to: delivery.recipientEmail,
        subject,
        text:
          "You’re invited! Open your household’s private invitation to see the celebrations, times and venues. Please keep this link private.\n\n" +
          link.href,
      },
      { idempotencyKey: delivery.deliveryKey },
    );
    if (result.error || !result.data?.id)
      throw Object.assign(Error("EMAIL_FAILED"), {
        failureCode: "resend_rejected",
      });
    providerMessageId = result.data.id;
  } else throw Error("EMAIL_UNAVAILABLE");
  const db = await getDatabase();
  await db
    .collection<EmailDeliveryRecord>(collections.emailDeliveries)
    .updateOne(
      { _id: job._id, weddingId: job.weddingId, status: "queued" },
      {
        $set: {
          status: "accepted",
          providerMessageId,
          deliveryProvider: mode,
          attempts: job.attempts,
          acceptedAt: new Date(),
          updatedAt: new Date(),
        },
      },
    );
  return "accepted" as const;
}
