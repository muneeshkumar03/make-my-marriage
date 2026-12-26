import Link from "next/link";
import { redirect } from "next/navigation";
import { getWorkspaceContext } from "@/modules/auth/server";
import { invitationEncryptionConfigured } from "@/modules/auth/invitation-seal";
import { emailDeliveryMode } from "@/modules/email/provider";
import { ManagerMembersPanel } from "@/components/manager-members-panel";

export default async function TeamOnboardingPage() {
  const context = await getWorkspaceContext().catch(() => null);
  if (!context) redirect("/sign-in");
  if (context.membership.role !== "admin") redirect("/workspace");
  return (
    <main className="auth-shell">
      <section className="auth-card onboarding-card">
        <div className="section-overline">WEDDING WORKSPACE</div>
        <h1>Invite Your Team</h1>
        <p className="auth-intro">Invite another Admin or a Manager to {context.wedding.name}.</p>
        <ManagerMembersPanel weddingId={context.wedding.id} role="admin" demoMode={false}
          deliveryConfigured={invitationEncryptionConfigured() && emailDeliveryMode() !== "unavailable"}
          localInbox={emailDeliveryMode() === "local"} />
        <Link href="/workspace" className="auth-guest-link">Continue to workspace</Link>
      </section>
    </main>
  );
}
