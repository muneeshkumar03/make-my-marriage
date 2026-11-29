import { PageShell } from "@/components/page-shell";
import { CoupleName } from "@/components/couple-name";
export default function SettingsPage() {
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
            <strong><CoupleName /></strong>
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
            <span className="badge">2 Admins · 3 Managers</span>
          </div>
          <p style={{ color: "var(--muted)" }}>
            The couple are Admins. Family members can be invited as Managers.
          </p>
          <button className="button secondary">
            Manage members (coming soon)
          </button>
        </article>
      </div>
    </PageShell>
  );
}
