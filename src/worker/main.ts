import { loadEnvConfig } from "@next/env";
import {
  startLocalInbox,
  stopLocalInbox,
} from "@/infrastructure/email/local-inbox";

loadEnvConfig(process.cwd());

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

async function run() {
  // Load database modules only after the worker has loaded its environment.
  const [config, mongodb, seal, provider, jobs, handler] = await Promise.all([
    import("@/infrastructure/config"),
    import("@/infrastructure/mongodb/client"),
    import("@/modules/auth/invitation-seal"),
    import("@/modules/email/provider"),
    import("@/modules/jobs/repository"),
    import("@/modules/email/process-job"),
  ]);
  if (!config.isDemoMode() && provider.emailDeliveryMode() === "local") {
    await startLocalInbox();
    console.info("Local email inbox: http://127.0.0.1:8025");
  }
  console.info(
    JSON.stringify({
      service: "worker",
      event: "started",
      mode: config.isDemoMode() ? "demo" : "live",
      workerId,
    }),
  );
  const photos = await import("@/modules/photos/process");
  const storage = [
    "R2_ACCOUNT_ID",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_BUCKET_NAME",
  ].every((key) => process.env[key] && process.env[key] !== "replace-me");
  while (!stopping) {
    let worked = false;
    if (!config.isDemoMode() && storage) {
      try {
        mongoUsed = true;
        worked = await photos.processPhoto();
      } catch {
        console.warn("Photo queue unavailable");
      }
    }
    if (stopping) break;
    if (!config.isDemoMode()) {
      if (
        provider.emailDeliveryMode() === "unavailable" ||
        !seal.invitationEncryptionConfigured()
      ) {
        if (!warnedUnavailable) {
          console.warn(
            "Authentication email is not configured; the worker will leave email jobs untouched.",
          );
          warnedUnavailable = true;
        }
      } else {
        try {
          mongoUsed = true;
          const job = await jobs.claimNextAuthEmailJob(workerId);
          if (job) {
            warnedUnavailable = false;
            await handler.processJob(job);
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
    if (!worked) await pause();
  }
  if (mongoUsed) {
    await (await mongodb.getMongoClient().catch(() => null))?.close();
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
