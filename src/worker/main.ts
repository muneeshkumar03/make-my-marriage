import { randomInt } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import type { JobRecord } from "@/modules/jobs/types";
import { startLocalInbox, stopLocalInbox } from "@/infrastructure/email/local-inbox";

loadEnvConfig(process.cwd());

type Dependencies = {
  isDemoMode: typeof import("@/infrastructure/config").isDemoMode;
  getDatabase: typeof import("@/infrastructure/mongodb/client").getDatabase;
  getMongoClient: typeof import("@/infrastructure/mongodb/client").getMongoClient;
  collections: typeof import("@/infrastructure/mongodb/collections").collections;
  invitationEncryptionConfigured: typeof import("@/modules/auth/invitation-seal").invitationEncryptionConfigured;
  emailDeliveryMode: typeof import("@/modules/email/provider").emailDeliveryMode;
  claimNextAuthEmailJob: typeof import("@/modules/jobs/repository").claimNextAuthEmailJob;
  markEmailJobStatus: typeof import("./handlers/email-job-status").markEmailJobStatus;
  sendManagerInvitation: typeof import("./handlers/manager-invitation").sendManagerInvitation;
  sendPasswordReset: typeof import("./handlers/password-reset").sendPasswordReset;
};
let dependencies: Dependencies | undefined;

function getDependencies() {
  if (!dependencies) throw new Error("Worker dependencies are unavailable");
  return dependencies;
}

let stopping = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let wakePoll: (() => void) | undefined;
let warnedUnavailable = false;
let mongoUsed = false;
const workerId = process.env.WORKER_ID || `worker-${process.pid}`;
const configuredInterval = Number(process.env.WORKER_POLL_INTERVAL_MS || 3000);
const pollInterval = Number.isFinite(configuredInterval)
  ? Math.max(500, Math.min(configuredInterval, 60_000))
  : 3000;

function stop(signal: string) {
  console.info(
    JSON.stringify({ service: "worker", event: "shutdown_requested", signal }),
  );
  stopping = true;
  if (timer) clearTimeout(timer);
  wakePoll?.();
}
process.once("SIGTERM", () => stop("SIGTERM"));
process.once("SIGINT", () => stop("SIGINT"));

function invitationDeliveryConfigured() {
  const deps = getDependencies();
  return (
    deps.emailDeliveryMode() !== "unavailable" &&
    deps.invitationEncryptionConfigured()
  );
}

async function finishJob(job: JobRecord, status: "completed" | "cancelled") {
  const deps = getDependencies();
  const db = await deps.getDatabase();
  const now = new Date();
  await db.collection<JobRecord>(deps.collections.jobs).updateOne(
    { _id: job._id, state: "running", lockedBy: workerId },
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
  const deps = getDependencies();
  const exhausted = job.attempts >= job.maxAttempts;
  const now = new Date();
  const baseDelay = Math.min(
    30_000 * 2 ** Math.max(0, job.attempts - 1),
    60 * 60 * 1000,
  );
  const delay =
    baseDelay + randomInt(0, Math.max(1, Math.floor(baseDelay / 5)));
  const db = await deps.getDatabase();
  await db.collection<JobRecord>(deps.collections.jobs).updateOne(
    { _id: job._id, state: "running", lockedBy: workerId },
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
  if (exhausted) await deps.markEmailJobStatus(job, "failed");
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
}

async function processJob(job: JobRecord) {
  const deps = getDependencies();
  try {
    const result = job.payload.kind === "password_reset"
      ? await deps.sendPasswordReset(job)
      : await deps.sendManagerInvitation(job);
    if (result === "cancelled") {
      await deps.markEmailJobStatus(job, "cancelled");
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
      await retryOrFail(job, error);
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

async function run() {
  const [
    config,
    mongodb,
    collectionNames,
    invitationSeal,
    emailProvider,
    jobs,
    handler,
    resetHandler,
    jobStatus,
  ] = await Promise.all([
    import("@/infrastructure/config"),
    import("@/infrastructure/mongodb/client"),
    import("@/infrastructure/mongodb/collections"),
    import("@/modules/auth/invitation-seal"),
    import("@/modules/email/provider"),
    import("@/modules/jobs/repository"),
    import("./handlers/manager-invitation"),
    import("./handlers/password-reset"),
    import("./handlers/email-job-status"),
  ]);
  dependencies = {
    isDemoMode: config.isDemoMode,
    getDatabase: mongodb.getDatabase,
    getMongoClient: mongodb.getMongoClient,
    collections: collectionNames.collections,
    invitationEncryptionConfigured:
      invitationSeal.invitationEncryptionConfigured,
    emailDeliveryMode: emailProvider.emailDeliveryMode,
    claimNextAuthEmailJob: jobs.claimNextAuthEmailJob,
    markEmailJobStatus: jobStatus.markEmailJobStatus,
    sendManagerInvitation: handler.sendManagerInvitation,
    sendPasswordReset: resetHandler.sendPasswordReset,
  };
  const deps = getDependencies();
  if (!deps.isDemoMode() && deps.emailDeliveryMode() === "local") {
    await startLocalInbox();
    console.info("Local email inbox: http://127.0.0.1:8025");
  }
  console.info(
    JSON.stringify({
      service: "worker",
      event: "started",
      mode: deps.isDemoMode() ? "demo" : "live",
      workerId,
    }),
  );
  while (!stopping) {
    if (!deps.isDemoMode()) {
      if (!invitationDeliveryConfigured()) {
        if (!warnedUnavailable) {
          console.warn(
            "Authentication email is not configured; the worker will leave queued jobs untouched.",
          );
          warnedUnavailable = true;
        }
      } else {
        try {
          mongoUsed = true;
          const job = await deps.claimNextAuthEmailJob(workerId);
          if (job) {
            warnedUnavailable = false;
            await processJob(job);
            continue;
          }
        } catch (error) {
          if (!warnedUnavailable) {
            console.warn(
              JSON.stringify({
                service: "worker",
                event: "poll_failed",
                errorCategory:
                  error instanceof Error ? error.name : "UnknownError",
              }),
            );
            warnedUnavailable = true;
          }
        }
      }
    }
    await pause();
  }
  if (mongoUsed) {
    await (await deps.getMongoClient().catch(() => null))?.close();
  }
  await stopLocalInbox();
  console.info(
    JSON.stringify({ service: "worker", event: "stopped", workerId }),
  );
}

function pause() {
  return new Promise<void>((resolve) => {
    wakePoll = () => {
      wakePoll = undefined;
      resolve();
    };
    timer = setTimeout(() => {
      timer = undefined;
      wakePoll = undefined;
      resolve();
    }, pollInterval);
  });
}

run().catch((error) => {
  console.error(
    JSON.stringify({
      service: "worker",
      event: "stopped_unexpectedly",
      errorCategory: error instanceof Error ? error.name : "UnknownError",
    }),
  );
  process.exitCode = 1;
});
