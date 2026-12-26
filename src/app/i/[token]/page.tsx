import { CoupleName } from "@/components/couple-name";

export default async function InvitationPage() {
  return (
    <main className="guest-shell">
      <nav className="guest-nav">
        <span className="brand">
          <span className="brand-mark">g</span>
          <span className="brand-name">TheGather</span>
        </span>
        <span className="badge">Private invitation</span>
      </nav>
      <section className="guest-main" style={{ maxWidth: 620 }}>
        <div className="guest-kicker">You’re invited</div>
        <h1 className="guest-title" style={{ fontSize: 50 }}>
          <CoupleName />
        </h1>
        <p className="guest-sub">
          We’d be so happy to have you with us as we begin our next chapter.
        </p>
        <article className="guest-card">
          <div className="eyebrow">Your household · Demo link</div>
          <h2>Celebration details</h2>
          <div className="check-row">
            <span>Mehendi & welcome lunch · Nov 28</span>
            <span className="badge">Invited</span>
          </div>
          <div className="check-row">
            <span>Wedding ceremony · Dec 12</span>
            <span className="badge">Invited</span>
          </div>
          <div className="check-row">
            <span>Reception dinner · Dec 13</span>
            <span className="badge">Invited</span>
          </div>
        </article>
        <article className="guest-card">
          <h2>Will you join us?</h2>
          <p>RSVP once for your household for each celebration.</p>
          <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
            <button className="button">
              Joyfully accept <small>(coming soon)</small>
            </button>
            <button className="button secondary">Unable to attend</button>
          </div>
        </article>
        <p className="guest-footer">
          RSVP actions are placeholders. This sample page does not validate
          invitations.
        </p>
      </section>
    </main>
  );
}
