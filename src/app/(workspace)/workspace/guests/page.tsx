import { PageShell } from "@/components/page-shell";
export default function GuestsPage() {
  return (
    <PageShell
      eyebrow="People & invitations"
      title="Guests & RSVPs"
      description="Keep your people close and their plans in one place."
      action={
        <button className="button">
          ＋ Add household <small>(coming soon)</small>
        </button>
      }
    >
      <div className="grid stats">
        <div className="card">
          <div className="stat-label">Households invited</div>
          <div className="stat-value">186</div>
        </div>
        <div className="card">
          <div className="stat-label">Joyfully attending</div>
          <div className="stat-value">124</div>
        </div>
        <div className="card">
          <div className="stat-label">Can’t make it</div>
          <div className="stat-value">18</div>
        </div>
        <div className="card">
          <div className="stat-label">Awaiting reply</div>
          <div className="stat-value">44</div>
        </div>
      </div>
      <article className="card">
        <div className="card-head">
          <h2>Recent households</h2>
          <span className="badge gold">Sample data</span>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Household</th>
              <th>Events</th>
              <th>Response</th>
              <th>Guests</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["Shah family", "Mehendi, Wedding", "Attending", "4"],
              ["Riya & Kabir", "Sangeet, Wedding", "Awaiting reply", "2"],
              ["Mehta family", "All celebrations", "Attending", "6"],
              ["Nandini Rao", "Wedding", "Declined", "1"],
            ].map((r) => (
              <tr key={r[0]}>
                {r.map((v, i) => (
                  <td key={i}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </article>
    </PageShell>
  );
}
