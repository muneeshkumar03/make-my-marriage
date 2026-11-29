import { createHash } from "node:crypto";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_COMBINED_ATTEMPTS = 5;
const MAX_IP_ATTEMPTS = 30;
const MAX_ENTRIES = 20_000;

// Process-local abuse control; use a shared limiter before horizontally scaling.
type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function keyFor(scope: string, value: string) {
  return `${scope}:${digest(value)}`;
}

function sweep(now: number) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  while (buckets.size > MAX_ENTRIES) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
}

function isLimited(key: string, limit: number, now: number) {
  const bucket = buckets.get(key);
  return Boolean(bucket && bucket.resetAt > now && bucket.count >= limit);
}

function record(key: string, now: number) {
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

export function loginIsRateLimited(email: string, ipAddress: string) {
  const now = Date.now();
  sweep(now);
  return (
    isLimited(
      keyFor("login", `${ipAddress}\u0000${email}`),
      MAX_COMBINED_ATTEMPTS,
      now,
    ) || isLimited(keyFor("ip", ipAddress), MAX_IP_ATTEMPTS, now)
  );
}

export function recordLoginAttempt(email: string, ipAddress: string) {
  const now = Date.now();
  record(keyFor("login", `${ipAddress}\u0000${email}`), now);
  record(keyFor("ip", ipAddress), now);
  sweep(now);
}

export function clearLoginAttempts(email: string, ipAddress: string) {
  buckets.delete(keyFor("login", `${ipAddress}\u0000${email}`));
}
