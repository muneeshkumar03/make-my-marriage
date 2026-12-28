import { TaskPanel } from "@/components/task-panel";
import Link from "next/link";
import { ObjectId } from "mongodb";
import { DemoNotice } from "@/components/demo-notice";
import { isDemoMode } from "@/infrastructure/config";
import { getWorkspaceContext } from "@/modules/auth/server";
import { listWeddingEvents } from "@/modules/events/repository";
import { formatEventDate, formatEventTime } from "@/modules/events/time";

const events = [
  {
    day: "28",
    month: "NOV",
    title: "Mehendi & welcome lunch",
    time: "11:00 AM – 3:00 PM",
    venue: "The Garden Courtyard",
  },
  {
    day: "05",
    month: "DEC",
    title: "Sangeet evening",
    time: "7:00 PM",
    venue: "The Glasshouse",
  },
  {
    day: "12",
    month: "DEC",
    title: "Wedding ceremony",
    time: "4:30 PM",
    venue: "Anand Bagh",
  },
  {
    day: "13",
    month: "DEC",
    title: "Reception dinner",
    time: "7:30 PM",
    venue: "The Oberoi",
  },
];

const expenses = [
  { title: "Venue booking advance", category: "Venue", amount: "₹1,50,000" },
  { title: "Floral design · Sangeet", category: "Decor", amount: "₹42,000" },
  { title: "Family outfit fittings", category: "Attire", amount: "₹18,500" },
];

