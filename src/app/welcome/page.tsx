import Link from "next/link";

export default function WelcomePage() {
  return (
    <main className="onboarding-shell">
      <section className="onboarding-welcome">
        <Link href="/" className="auth-brand"><span className="brand-mark">g</span><span className="brand-name">TheGather</span></Link>
        <div className="onboarding-copy">
          <div className="section-overline">TheGather WEDDING PLANNING</div>
          <h1>A calm, shared home for every wedding celebration.</h1>
          <p>Bring your events, family, invitations and planning together in one thoughtful workspace.</p>
          <div className="onboarding-actions">
            <Link className="button" href="/register">Create account</Link>
            <Link className="button secondary" href="/sign-in">Sign in</Link>
          </div>
        </div>
      </section>
      <aside className="onboarding-art" aria-hidden="true"><span>✦</span><p>Celebrations, together.</p></aside>
    </main>
  );
}
