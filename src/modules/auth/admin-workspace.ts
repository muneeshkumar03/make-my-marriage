import "server-only";

import { getWorkspaceContext } from "@/modules/auth/server";

export type AdminWorkspaceResolution =
  | {
      ok: true;
      context: NonNullable<Awaited<ReturnType<typeof getWorkspaceContext>>>;
    }
  | { ok: false; reason: "unavailable" | "unauthenticated" | "forbidden" };

export async function resolveAdminWorkspace(
  weddingId: string,
): Promise<AdminWorkspaceResolution> {
  let context: Awaited<ReturnType<typeof getWorkspaceContext>>;
  try {
    context = await getWorkspaceContext();
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (!context) return { ok: false, reason: "unauthenticated" };
  if (
    context.wedding.id !== weddingId ||
    context.membership.weddingId !== weddingId ||
    context.membership.role !== "admin"
  ) {
    return { ok: false, reason: "forbidden" };
  }
  return { ok: true, context };
}