export default async function DashboardPage() {
  const demoMode = isDemoMode();
  const context = demoMode ? null : await getWorkspaceContext();
  let scheduleEvents = events.map((event, index) => ({
    ...event,
    id: `demo-${index}`,
    startAt: new Date([
      "2026-11-28T05:30:00.000Z",
      "2026-12-05T13:30:00.000Z",
      "2026-12-12T11:00:00.000Z",
      "2026-12-13T13:30:00.000Z",
    ][index]),
    timeZone: "Asia/Kolkata",
    status: "published",
  }));
  if (context && !demoMode) {
    try {
      scheduleEvents = (await listWeddingEvents(new ObjectId(context.wedding.id)))
        .filter((event) => event.status !== "cancelled")
        .map((event) => ({
          id: event._id.toHexString(),
          day: new Intl.DateTimeFormat("en-IN", { timeZone: event.timeZone, day: "2-digit" }).format(event.startAt),
          month: new Intl.DateTimeFormat("en-IN", { timeZone: event.timeZone, month: "short" }).format(event.startAt),
          title: event.name,
          time: `${formatEventTime(event.startAt, event.timeZone)}${event.endAt ? ` – ${formatEventTime(event.endAt, event.timeZone)}` : ""}`,
          venue: event.venue?.name ?? "Venue to be announced",
          startAt: event.startAt,
          timeZone: event.timeZone,
          status: event.status,
        }));
    } catch {
      scheduleEvents = [];
    }
  }
  const upcomingEvent = scheduleEvents[0];

  return (
    <div className="content dashboard-page">
      <DemoNotice />

      <div className="dashboard-heading">
        <div>
          <div className="eyebrow">Your wedding workspace</div>
          <h1 className="serif">{context ? `Welcome back, ${context.user.displayName}` : "Wedding workspace"}</h1>
          <p>
            A thoughtful overview of the celebrations you’re planning together.
          </p>
        </div>
        <div className="dashboard-heading-actions">
          <Link className="button" href="/workspace/events">
            View event schedule <span aria-hidden="true">→</span>
          </Link>
          <Link className="button secondary" href="/workspace/guests">
            Manage guests
          </Link>
        </div>
      </div>

      <section
        className="dashboard-hero"
        aria-labelledby="wedding-overview-title"
      >
        <div className="dashboard-hero-copy">
          <span className="hero-kicker">
            <span className="hero-kicker-dot" /> A celebration in the making
          </span>
          <h2 id="wedding-overview-title">{context?.wedding.name ?? "Wedding celebration"}</h2>
          <p>
            {scheduleEvents.length > 0
              ? `${scheduleEvents.length} celebrations planned with the people you love.`
              : "Add your first event to begin planning the celebrations."}
          </p>
          <div className="hero-details">
            <span>
              <span aria-hidden="true">◷</span>{" "}
              {upcomingEvent
                ? formatEventDate(upcomingEvent.startAt, upcomingEvent.timeZone)
                : "Dates to be announced"}
            </span>
            <span>
              <span aria-hidden="true">⌖</span>{" "}
              {upcomingEvent?.venue ?? "Venue to be announced"}
            </span>
          </div>
          <Link href={`/w/${context?.wedding.slug ?? "demo-wedding"}`} className="hero-link">
            Preview the wedding website <span aria-hidden="true">↗</span>
          </Link>
        </div>
        <div className="hero-event-card">
          <div className="hero-event-topline">
            <span>Coming up</span>
            <span className="hero-event-date">
              {upcomingEvent?.day ?? "—"} <small>{upcomingEvent?.month ?? "NEXT"}</small>
            </span>
          </div>
          <div className="hero-event-rule" />
          <h3>{upcomingEvent?.title ?? "Your next celebration"}</h3>
          <p>
            <span aria-hidden="true">◷</span>{" "}
            {upcomingEvent
              ? `${upcomingEvent.time} · ${upcomingEvent.venue}`
              : "Add an event to start your schedule."}
          </p>
          <Link href="/workspace/events">
            View event details <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      <section className="dashboard-stats" aria-label="Wedding overview">
        <StatCard
          icon="♧"
          label="Invited households"
          value="186"
          note="Across four celebrations"
          tone="green"
        />
        <StatCard
          icon="✓"
          label="RSVPs received"
          value="124"
          note="67% have responded"
          tone="sage"
        />
        <StatCard
          icon="◷"
          label="Awaiting reply"
          value="44"
          note="A gentle reminder may help"
          tone="gold"
        />
        <StatCard
          icon="₹"
          label="Expenses recorded"
          value="₹8,42,500"
          note="32 sample entries"
          tone="rose"
        />
      </section>

      <TaskPanel compact weddingId={context?.wedding.id ?? ""} zone={context?.wedding.timeZone ?? "Asia/Kolkata"} demo={demoMode} />
      <section className="dashboard-main-grid" aria-label="Planning overview">
        <article className="dashboard-panel itinerary-panel">
          <div className="dashboard-panel-heading">
            <div>
              <div className="eyebrow">The celebrations</div>
              <h2>Event schedule</h2>
            </div>
            <Link href="/workspace/events" className="text-link">
              All events <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="dashboard-event-list">
            {scheduleEvents.slice(0, 4).map((event, index) => (
              <div className="dashboard-event" key={event.id}>
                <div className={`dashboard-date tone-${index}`}>
                  <span>{event.month}</span>
                  <strong>{event.day}</strong>
                </div>
                <div className="dashboard-event-info">
                  <h3>{event.title}</h3>
                  <p>
                    {event.time}
                    <span aria-hidden="true"> · </span>
                    {event.venue}
                  </p>
                </div>
                <span className="event-status">{event.status === "published" ? "Published" : "Draft"}</span>
              </div>
            ))}
            {scheduleEvents.length === 0 ? <p className="dashboard-empty-events">No events yet. Add the first celebration to start your schedule.</p> : null}
          </div>
        </article>

        <div className="dashboard-side-stack">
          <article className="dashboard-panel rsvp-panel">
            <div className="dashboard-panel-heading">
              <div>
                <div className="eyebrow">A little check-in</div>
                <h2>Guest responses</h2>
              </div>
              <span className="response-rate">67%</span>
            </div>
            <div className="response-summary">
              <strong>124</strong>
              <span>of 186 households have replied</span>
            </div>
            <div
              className="rsvp-progress"
              role="img"
              aria-label="124 attending, 18 declined, 44 awaiting a response"
            >
              <span className="rsvp-attending" />
              <span className="rsvp-declined" />
              <span className="rsvp-pending" />
            </div>
            <div className="rsvp-legend">
              <span>
                <i className="legend-dot attending" />
                Attending <strong>124</strong>
              </span>
              <span>
                <i className="legend-dot declined" />
                Declined <strong>18</strong>
              </span>
              <span>
                <i className="legend-dot pending" />
                Pending <strong>44</strong>
              </span>
            </div>
            <Link href="/workspace/guests" className="panel-footer-link">
              Review guest responses <span aria-hidden="true">→</span>
            </Link>
          </article>

          <article className="dashboard-panel team-panel">
            <div className="dashboard-panel-heading">
              <div>
                <div className="eyebrow">Planning together</div>
                <h2>Your planning team</h2>
              </div>
              <span className="team-icon" aria-hidden="true">
                ♧
              </span>
            </div>
            <p>The couple and family can keep the details moving together.</p>
            <div
              className="team-members"
              aria-label="Two admins and three managers"
            >
              <span className="team-avatar">A</span>
              <span className="team-avatar team-avatar-alt">A</span>
              <span className="team-avatar team-avatar-third">+3</span>
              <span className="team-count">
                <strong>2 Admins</strong>
                <span>·</span>
                <strong>3 Managers</strong>
              </span>
            </div>
            <Link href="/workspace/settings" className="panel-footer-link">
              Workspace settings <span aria-hidden="true">→</span>
            </Link>
          </article>
        </div>
      </section>

      <section className="dashboard-lower-grid" aria-label="Recent activity">
        <article className="dashboard-panel expenses-panel">
          <div className="dashboard-panel-heading">
            <div>
              <div className="eyebrow">The details add up</div>
              <h2>Recent expenses</h2>
            </div>
            <Link href="/workspace/expenses" className="text-link">
              View all <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="expense-list">
            {expenses.map((expense) => (
              <div className="expense-row" key={expense.title}>
                <div className="expense-icon" aria-hidden="true">
                  ₹
                </div>
                <div className="expense-info">
                  <strong>{expense.title}</strong>
                  <span>{expense.category}</span>
                </div>
                <strong className="expense-amount">{expense.amount}</strong>
              </div>
            ))}
          </div>
          <p className="dashboard-footnote">
            Recorded amounts only · No planned budget is shown
          </p>
        </article>

        <article className="dashboard-panel album-panel">
          <div className="dashboard-panel-heading">
            <div>
              <div className="eyebrow">Memories to share</div>
              <h2>Guest photo album</h2>
            </div>
            <span className="album-badge">Demo</span>
          </div>
          <div className="album-preview-art" aria-hidden="true">
            <span className="album-sun" />
            <span className="album-arch album-arch-one" />
            <span className="album-arch album-arch-two" />
            <span className="album-ground" />
            <span className="album-title-mark">A &amp; A</span>
          </div>
          <div className="album-summary">
            <strong>106</strong>
            <span>sample photos marked ready</span>
          </div>
          <p className="album-note">
            Photo upload and processing are not connected in this demo.
          </p>
          <Link href="/workspace/album" className="panel-footer-link">
            Open album overview <span aria-hidden="true">→</span>
          </Link>
        </article>
      </section>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  note,
  tone,
}: {
  icon: string;
  label: string;
  value: string;
  note: string;
  tone: string;
}) {
  return (
    <article className="dashboard-stat-card">
      <div className="dashboard-stat-top">
        <span>{label}</span>
        <span className={`dashboard-stat-icon ${tone}`} aria-hidden="true">
          {icon}
        </span>
      </div>
      <strong className="dashboard-stat-value">{value}</strong>
      <span className="dashboard-stat-note">{note}</span>
    </article>
  );
}
