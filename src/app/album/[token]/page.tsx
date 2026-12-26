import { CoupleName } from "@/components/couple-name";

export default function AlbumPage() {
  return (
    <main className="guest-shell">
      <nav className="guest-nav">
        <span className="brand">
          <span className="brand-mark">g</span>
          <span className="brand-name">TheGather</span>
        </span>
        <span className="badge">Shared wedding album</span>
      </nav>
      <section className="guest-main">
        <div className="guest-kicker">A day to keep close</div>
        <h1 className="guest-title" style={{ fontSize: 50 }}>
          <CoupleName />
        </h1>
        <p className="guest-sub">
          A few favorite moments from our celebration. Add yours to the
          collection.
        </p>
        <div className="guest-card">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 17,
            }}
          >
            <div>
              <strong>Wedding memories</strong>
              <div style={{ fontSize: 11, color: "var(--muted)" }}>
                248 photos · sample gallery
              </div>
            </div>
            <button className="button">
              ＋ Add photos <small>(coming soon)</small>
            </button>
          </div>
          <div className="photo-grid">
            {Array.from({ length: 12 }, (_, n) => (
              <div className="photo-tile" key={n}>
                ✧
              </div>
            ))}
          </div>
        </div>
        <p className="guest-footer">
          Public album placeholder · access intended to end one month after
          activation.
        </p>
      </section>
    </main>
  );
}
