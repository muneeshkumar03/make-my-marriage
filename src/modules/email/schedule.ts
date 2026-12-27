import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type { ObjectId } from "mongodb";
import { after } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { claimNextAuthEmailJob } from "@/modules/jobs/repository";
import { emailDeliveryMode } from "./provider";
import { processJob } from "./process-job";

/** Only schedule committed jobs. Local capture belongs to the inbox process. */
export function scheduleAuthEmail(deliveryId: ObjectId) {
  if (isDemoMode() || emailDeliveryMode() !== "resend") return;
  const owner = "web-" + randomUUID();
  const deadline = Date.now() + 25_000;
  const reportFailure = () => console.error(JSON.stringify({
    event: "email_dispatch_unavailable", jobId: deliveryId.toHexString(),
  }));
  try {
    after(async () => {
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          const job = await claimNextAuthEmailJob(owner, deliveryId);
          if (!job) return;
          const delay = await processJob(job);
          if (!delay || attempt === 2 || Date.now() + delay >= deadline) return;
          await sleep(delay);
        }
      } catch {
        reportFailure();
      }
    });
  } catch {
    // The job is durable even if the runtime cannot schedule the callback.
    reportFailure();
  }
}
