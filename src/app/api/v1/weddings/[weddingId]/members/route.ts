import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { collections } from "@/infrastructure/mongodb/collections";
import { resolveAdminWorkspace } from "@/modules/auth/admin-workspace";
import type { MembershipRecord, UserRecord } from "@/modules/auth/types";
import type { EmailDeliveryRecord } from "@/modules/email/types";

function authError(reason: "unavailable" | "unauthenticated" | "forbidden") {
  const status =
    reason === "unavailable" ? 503 : reason === "unauthenticated" ? 401 : 403;
  return NextResponse.json(
    {
      error: { code: reason.toUpperCase(), message: "Request not authorized." },
    },
    { status },
  );
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ weddingId: string }> },
) {
  if (isDemoMode()) {
    return NextResponse.json(
      {
        error: {
          code: "DEMO_MODE",
          message: "Member management is unavailable in demo mode.",
        },
      },
      { status: 503 },
    );
  }
  const { weddingId } = await params;
  if (!ObjectId.isValid(weddingId)) {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_REQUEST",
          message: "Invalid wedding identifier.",
        },
      },
      { status: 400 },
    );
  }
  const access = await resolveAdminWorkspace(weddingId);
  if (!access.ok) return authError(access.reason);

  try {
    const db = await getDatabase();
    const weddingObjectId = new ObjectId(weddingId);
    const memberships = await db
      .collection<MembershipRecord>(collections.memberships)
      .find({ weddingId: weddingObjectId })
      .sort({ createdAt: 1 })
      .toArray();
    const userIds = memberships.flatMap((membership) =>
      membership.userId ? [membership.userId] : [],
    );
    const users = userIds.length
      ? await db
          .collection<UserRecord>(collections.users)
          .find({ _id: { $in: userIds } })
          .toArray()
      : [];
    const usersById = new Map(users.map((user) => [user._id, user]));
    const inviteEmails = memberships
      .filter((membership) => membership.status === "invited" || membership.role === "manager")
      .map((membership) => membership.emailNormalized);
    const deliveries = inviteEmails.length
      ? await db
          .collection<EmailDeliveryRecord>(collections.emailDeliveries)
          .find({
            weddingId: weddingObjectId,
            recipientEmail: { $in: inviteEmails },
            template: "manager_invitation",
          })
          .sort({ createdAt: -1 })
          .toArray()
      : [];
    const deliveryByEmail = new Map<string, EmailDeliveryRecord>();
    for (const delivery of deliveries) {
      if (!deliveryByEmail.has(delivery.recipientEmail)) {
        deliveryByEmail.set(delivery.recipientEmail, delivery);
      }
    }

    return NextResponse.json({
      data: {
        members: memberships.map((membership) => ({
          id: membership._id.toHexString(),
          displayName: membership.userId
            ? (usersById.get(membership.userId)?.displayName ?? null)
            : null,
          email: membership.emailNormalized,
          role: membership.role,
          status: membership.status,
          createdAt: membership.createdAt.toISOString(),
          emailProvider: membership.role === "manager" || membership.status === "invited"
            ? (deliveryByEmail.get(membership.emailNormalized)?.deliveryProvider ?? null)
            : null,
          emailStatus:
            membership.role === "manager" || membership.status === "invited"
              ? (deliveryByEmail.get(membership.emailNormalized)?.status ??
                null)
              : null,
        })),
      },
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "MEMBERS_UNAVAILABLE",
          message: "Members could not be loaded.",
        },
      },
      { status: 503 },
    );
  }
}

export const runtime = "nodejs";
