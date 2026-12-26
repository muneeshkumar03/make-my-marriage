import { NextResponse, type NextRequest } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { requestHasSameOrigin } from "@/modules/auth/csrf";
import {
  revokeSessionToken,
  sessionCookieName,
  sessionCookieOptions,
} from "@/modules/auth/server";

function clearCookie(response: NextResponse) {
  response.cookies.set(sessionCookieName(), "", {
    ...sessionCookieOptions(),
    maxAge: 0,
    expires: new Date(0),
  });
  return response;
}

export async function POST(request: NextRequest) {
  if (!requestHasSameOrigin(request)) {
    return NextResponse.json(
      {
        error: {
          code: "ORIGIN_REJECTED",
          message: "The request could not be completed.",
        },
      },
      { status: 403 },
    );
  }

  if (isDemoMode()) return clearCookie(new NextResponse(null, { status: 204 }));

  try {
    const token = request.cookies.get(sessionCookieName())?.value;
    if (token && token.length <= 128) await revokeSessionToken(token);
    return clearCookie(new NextResponse(null, { status: 204 }));
  } catch {
    return clearCookie(
      NextResponse.json(
        {
          error: {
            code: "AUTH_UNAVAILABLE",
            message: "This browser was signed out, but the server session could not be revoked.",
          },
          browserSignedOut: true,
        },
        { status: 503 },
      ),
    );
  }
}

export const runtime = "nodejs";
