import { createHash } from "node:crypto";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_COMBINED_ATTEMPTS = 5;
const MAX_IP_ATTEMPTS = 30;
const MAX_MANAGER_INVITES = 20;
const MAX_TOKEN_ACTION_ATTEMPTS = 10;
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

export function managerInviteIsRateLimited(userId: string, ipAddress: string) {
  const now = Date.now();
  sweep(now);
  return (
    isLimited(
      keyFor("manager-invite-user", `${ipAddress}\u0000${userId}`),
      MAX_MANAGER_INVITES,
      now,
    ) || isLimited(keyFor("manager-invite-ip", ipAddress), MAX_IP_ATTEMPTS, now)
  );
}

export function recordManagerInviteAttempt(userId: string, ipAddress: string) {
  const now = Date.now();
  record(keyFor("manager-invite-user", `${ipAddress}\u0000${userId}`), now);
  record(keyFor("manager-invite-ip", ipAddress), now);
  sweep(now);
}

export function tokenActionIsRateLimited(tokenHash: string, ipAddress: string) {
  const now = Date.now();
  sweep(now);
  return (
    isLimited(
      keyFor("token-action", `${ipAddress}\u0000${tokenHash}`),
      MAX_TOKEN_ACTION_ATTEMPTS,
      now,
    ) || isLimited(keyFor("ip", ipAddress), MAX_IP_ATTEMPTS, now)
  );
}

export function recordTokenAction(tokenHash: string, ipAddress: string) {
  const now = Date.now();
  record(keyFor("token-action", `${ipAddress}\u0000${tokenHash}`), now);
  record(keyFor("ip", ipAddress), now);
  sweep(now);
}

export function passwordResetRequestIsLimited(email: string, ipAddress: string) {
  const now = Date.now();
  sweep(now);
  return isLimited(keyFor("reset-email", email), 3, now) ||
    isLimited(keyFor("reset-ip", ipAddress), MAX_IP_ATTEMPTS, now);
}

export function recordPasswordResetRequest(email: string, ipAddress: string) {
  const now = Date.now();
  record(keyFor("reset-email", email), now);
  record(keyFor("reset-ip", ipAddress), now);
  sweep(now);
}

// A venue can have many guests behind one address. Charge every request
// before reading it, then separately limit authenticated upload intents.
export function albumRequestLimited(ip: string) {
  const now = Date.now();
  sweep(now);
  const key = keyFor("album-request", ip);
  if (isLimited(key, 6000, now)) return true;
  record(key, now);
  return false;
}

export function albumUploadLimited(ip: string, album: string, actor: string) {
  const now = Date.now();
  sweep(now);
  const network = keyFor("album-upload-ip", ip);
  const individual = keyFor("album-upload", album + ":" + actor);
  if (isLimited(network, 2000, now) || isLimited(individual, 100, now))
    return true;
  record(network, now);
  record(individual, now);
  return false;
}
