import { NextResponse, type NextRequest } from "next/server";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { isDemoMode } from "@/infrastructure/config";
import { verifyPassword } from "@/modules/auth/credentials";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import type { UserRecord, MembershipRecord } from "@/modules/auth/types";
import type { WeddingRecord } from "@/modules/weddings/types";
import {
  isValidEmail,
  issueSession,
  normalizeEmail,
  revokeSessionToken,
  sessionCookieName,
  sessionCookieOptions,
} from "@/modules/auth/server";
import {
  clearLoginAttempts,
  loginIsRateLimited,
  recordLoginAttempt,
} from "@/modules/auth/rate-limit";

const DUMMY_CREDENTIAL = {
  salt: "AAAAAAAAAAAAAAAAAAAAAA==",
  hash: Buffer.alloc(64).toString("base64"),
};

function getClientIp(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for");
  const address = forwarded?.split(",").at(-1)?.trim();
  return request.headers.get("x-real-ip") ?? address ?? "unknown";
}

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function POST(request: NextRequest) {
  if (!requestHasSameOrigin(request)) {
    return errorResponse(
      403,
      "ORIGIN_REJECTED",
      "The request could not be completed.",
    );
  }
  if (isDemoMode()) {
    return errorResponse(
      503,
      "AUTH_UNAVAILABLE",
      "Sign-in is unavailable in demo mode.",
    );
  }
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    return errorResponse(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Send a JSON sign-in request.",
    );
  }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 8192) {
    return errorResponse(
      413,
      "PAYLOAD_TOO_LARGE",
      "The request could not be completed.",
    );
  }

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 8192) {
      return errorResponse(
        413,
        "PAYLOAD_TOO_LARGE",
        "The request could not be completed.",
      );
    }
    body = JSON.parse(raw);
  } catch {
    return errorResponse(
      400,
      "INVALID_REQUEST",
      "Enter your email and password.",
    );
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return errorResponse(
      400,
      "INVALID_REQUEST",
      "Enter your email and password.",
    );
  }

  const { email, password } = body as Record<string, unknown>;
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !isValidEmail(email.trim()) ||
    password.length === 0 ||
    password.length > 1024
  ) {
    return errorResponse(
      400,
      "INVALID_REQUEST",
      "Enter a valid email and password.",
    );
  }

  const emailNormalized = normalizeEmail(email);
  const clientIp = getClientIp(request);
  if (loginIsRateLimited(emailNormalized, clientIp)) {
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: "Too many attempts. Try again later.",
        },
      },
      { status: 429, headers: { "Retry-After": "900" } },
    );
  }
  recordLoginAttempt(emailNormalized, clientIp);

  try {
    const db = await getDatabase();
    const user = await db.collection<UserRecord>(collections.users).findOne({
      emailNormalized,
    });
    const passwordMatches = await verifyPassword(
      password,
      user?.passwordCredential ?? DUMMY_CREDENTIAL,
    );
    if (!user || user.status !== "active" || !passwordMatches) {
      return errorResponse(
        401,
        "INVALID_CREDENTIALS",
        "Email or password is incorrect.",
      );
    }

    const memberships = db.collection<MembershipRecord>(
      collections.memberships,
    );
    const activeMemberships = await memberships
      .find({ userId: user._id, status: "active" })
      .sort({ createdAt: 1 })
      .toArray();
    let hasActiveWorkspace = false;
    const weddings = db.collection<WeddingRecord>(collections.weddings);
    for (const membership of activeMemberships) {
      if (
        await weddings.findOne({
          _id: membership.weddingId,
          lifecycle: "active",
        })
      ) {
        hasActiveWorkspace = true;
        break;
      }
    }
    if (!hasActiveWorkspace) {
      return errorResponse(
        401,
        "INVALID_CREDENTIALS",
        "Email or password is incorrect.",
      );
    }

    const previousToken = request.cookies.get(sessionCookieName())?.value;
    if (previousToken && previousToken.length <= 128) {
      await revokeSessionToken(previousToken);
    }
    const { token } = await issueSession(
      user._id,
      request.headers.get("user-agent"),
    );
    await db
      .collection<UserRecord>(collections.users)
      .updateOne(
        { _id: user._id, status: "active" },
        { $set: { lastLoginAt: new Date(), updatedAt: new Date() } },
      );

    clearLoginAttempts(emailNormalized, clientIp);
    const response = NextResponse.json({
      data: { user: { id: user._id, displayName: user.displayName } },
    });
    response.cookies.set(sessionCookieName(), token, sessionCookieOptions());
    return response;
  } catch {
    return errorResponse(
      503,
      "AUTH_UNAVAILABLE",
      "Sign-in is temporarily unavailable.",
    );
  }
}

export const runtime = "nodejs";
