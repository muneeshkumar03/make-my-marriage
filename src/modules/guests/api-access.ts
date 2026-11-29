import "server-only";

import { ObjectId } from "mongodb";
import { isDemoMode } from "@/infrastructure/config";
import { getWorkspaceContext } from "@/modules/auth/server";

export type HouseholdWorkspace = NonNullable<
  Awaited<ReturnType<typeof getWorkspaceContext>>
> & { weddingObjectId: ObjectId };

export type HouseholdAccessResult =
  | { ok: true; workspace: HouseholdWorkspace }
  | {
      ok: false;
      reason: "demo" | "invalid" | "unavailable" | "unauthenticated" | "forbidden";
    };

export async function resolveHouseholdWorkspace(
  weddingId: string,
): Promise<HouseholdAccessResult> {
  if (isDemoMode()) return { ok: false, reason: "demo" };
  if (!ObjectId.isValid(weddingId)) return { ok: false, reason: "invalid" };
  let context: Awaited<ReturnType<typeof getWorkspaceContext>>;
  try {
    context = await getWorkspaceContext();
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (!context) return { ok: false, reason: "unauthenticated" };
  if (
    context.wedding.id !== weddingId ||
    context.membership.weddingId !== weddingId
  ) {
    return { ok: false, reason: "forbidden" };
  }
  return {
    ok: true,
    workspace: { ...context, weddingObjectId: new ObjectId(weddingId) },
  };
}
