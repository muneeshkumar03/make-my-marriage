import { PageShell } from "@/components/page-shell";
export default function EventsPage() {
  return (
    <PageShell
      eyebrow="Your celebrations"
      title="Events"
      description="Every gathering, thoughtfully planned."
      action={
        <button className="button">
          ＋ Add event <small>(coming soon)</small>
        </button>
      }
    >
      <div className="grid page-grid">
        {[
          [
            "28 NOV",
            "Mehendi & welcome lunch",
            "11:00 AM · The Garden Courtyard",
            "142 invited · 98 replied",
          ],
          [
            "05 DEC",
            "Sangeet evening",
            "7:00 PM · The Glasshouse",
            "186 invited · 124 replied",
          ],
          [
            "12 DEC",
            "Wedding ceremony",
            "4:30 PM · Anand Bagh",
            "186 invited · 124 replied",
          ],
          [
            "13 DEC",
            "Reception dinner",
            "7:30 PM · The Oberoi",
            "210 invited · 116 replied",
          ],
        ].map(([date, title, meta, guests]) => (
          <article className="card" key={title}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span className="badge gold">{date}</span>
              <span className="badge">Published</span>
            </div>
            <h2
              className="serif"
              style={{ fontSize: 23, margin: "14px 0 2px" }}
            >
              {title}
            </h2>
            <p style={{ color: "var(--muted)", margin: "0 0 15px" }}>{meta}</p>
            <div
              style={{
                borderTop: "1px solid var(--line)",
                paddingTop: 12,
                fontSize: 12,
              }}
            >
              {guests}{" "}
              <span style={{ float: "right", color: "var(--green)" }}>
                View details →
              </span>
            </div>
          </article>
        ))}
      </div>
    </PageShell>
  );
}
