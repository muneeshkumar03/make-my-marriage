import { redirect } from "next/navigation";
import { isDemoMode } from "@/infrastructure/config";
import { getWorkspaceContext } from "@/modules/auth/server";

export default async function Home() {
  const context = isDemoMode()
    ? null
    : await getWorkspaceContext().catch(() => null);
  redirect(context ? "/workspace" : "/welcome");
}
