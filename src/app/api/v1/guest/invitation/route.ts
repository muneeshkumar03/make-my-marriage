import { ObjectId } from "mongodb";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { isDemoMode } from "@/infrastructure/config";
import { hashToken } from "@/modules/auth/credentials";
import {
  recordTokenAction,
  tokenActionIsRateLimited,
} from "@/modules/auth/rate-limit";
import { resolveInvitation } from "@/modules/invitations/household";

export async function POST(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const unavailable = (status = 404) => new Response(null, { status, headers });
  if (
    isDemoMode() ||
    !requestHasSameOrigin(request) ||
    Number(request.headers.get("content-length")) > 128
  )
    return unavailable();
  const token = await request.text();
  if (!/^[a-f0-9]{24}\.[A-Za-z0-9_-]{43}$/.test(token)) return unavailable();
  const ip =
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ??
    "unknown";
  const key = hashToken("guest:" + token);
  if (tokenActionIsRateLimited(key, ip)) return unavailable(429);
  recordTokenAction(key, ip);
  const [id, secret] = token.split(".");
  try {
    const invitation = await resolveInvitation(new ObjectId(id), secret);
    return invitation
      ? Response.json(invitation.details, { headers })
      : unavailable();
  } catch {
    return unavailable(503);
  }
}
