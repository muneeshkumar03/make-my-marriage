import { PageShell } from "@/components/page-shell";
import { CoupleName } from "@/components/couple-name";
import { ManagerMembersPanel } from "@/components/manager-members-panel";
import { isDemoMode } from "@/infrastructure/config";
import { invitationEncryptionConfigured } from "@/modules/auth/invitation-seal";
import { getWorkspaceContext } from "@/modules/auth/server";
import { emailDeliveryMode } from "@/modules/email/provider";

export default async function SettingsPage() {
  const demoMode = isDemoMode();
  const context = demoMode
    ? null
    : await getWorkspaceContext().catch(() => null);
  const invitationDeliveryConfigured =
    !demoMode &&
    invitationEncryptionConfigured() &&
    emailDeliveryMode() !== "unavailable";
  return (
    <PageShell
      eyebrow="Workspace access"
      title="Team & planning managers"
      description="Invite trusted family members to help plan the celebrations."
    >
      <div className="grid settings-invite-layout">
        <article className="card settings-wedding-card" id="wedding-details">
          <div className="card-head">
            <h2>Wedding details</h2>
            <span className="badge gold">Preview</span>
          </div>
          <div className="check-row">
            <span>Couple</span>
            <strong>
              <CoupleName name={context?.wedding.name ?? "Wedding workspace"} />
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
        <article className="card settings-team-card" id="team-access">
          <div className="card-head">
            <h2>People & access</h2>
            <span className="badge gold">Admin-managed</span>
          </div>
          <p className="settings-team-description">
            Invite family members as Managers, resend setup links, and manage
            their workspace access.
          </p>
          <ManagerMembersPanel
            demoMode={demoMode}
            deliveryConfigured={invitationDeliveryConfigured}
            localInbox={emailDeliveryMode() === "local"}
            role={context?.membership.role ?? null}
            weddingId={context?.wedding.id ?? ""}
          />
        </article>
      </div>
    </PageShell>
  );
}
