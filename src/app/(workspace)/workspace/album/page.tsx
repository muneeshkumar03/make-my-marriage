import { PageShell } from "@/components/page-shell";
import { CoupleName } from "@/components/couple-name";
import { isDemoMode } from "@/infrastructure/config";
import { getWorkspaceContext } from "@/modules/auth/server";

export default async function AlbumPage() {
  const context = isDemoMode() ? null : await getWorkspaceContext();
  const wedding = context?.wedding;
  return (
    <PageShell
      eyebrow="Memories in the making"
      title="Photo album"
      description="A shared place for everyone to relive the celebrations."
    >
      <section className="grid two-col">
        <article className="card">
          <div className="card-head">
            <h2>Your album</h2>
            <span className="badge">Active</span>
          </div>
          <p style={{ color: "var(--muted)" }}>
            Guests can view and add photos for one month after your celebration.
          </p>
          <div
            className="placeholder-box"
            style={{
              height: 190,
              background: "linear-gradient(135deg,#eee9dc,#e3e9df)",
              border: 0,
            }}
          >
            <strong
              style={{ fontFamily: "'Playfair Display',serif", fontSize: 24 }}
            >
              {wedding ? <CoupleName name={wedding.name} /> : "Wedding album"}
            </strong>
            <span>Wedding memories</span>
          </div>
          <p style={{ fontSize: 11 }}>
            Album link and QR sharing · Placeholder interaction
          </p>
          <button className="button secondary">
            Copy album link (coming soon)
          </button>
        </article>
        <article className="card">
          <div className="card-head">
            <h2>Album activity</h2>
            <span className="badge gold">Demo</span>
          </div>
          <div className="stat-value">248</div>
          <div className="stat-label">
            Photos uploaded · processing is not connected
          </div>
          <div className="progress">
            <span style={{ width: "42%" }} />
          </div>
          <p style={{ fontSize: 12, color: "var(--muted)" }}>
            106 photos ready to view · sample content
          </p>
          <div className="photo-grid">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div className="photo-tile" key={n}>
                ✧
              </div>
            ))}
          </div>
        </article>
      </section>
    </PageShell>
  );
}
