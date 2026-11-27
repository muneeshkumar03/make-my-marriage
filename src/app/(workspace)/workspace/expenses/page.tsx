import { PageShell } from "@/components/page-shell";
export default function ExpensesPage() {
  return (
    <PageShell
      eyebrow="The wedding budget"
      title="Expenses"
      description="A clear view of what’s been spent across the celebrations."
      action={
        <button className="button">
          ＋ Record expense <small>(coming soon)</small>
        </button>
      }
    >
      <div className="grid stats">
        <div className="card">
          <div className="stat-label">Total recorded</div>
          <div className="stat-value">₹ 8,42,500</div>
        </div>
        <div className="card">
          <div className="stat-label">This month</div>
          <div className="stat-value">₹ 2,14,000</div>
        </div>
        <div className="card">
          <div className="stat-label">Entries</div>
          <div className="stat-value">32</div>
        </div>
        <div className="card">
          <div className="stat-label">Currency</div>
          <div className="stat-value">INR</div>
        </div>
      </div>
      <div className="card">
        <div className="card-head">
          <h2>Recent expenses</h2>
          <span className="badge gold">Sample data</span>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Description</th>
              <th>Category</th>
              <th>Date</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["Venue booking advance", "Venue", "Nov 12", "₹ 1,50,000"],
              ["Floral design · Sangeet", "Decor", "Nov 10", "₹ 42,000"],
              ["Family outfit fittings", "Attire", "Nov 08", "₹ 18,500"],
              ["Photographer deposit", "Photography", "Nov 04", "₹ 55,000"],
            ].map((r) => (
              <tr key={r[0]}>
                {r.map((v, i) => (
                  <td key={i}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PageShell>
  );
}
