import { ObjectId } from "mongodb";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import type { EmailDeliveryRecord } from "@/modules/email/types";
import type { JobRecord } from "@/modules/jobs/types";

export async function markEmailJobStatus(job: JobRecord, status: "cancelled" | "failed") {
  const id = job.payload.emailDeliveryId;
  if (!job.weddingId || typeof id !== "string" || !ObjectId.isValid(id) ||
      !["manager_invitation", "password_reset", "event_invitation"].includes(String(job.payload.kind))) return;
  const db = await getDatabase();
  await db.collection<EmailDeliveryRecord>(collections.emailDeliveries).updateOne(
    { _id: new ObjectId(id), weddingId: job.weddingId, status: "queued", template: String(job.payload.kind) },
    { $set: { status, attempts: job.attempts, updatedAt: new Date(),
      ...(status === "failed" ? { failureCode: "email_send_failed" } : {}) } },
  );
}
