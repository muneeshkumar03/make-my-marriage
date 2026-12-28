import { TaskPanel } from "@/components/task-panel";
import { getWorkspaceContext } from "@/modules/auth/server";
import { isDemoMode } from "@/infrastructure/config";
export const dynamic = "force-dynamic";
export default async function Tasks() {
  const demo = isDemoMode();
  const context = demo ? null : await getWorkspaceContext();
  return (
    <div className="content">
      <TaskPanel
        weddingId={context?.wedding.id ?? ""}
        zone={context?.wedding.timeZone ?? "Asia/Kolkata"}
        demo={demo}
      />
    </div>
  );
}
