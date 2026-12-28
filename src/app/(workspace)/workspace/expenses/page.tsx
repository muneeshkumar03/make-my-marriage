import { PageShell } from "@/components/page-shell";

export default function ExpensesPage() {
  return (
    <PageShell
      eyebrow="The wedding budget"
      title="Expenses"
      description="Expense tracking is coming soon."
    >
      <section className="card">
        <div className="card-head">
          <h2>Wedding expenses</h2>
          <span className="badge">Coming soon</span>
        </div>
        <p className="dashboard-footnote">
          You’ll be able to record payments, review recent expenses and see
          monthly totals here.
        </p>
      </section>
    </PageShell>
  );
}
