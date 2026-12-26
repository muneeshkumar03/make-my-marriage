import { NextResponse, type NextRequest } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { isValidEmail, normalizeEmail } from "@/modules/auth/server";
import { invitationEncryptionConfigured } from "@/modules/auth/invitation-seal";
import { passwordResetRequestIsLimited, recordPasswordResetRequest } from "@/modules/auth/rate-limit";
import { queuePasswordReset } from "@/modules/auth/password-reset";
import { emailDeliveryMode } from "@/modules/email/provider";

function failure(status: number, message: string) {
  return NextResponse.json({ error: { message } }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!requestHasSameOrigin(request)) return failure(403, "Request not authorized.");
  if (isDemoMode() || emailDeliveryMode() === "unavailable" || !invitationEncryptionConfigured())
    return failure(503, "Password reset is temporarily unavailable.");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return failure(415, "Send a JSON request.");
  let email: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 2048) return failure(413, "Request is too large.");
    email = JSON.parse(raw)?.email;
  } catch { return failure(400, "Enter a valid email address."); }
  if (typeof email !== "string" || !isValidEmail(email.trim()))
    return failure(400, "Enter a valid email address.");
  const normalized = normalizeEmail(email);
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "unknown";
  if (passwordResetRequestIsLimited(normalized, ip))
    return failure(429, "Too many requests. Try again later.");
  recordPasswordResetRequest(normalized, ip);
  try {
    await queuePasswordReset(normalized);
    return NextResponse.json({ data: { requested: true } }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch {
    return failure(503, "Password reset is temporarily unavailable.");
  }
}

export const runtime = "nodejs";
