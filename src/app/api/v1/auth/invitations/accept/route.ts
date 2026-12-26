import { NextResponse, type NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { isDemoMode } from "@/infrastructure/config";
import { getDatabase, getMongoClient } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { hasUniqueAccountEmailIndex } from "@/infrastructure/mongodb/account-index";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import {
  createOpaqueToken,
  derivePassword,
  hashToken,
  verifyPassword,
} from "@/modules/auth/credentials";
import { normalizeEmail } from "@/modules/auth/server";
import type {
  AuthTokenRecord,
  MembershipRecord,
  UserRecord,
} from "@/modules/auth/types";
import type { WeddingRecord } from "@/modules/weddings/types";
import {
  recordTokenAction,
  tokenActionIsRateLimited,
} from "@/modules/auth/rate-limit";

const INVALID_INVITATION = {
  code: "INVALID_INVITATION",
  message: "This Manager invitation is invalid, expired, or already used.",
};

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

function getClientIp(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for");
  const address = forwarded?.split(",").at(-1)?.trim();
  return request.headers.get("x-real-ip") ?? address ?? "unknown";
}

export async function POST(request: NextRequest) {
  if (!requestHasSameOrigin(request)) {
    return errorResponse(403, "ORIGIN_REJECTED", "Request not authorized.");
  }
  if (isDemoMode()) {
    return errorResponse(
      503,
      "DEMO_MODE",
      "Manager invitations are unavailable in demo mode.",
    );
  }
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    return errorResponse(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Send a JSON invitation setup request.",
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 8192)
    return errorResponse(
      413,
      "PAYLOAD_TOO_LARGE",
      "The request could not be completed.",
    );
  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 8192)
      return errorResponse(
        413,
        "PAYLOAD_TOO_LARGE",
        "The request could not be completed.",
      );
    body = JSON.parse(raw);
  } catch {
    return errorResponse(
      400,
      "INVALID_REQUEST",
      "Complete the setup form and try again.",
    );
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return errorResponse(
      400,
      "INVALID_REQUEST",
      "Complete the setup form and try again.",
    );
  }
  const { token, displayName, password } = body as Record<string, unknown>;
  if (
    typeof token !== "string" ||
    !/^[A-Za-z0-9_-]{40,128}$/.test(token) ||
    typeof displayName !== "string" ||
    !displayName.trim() ||
    displayName.trim().length > 100 ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 1024
  ) {
    return errorResponse(
      400,
      "INVALID_REQUEST",
      "Enter your name and a password of at least 12 characters.",
    );
  }
  const tokenHash = hashToken(token);
  const clientIp = getClientIp(request);
  if (tokenActionIsRateLimited(tokenHash, clientIp)) {
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: "Too many attempts. Request a new invitation from an Admin.",
        },
      },
      { status: 429, headers: { "Retry-After": "900" } },
    );
  }
  recordTokenAction(tokenHash, clientIp);

  try {
    const db = await getDatabase();
    const now = new Date();
    const tokenRecord = await db
      .collection<AuthTokenRecord>(collections.authTokens)
      .findOne({
        tokenHash,
        purpose: { $in: ["manager_invite", "admin_invite"] },
        usedAt: null,
        expiresAt: { $gt: now },
      });
    if (!tokenRecord?.membershipId)
      return NextResponse.json({ error: INVALID_INVITATION }, { status: 400 });

    const membership = await db
      .collection<MembershipRecord>(collections.memberships)
      .findOne({
        _id: tokenRecord.membershipId,
        emailNormalized: tokenRecord.emailNormalized,
        role: tokenRecord.purpose === "admin_invite" ? "admin" : "manager",
        status: "invited",
        $or: [{ userId: null }, { userId: { $exists: false } }],
      });
    if (!membership)
      return NextResponse.json({ error: INVALID_INVITATION }, { status: 400 });
    const wedding = await db
      .collection<WeddingRecord>(collections.weddings)
      .findOne({
        _id: membership.weddingId,
        lifecycle: "active",
      });
    if (!wedding)
      return NextResponse.json({ error: INVALID_INVITATION }, { status: 400 });

    const users = db.collection<UserRecord>(collections.users);
    if (!(await hasUniqueAccountEmailIndex(db)))
      return errorResponse(503, "ACCOUNT_INDEX_UNAVAILABLE",
        "Account setup is temporarily unavailable. Ask the workspace administrator to check the database email index.");
    const existingUser = await users.findOne({
      emailNormalized: tokenRecord.emailNormalized,
    });
    let userId: string;
    let newUser: UserRecord | null = null;
    if (existingUser) {
      const matches =
        existingUser.status === "active" &&
        (await verifyPassword(password, existingUser.passwordCredential));
      if (!matches)
        return NextResponse.json(
          { error: INVALID_INVITATION },
          { status: 400 },
        );
      userId = existingUser._id;
    } else {
      userId = `usr_${createOpaqueToken(18)}`;
      newUser = {
        _id: userId,
        displayName: displayName.trim(),
        email: tokenRecord.emailNormalized,
        emailNormalized: normalizeEmail(tokenRecord.emailNormalized),
        status: "active",
        passwordCredential: await derivePassword(password),
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      };
    }

    const client = await getMongoClient();
    const session = client.startSession();
    try {
      await session.withTransaction(async () => {
        const consumed = await db
          .collection<AuthTokenRecord>(collections.authTokens)
          .updateOne(
            {
              _id: tokenRecord._id,
              tokenHash,
              purpose: tokenRecord.purpose,
              usedAt: null,
              expiresAt: { $gt: new Date() },
            },
            { $set: { usedAt: new Date(), userId } },
            { session },
          );
        if (consumed.modifiedCount !== 1) throw new Error("INVALID_INVITATION");
        if (newUser) await users.insertOne(newUser, { session });
        const activated = await db
          .collection<MembershipRecord>(collections.memberships)
          .updateOne(
            {
              _id: membership._id,
              weddingId: membership.weddingId,
              emailNormalized: tokenRecord.emailNormalized,
              role: membership.role,
              status: "invited",
              $or: [{ userId: null }, { userId: { $exists: false } }],
            },
            {
              $set: {
                userId,
                status: "active",
                activatedAt: new Date(),
                updatedAt: new Date(),
              },
            },
            { session },
          );
        if (activated.modifiedCount !== 1)
          throw new Error("INVALID_INVITATION");
        await db.collection(collections.auditEvents).insertOne(
          {
            _id: new ObjectId(),
            weddingId: membership.weddingId,
            actorId: userId,
            action: "team.invitation_accepted",
            entityType: "membership",
            entityId: membership._id,
            summary: { role: membership.role },
            createdAt: new Date(),
          },
          { session },
        );
      });
    } catch (error) {
      if (error instanceof Error && error.message === "INVALID_INVITATION") {
        return NextResponse.json(
          { error: INVALID_INVITATION },
          { status: 400 },
        );
      }
      if ((error as { code?: number } | null)?.code === 11000) {
        return errorResponse(
          409,
          "ACCOUNT_CONFLICT",
          "This account could not be activated. Ask an Admin to review the invitation.",
        );
      }
      throw error;
    } finally {
      await session.endSession();
    }

    return NextResponse.json({ data: { activated: true } });
  } catch {
    return errorResponse(
      503,
      "INVITATION_ACCEPTANCE_UNAVAILABLE",
      "The invitation could not be accepted right now. Please try again.",
    );
  }
}

export const runtime = "nodejs";
