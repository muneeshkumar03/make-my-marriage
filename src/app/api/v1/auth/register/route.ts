import { NextResponse, type NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { isDemoMode } from "@/infrastructure/config";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { hasUniqueAccountEmailIndex } from "@/infrastructure/mongodb/account-index";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { createOpaqueToken, derivePassword, hashToken } from "@/modules/auth/credentials";
import { isValidEmail, normalizeEmail, issueSession, sessionCookieName, sessionCookieOptions } from "@/modules/auth/server";
import { recordTokenAction, tokenActionIsRateLimited } from "@/modules/auth/rate-limit";
import type { UserRecord, MembershipRecord } from "@/modules/auth/types";
import type { WeddingRecord } from "@/modules/weddings/types";

function failure(status: number, message: string) {
  return NextResponse.json({ error: { message } }, { status });
}

export async function POST(request: NextRequest) {
  if (!requestHasSameOrigin(request)) return failure(403, "Request not authorized.");
  if (isDemoMode()) return failure(503, "Registration requires a live workspace configuration.");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return failure(415, "Send a JSON registration request.");
  const raw = await request.text();
  if (raw.length > 8192) return failure(413, "Registration request is too large.");
  let input: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    input = parsed as Record<string, unknown>;
  } catch {
    return failure(400, "Complete the registration form.");
  }
  const { displayName, email, password, weddingName, weddingDate, location, timeZone, currency } = input;
  if (
    typeof displayName !== "string" || !displayName.trim() || displayName.trim().length > 100 ||
    typeof email !== "string" || !isValidEmail(email.trim()) ||
    typeof password !== "string" || password.length < 12 || password.length > 1024 ||
    typeof weddingName !== "string" || !weddingName.trim() || weddingName.trim().length > 120 ||
    typeof weddingDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(weddingDate) ||
    Number.isNaN(Date.parse(weddingDate)) || new Date(weddingDate).toISOString().slice(0, 10) !== weddingDate ||
    typeof location !== "string" || !location.trim() || location.trim().length > 160 ||
    typeof timeZone !== "string" || timeZone.length > 100 ||
    typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)
  ) return failure(400, "Enter valid account and wedding details. Passwords need at least 12 characters.");
  try { new Intl.DateTimeFormat("en", { timeZone }); }
  catch { return failure(400, "Enter a valid IANA time zone."); }
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "unknown";
  const rateKey = hashToken("registration:" + normalizeEmail(email));
  if (tokenActionIsRateLimited(rateKey, ip)) return failure(429, "Too many registration attempts. Try again later.");
  recordTokenAction(rateKey, ip);
  try {
    const db = await getDatabase();
    const client = await getMongoClient();
    const normalized = normalizeEmail(email);
    if (await db.collection<UserRecord>(collections.users).findOne(
      { emailNormalized: normalized }, { projection: { _id: 1 } },
    )) return failure(409, "An account with this email already exists. Sign in or reset your password.");
    if (!(await hasUniqueAccountEmailIndex(db)))
      return failure(503, "Registration is temporarily unavailable. The database email index needs to be configured.");
    const now = new Date();
    const userId = "usr_" + createOpaqueToken(18);
    const weddingId = new ObjectId();
    const credential = await derivePassword(password);
    const slug = weddingName.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60).replace(/-$/, "") || "wedding";
    const session = client.startSession();
    try {
      await session.withTransaction(async () => {
        await db.collection<UserRecord>(collections.users).insertOne({
          _id: userId, displayName: displayName.trim(), email: normalized, emailNormalized: normalized,
          status: "active", passwordCredential: credential, lastLoginAt: null, createdAt: now, updatedAt: now,
        }, { session });
        await db.collection<WeddingRecord>(collections.weddings).insertOne({
          _id: weddingId, name: weddingName.trim(), slug: slug + "-" + createOpaqueToken(6).toLowerCase().replace(/[^a-z0-9]/g, "x"),
          locale: "en", timeZone, currency, lifecycle: "active", retentionChoice: "indefinite",
          albumPublicUntil: null, archivedAt: null, createdAt: now, updatedAt: now,
          weddingDate, location: location.trim(),
        }, { session });
        await db.collection<MembershipRecord>(collections.memberships).insertOne({
          _id: new ObjectId(), weddingId, userId, emailNormalized: normalized, role: "admin",
          status: "active", invitedBy: null, activatedAt: now, createdAt: now, updatedAt: now,
        }, { session });
      });
    } finally { await session.endSession(); }
    const { token } = await issueSession(userId, request.headers.get("user-agent"));
    const response = NextResponse.json({ data: { registered: true } }, { status: 201 });
    response.cookies.set(sessionCookieName(), token, sessionCookieOptions());
    return response;
  } catch (error) {
    const duplicate = error as { code?: number; keyPattern?: Record<string, unknown> };
    if (duplicate?.code === 11000) {
      if (duplicate.keyPattern?.emailNormalized)
        return failure(409, "An account with this email already exists. Sign in or reset your password.");
      return failure(409, "The workspace could not be created with these details. Please try again.");
    }
    return failure(503, "Registration is temporarily unavailable. If your account was created, sign in to continue.");
  }
}

export const runtime = "nodejs";
