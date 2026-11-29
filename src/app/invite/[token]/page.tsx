import type { Metadata } from "next";
import Link from "next/link";
import { AcceptManagerInvitationForm } from "@/components/accept-manager-invitation-form";

export const metadata: Metadata = {
  title: "Accept your Manager invitation | Gather",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ManagerInvitationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="invitation-title">
        <Link href="/" className="auth-brand">
          <span className="brand-mark">g</span>
          <span className="brand-name">gather</span>
        </Link>
        <div className="section-overline">MANAGER INVITATION</div>
        <h1 id="invitation-title">Join the wedding workspace</h1>
        <p className="auth-intro">
          Set up your account to help the couple plan and coordinate.
        </p>
        <AcceptManagerInvitationForm token={token} />
      </section>
    </main>
  );
}
