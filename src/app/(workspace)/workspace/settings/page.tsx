import { PageShell } from "@/components/page-shell";
import { CoupleName } from "@/components/couple-name";
import { ManagerMembersPanel } from "@/components/manager-members-panel";
import { isDemoMode } from "@/infrastructure/config";
import { getWorkspaceContext } from "@/modules/auth/server";

export default async function SettingsPage() {
  const demoMode = isDemoMode();
  const context = demoMode
    ? null
    : await getWorkspaceContext().catch(() => null);
  return (
    <PageShell
      eyebrow="Your wedding workspace"
      title="Settings"
      description="The details that make this celebration yours."
    >
      <div className="grid page-grid">
        <article className="card">
          <div className="card-head">
            <h2>Wedding details</h2>
            <span className="badge gold">Preview</span>
          </div>
          <div className="check-row">
            <span>Couple</span>
            <strong>
              <CoupleName name={context?.wedding.name ?? "Uma & Muneesh"} />
            </strong>
          </div>
          <div className="check-row">
            <span>Wedding date</span>
            <strong>December 12, 2026</strong>
          </div>
          <div className="check-row">
            <span>Language</span>
            <strong>English</strong>
          </div>
          <div className="check-row">
            <span>Currency</span>
            <strong>INR · Indian Rupee</strong>
          </div>
        </article>
        <article className="card">
          <div className="card-head">
            <h2>People & access</h2>
            <span className="badge gold">Admin-managed</span>
          </div>
          <p style={{ color: "var(--muted)" }}>
            Invite family members as Managers, resend setup links, and manage
            their workspace access.
          </p>
          <ManagerMembersPanel
            demoMode={demoMode}
            role={context?.membership.role ?? null}
            weddingId={context?.wedding.id ?? ""}
          />
        </article>
      </div>
    </PageShell>
  );
}
