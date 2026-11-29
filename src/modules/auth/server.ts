import "server-only";

import { cookies } from "next/headers";
import { ObjectId } from "mongodb";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { hashToken, createOpaqueToken } from "@/modules/auth/credentials";
import {
  requireMembership,
  type WorkspaceSession,
} from "@/modules/auth/access";
import type { UserRecord, MembershipRecord } from "@/modules/auth/types";
import type { SessionRecord } from "@/modules/auth/session";
import type { WeddingRecord } from "@/modules/weddings/types";

export const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7;

export function sessionCookieName() {
  if (process.env.NODE_ENV === "production") return "__Host-wedding_session";
  const configured = process.env.SESSION_COOKIE_NAME;
  return configured && /^[A-Za-z0-9_-]+$/.test(configured)
    ? configured
    : "wedding_session";
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  };
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function issueSession(userId: string, userAgent: string | null) {
  const now = new Date();
  const token = createOpaqueToken(32);
  const record: SessionRecord = {
    _id: new ObjectId(),
    userId,
    tokenHash: hashToken(token),
    createdAt: now,
    expiresAt: new Date(now.getTime() + SESSION_DURATION_SECONDS * 1000),
    lastSeenAt: now,
    revokedAt: null,
    userAgent: userAgent ? userAgent.slice(0, 200) : null,
    ipAddressHash: null,
  };
  const db = await getDatabase();
  await db.collection<SessionRecord>(collections.sessions).insertOne(record);
  return { token, record };
}

export async function revokeSessionToken(token: string) {
  const db = await getDatabase();
  await db
    .collection<SessionRecord>(collections.sessions)
    .updateOne(
      { tokenHash: hashToken(token), revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
}

export async function getWorkspaceContext(token?: string | null) {
  const cookieToken =
    token ?? (await cookies()).get(sessionCookieName())?.value ?? null;
  if (!cookieToken || cookieToken.length > 128) return null;

  const db = await getDatabase();
  const now = new Date();
  const session = await db
    .collection<SessionRecord>(collections.sessions)
    .findOne({
      tokenHash: hashToken(cookieToken),
      revokedAt: null,
      expiresAt: { $gt: now },
    });
  if (!session) return null;

  const user = await db.collection<UserRecord>(collections.users).findOne({
    _id: session.userId,
    status: "active",
  });
  if (!user) return null;

  const memberships = await db
    .collection<MembershipRecord>(collections.memberships)
    .find({ userId: user._id, status: "active" })
    .sort({ createdAt: 1 })
    .toArray();
  let activeMembership: MembershipRecord | null = null;
  let activeWedding: WeddingRecord | null = null;
  for (const membership of memberships) {
    const wedding = await db
      .collection<WeddingRecord>(collections.weddings)
      .findOne({ _id: membership.weddingId, lifecycle: "active" });
    if (wedding) {
      activeMembership = membership;
      activeWedding = wedding;
      break;
    }
  }
  if (!activeMembership || !activeMembership.userId || !activeWedding)
    return null;

  const workspaceSession: WorkspaceSession = {
    userId: user._id,
    sessionId: session._id.toHexString(),
    expiresAt: session.expiresAt,
  };
  const membership = {
    weddingId: activeMembership.weddingId.toHexString(),
    userId: user._id,
    role: activeMembership.role,
    status: activeMembership.status,
  } as const;
  try {
    requireMembership(
      workspaceSession,
      membership,
      activeWedding._id.toHexString(),
    );
  } catch {
    return null;
  }

  const touchBefore = new Date(now.getTime() - 5 * 60 * 1000);
  if (session.lastSeenAt < touchBefore) {
    await db.collection<SessionRecord>(collections.sessions).updateOne(
      {
        _id: session._id,
        revokedAt: null,
        lastSeenAt: { $lt: touchBefore },
      },
      { $set: { lastSeenAt: now } },
    );
  }

  return {
    user: {
      id: user._id,
      displayName: user.displayName,
      email: user.email,
    },
    session: workspaceSession,
    membership: {
      weddingId: membership.weddingId,
      role: membership.role,
      status: membership.status,
    },
    wedding: {
      id: activeWedding._id.toHexString(),
      name: activeWedding.name,
      slug: activeWedding.slug,
      timeZone: activeWedding.timeZone,
    },
  };
}
