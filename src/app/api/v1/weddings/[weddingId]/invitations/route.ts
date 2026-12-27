import { ObjectId } from "mongodb";
import { resolveHouseholdWorkspace } from "@/modules/guests/api-access";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { isValidEmail } from "@/modules/auth/server";
import { invitationEncryptionConfigured } from "@/modules/auth/invitation-seal";
import {
  managerInviteIsRateLimited,
  recordManagerInviteAttempt,
} from "@/modules/auth/rate-limit";
import { emailDeliveryMode } from "@/modules/email/provider";
import { scheduleAuthEmail } from "@/modules/email/schedule";
import { queueHousehold } from "@/modules/invitations/household";

export const maxDuration = 60;
function fail(status: number, message: string) {
  return Response.json({ error: { message } }, { status });
}
function validId(id: unknown): id is string {
  return typeof id === "string" && /^[a-f0-9]{24}$/.test(id);
}
export async function POST(
  request: Request,
  { params }: { params: Promise<{ weddingId: string }> },
) {
  if (!requestHasSameOrigin(request)) return fail(403, "Unauthorized request.");
  const access = await resolveHouseholdWorkspace((await params).weddingId);
  if (
    !access.ok ||
    !["admin", "manager"].includes(access.workspace.membership.role)
  )
    return fail(403, "Workspace access required.");
  if (
    !invitationEncryptionConfigured() ||
    emailDeliveryMode() === "unavailable"
  )
    return fail(503, "Configure email delivery and the encryption key first.");
  if (
    request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    Number(request.headers.get("content-length")) > 4096
  )
    return fail(400, "Invalid selection.");
  const raw = await request.text();
  if (raw.length > 4096) return fail(413, "Selection too large.");
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return fail(400, "Invalid selection.");
  }
  const { householdId, eventIds, email } = data ?? {};
  if (
    !validId(householdId) ||
    typeof email !== "string" ||
    !isValidEmail(email) ||
    !Array.isArray(eventIds) ||
    !eventIds.length ||
    eventIds.length > 50 ||
    !eventIds.every(validId) ||
    new Set(eventIds).size !== eventIds.length
  )
    return fail(
      400,
      "Select up to 50 published events and a household with a valid email.",
    );
  const actor = access.workspace.user.id;
  const ip = request.headers.get("x-real-ip") ?? "unknown";
  if (managerInviteIsRateLimited(actor, ip))
    return fail(429, "Invitation limit reached. Try again later.");
  recordManagerInviteAttempt(actor, ip);
  try {
    const id = await queueHousehold(
      access.workspace.weddingObjectId,
      actor,
      new ObjectId(householdId),
      email,
      eventIds.map((id: string) => new ObjectId(id)),
    );
    scheduleAuthEmail(id);
    return Response.json(
      { status: "queued", local: emailDeliveryMode() === "local" },
      { status: 202 },
    );
  } catch (e) {
    if (e instanceof Error && e.message === "STALE")
      return fail(
        409,
        "Household or event unavailable. Refresh before sending.",
      );
    return fail(
      503,
      "Could not confirm invitation. Check delivery records before retrying.",
    );
  }
}
