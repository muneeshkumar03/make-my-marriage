import { NextResponse } from "next/server";
import { isDemoMode } from "@/infrastructure/config";
import { getWorkspaceContext } from "@/modules/auth/server";

export async function GET() {
  if (isDemoMode()) {
    return NextResponse.json(
      {
        error: {
          code: "UNAUTHENTICATED",
          message: "Sign in to view your account.",
        },
      },
      { status: 401 },
    );
  }
  try {
    const context = await getWorkspaceContext();
    if (!context) {
      return NextResponse.json(
        {
          error: {
            code: "UNAUTHENTICATED",
            message: "Sign in to view your account.",
          },
        },
        { status: 401 },
      );
    }
    return NextResponse.json({
      data: {
        user: context.user,
        memberships: [context.membership],
      },
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "AUTH_UNAVAILABLE",
          message: "Account access is temporarily unavailable.",
        },
      },
      { status: 503 },
    );
  }
}

export const runtime = "nodejs";
