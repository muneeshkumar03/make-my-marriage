import Link from "next/link";
export default async function WeddingSite({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <main className="guest-shell">
      <nav className="guest-nav">
        <Link href="/" className="brand" style={{ padding: 0 }}>
          <span className="brand-mark">g</span>
          <span className="brand-name">gather</span>
        </Link>
        <span className="badge">Wedding website</span>
      </nav>
      <section className="guest-main">
        <div className="guest-kicker">Together with our families</div>
        <h1 className="guest-title">
          Anaya <span style={{ color: "var(--gold)" }}>&</span> Arjun
        </h1>
        <p className="guest-sub">
          We can’t wait to celebrate with you. Find the details for our special
          days below.
        </p>
        <div className="guest-card">
          <div className="eyebrow">Saturday · December 12, 2026</div>
          <h2>Wedding ceremony</h2>
          <p>4:30 PM · Anand Bagh, Jaipur</p>
          <p>Festive Indian · We’d love to see you in jewel tones.</p>
        </div>
        <div className="grid page-grid">
          <div className="guest-card">
            <div className="eyebrow">Friday · December 5</div>
            <h2>Sangeet evening</h2>
            <p>7:00 PM · The Glasshouse</p>
          </div>
          <div className="guest-card">
            <div className="eyebrow">Sunday · December 13</div>
            <h2>Reception dinner</h2>
            <p>7:30 PM · The Oberoi</p>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            gap: 10,
            justifyContent: "center",
            flexWrap: "wrap",
            marginTop: 22,
          }}
        >
          <Link href="/i/demo-invitation" className="button">
            View your invitation & RSVP
          </Link>
          <Link href="/album/demo-album" className="button secondary">
            Visit the photo album
          </Link>
        </div>
        <p className="guest-footer">
          Demo guest website · “{slug}” · Details are sample content
        </p>
      </section>
    </main>
  );
}
