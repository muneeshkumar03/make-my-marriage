import { NextResponse, type NextRequest } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import { hashToken } from "@/modules/auth/credentials";
import { resetPassword } from "@/modules/auth/password-reset";
import { recordTokenAction, tokenActionIsRateLimited } from "@/modules/auth/rate-limit";

function failure(status: number, message: string) {
  return NextResponse.json({ error: { message } }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!requestHasSameOrigin(request)) return failure(403, "Request not authorized.");
  if (isDemoMode()) return failure(503, "Password reset is unavailable in demo mode.");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return failure(415, "Send a JSON request.");
  let input: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 8192) return failure(413, "Request is too large.");
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    input = parsed as Record<string, unknown>;
  } catch { return failure(400, "Enter a new password."); }
  const { token, password } = input;
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token))
    return failure(400, "This reset link is invalid or expired. Request a new link.");
  if (typeof password !== "string" || password.length < 12 || password.length > 1024)
    return failure(400, "Use a password between 12 and 1,024 characters.");
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "unknown";
  const key = hashToken("reset:" + token);
  if (tokenActionIsRateLimited(key, ip)) return failure(429, "Too many attempts. Try again later.");
  recordTokenAction(key, ip);
  try {
    if (!(await resetPassword(token, password)))
      return failure(400, "This reset link is invalid or expired. Request a new link.");
    return NextResponse.json({ data: { reset: true } }, { headers: { "Cache-Control": "no-store" } });
  } catch { return failure(503, "Password reset is temporarily unavailable."); }
}

export const runtime = "nodejs";
