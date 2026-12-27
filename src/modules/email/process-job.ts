import { sendEventInvitation } from "@/worker/handlers/event-invitation";
import { randomInt } from "node:crypto";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import type { JobRecord } from "@/modules/jobs/types";
import { sendManagerInvitation } from "@/worker/handlers/manager-invitation";
import { sendPasswordReset } from "@/worker/handlers/password-reset";
import { markEmailJobStatus } from "@/worker/handlers/email-job-status";

async function finishJob(job: JobRecord, status: "completed" | "cancelled") {
  const db = await getDatabase();
  const now = new Date();
  await db.collection<JobRecord>(collections.jobs).updateOne(
    { _id: job._id, state: "running", lockedBy: job.lockedBy, attempts: job.attempts },
    {
      $set: {
        state: status,
        updatedAt: now,
        ...(status === "completed" ? { completedAt: now } : {}),
      },
      $unset: {
        lockedBy: "",
        lockedUntil: "",
        "payload.sealedToken": "",
      },
    },
  );
}

async function retryOrFail(job: JobRecord, error: unknown) {
  const exhausted = job.attempts >= job.maxAttempts;
  const now = new Date();
  const baseDelay = job.attempts <= 2 ? 2000 * job.attempts : Math.min(
    30_000 * 2 ** Math.max(0, job.attempts - 1),
    60 * 60 * 1000,
  );
  const delay =
    baseDelay + randomInt(0, Math.max(1, Math.floor(baseDelay / 5)));
  const db = await getDatabase();
  const update = await db.collection<JobRecord>(collections.jobs).updateOne(
    { _id: job._id, state: "running", lockedBy: job.lockedBy, attempts: job.attempts },
    {
      $set: {
        state: exhausted ? "failed" : "queued",
        runAt: new Date(now.getTime() + delay),
        lastError: "email_send_failed",
        updatedAt: now,
      },
      $unset: {
        lockedBy: "",
        lockedUntil: "",
        ...(exhausted ? { "payload.sealedToken": "" } : {}),
      },
    },
  );
  if (!update.matchedCount) return;
  if (exhausted) await markEmailJobStatus(job, "failed");
  console.warn(
    JSON.stringify({
      service: "worker",
      event: exhausted ? "job_failed" : "job_retry_scheduled",
      jobId: job._id.toHexString(),
      attempt: job.attempts,
      errorCode:
        error instanceof Error &&
        "failureCode" in error &&
        typeof error.failureCode === "string"
          ? error.failureCode
          : error instanceof Error
            ? error.name
            : "unknown_error",
    }),
  );
  return exhausted ? undefined : delay;
}

export async function processJob(job: JobRecord) {
  try {
    if (job.attempts > job.maxAttempts) throw new Error("Attempts exhausted");
    const result = job.payload.kind === "password_reset"
      ? await sendPasswordReset(job)
      : job.payload.kind === "event_invitation"
        ? await sendEventInvitation(job)
        : await sendManagerInvitation(job);
    if (result === "cancelled") {
      await markEmailJobStatus(job, "cancelled");
    }
    await finishJob(job, result === "accepted" ? "completed" : "cancelled");
    console.info(
      JSON.stringify({
        service: "worker",
        event: result === "accepted" ? "job_completed" : "job_cancelled",
        jobId: job._id.toHexString(),
        attempt: job.attempts,
      }),
    );
  } catch (error) {
    try {
      return await retryOrFail(job, error);
    } catch (updateError) {
      console.error(
        JSON.stringify({
          service: "worker",
          event: "job_state_update_failed",
          jobId: job._id.toHexString(),
          errorCategory:
            updateError instanceof Error ? updateError.name : "UnknownError",
        }),
      );
    }
  }
}
