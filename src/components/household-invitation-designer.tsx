"use client";

import { useMemo, useState } from "react";

export type InvitationEventOption = {
  id: string;
  name: string;
  startAt: string;
  timeZone: string;
  venueName: string | null;
};

type InvitationHousehold = {
  _id: string;
  name: string;
  emailNormalized: string | null;
  status: "active" | "inactive";
  guests: { status: "active" | "inactive" }[];
};

export function HouseholdInvitationDesigner({
  weddingId,
  demoMode,
  households,
  events,
  onBack,
}: {
  weddingId: string;
  demoMode: boolean;
  households: InvitationHousehold[];
  events: InvitationEventOption[];
  onBack: () => void;
}) {
  const [eventSelection, setEventSelection] = useState<
    Record<string, string[]>
  >({});
  const [reviewOpen, setReviewOpen] = useState(false);

  const eligibleHouseholds = useMemo(
    () => households.filter((household) => household.status === "active"),
    [households],
  );
  const selected = eligibleHouseholds.filter(
    (household) => (eventSelection[household._id]?.length ?? 0) > 0,
  );
  const selectedGuestCount = selected.reduce(
    (total, household) =>
      total +
      household.guests.filter((guest) => guest.status === "active").length,
    0,
  );

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function send() {
    if (busy || demoMode || !selected.length) return;
    setBusy(true);
    let count = 0;
    let failure = "";
    let local = false;
    for (const household of selected) {
      try {
        const response = await fetch(
          "/api/v1/weddings/" + weddingId + "/invitations",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              householdId: household._id,
              email: household.emailNormalized,
              eventIds: eventSelection[household._id],
            }),
          },
        );
        const data = await response.json();
        if (response.status !== 202 || data.status !== "queued") {
          failure = data.error?.message ?? "Invitation unavailable.";
          break;
        }
        local = data.local;
        count++;
        setEventSelection((current) => {
          const next = { ...current };
          delete next[household._id];
          return next;
        });
      } catch {
        failure = "Delivery could not be confirmed. Check before retrying.";
        break;
      }
    }
    setNotice(
      count +
        " household invitations queued" +
        (local ? " for the local inbox" : "") +
        ". " +
        failure,
    );
    setBusy(false);
    setReviewOpen(false);
  }

  function toggleEvent(householdId: string, eventId: string) {
    setEventSelection((current) => {
      const selectedEvents = current[householdId] ?? [];
      const nextEvents = selectedEvents.includes(eventId)
        ? selectedEvents.filter((id) => id !== eventId)
        : [...selectedEvents, eventId];
      const next = { ...current };
      if (nextEvents.length) next[householdId] = nextEvents;
      else delete next[householdId];
      return next;
    });
  }

  return (
    <section
      className="invitation-designer"
      aria-labelledby="invitation-designer-title"
    >
      <div className="invitation-designer-heading">
        <div>
          <span className="eyebrow">People & invitations</span>
          <h2 id="invitation-designer-title">Invite households</h2>
          <p>Select the wedding events each household should be invited to.</p>
        </div>
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={onBack}
        >
          Back to households
        </button>
      </div>

      {notice && (
        <p className="invitation-preview-notice" role="status">
          {notice}
        </p>
      )}
      {demoMode && (
        <div className="invitation-preview-notice" role="status">
          <span className="invitation-notice-icon" aria-hidden="true">
            ✉
          </span>
          <div>
            <strong>Invitation preview only</strong>
            <p>
              Demo mode uses sample households. These selections are temporary
              and will not be saved or sent.
            </p>
          </div>
        </div>
      )}

      <div className="invitation-privacy-note">
        <span aria-hidden="true">♧</span>
        <p>
          Each household will receive its own private invitation. Contact
          details are visible only to your planning team.
        </p>
      </div>

      {!events.length ? (
        <div className="event-empty-state invitation-no-events">
          <span aria-hidden="true">✧</span>
          <h3>No published events to invite guests to</h3>
          <p>
            Publish an event first. Its household invitation controls will
            appear here when invitations are available.
          </p>
        </div>
      ) : eligibleHouseholds.length ? (
        <div className="invitation-household-list">
          {eligibleHouseholds.map((household) => {
            const selectedEvents = eventSelection[household._id] ?? [];
            const hasEmail = Boolean(household.emailNormalized);
            return (
              <article
                className={`invitation-household-card${selectedEvents.length ? " is-selected" : ""}${!hasEmail ? " is-missing-email" : ""}`}
                key={household._id}
              >
                <div className="invitation-household-summary">
                  <div className="invitation-household-identity">
                    <span
                      className="invitation-household-avatar"
                      aria-hidden="true"
                    >
                      {household.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <h3>{household.name}</h3>
                      <p>
                        {
                          household.guests.filter(
                            (guest) => guest.status === "active",
                          ).length
                        }{" "}
                        guests
                        {hasEmail
                          ? ` · ${household.emailNormalized}`
                          : " · Missing email address"}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`invitation-status${hasEmail ? " is-ready" : " is-missing"}`}
                  >
                    {hasEmail ? "Ready" : "Missing email"}
                  </span>
                </div>

                {hasEmail ? (
                  <fieldset className="invitation-event-options">
                    <legend>Choose events</legend>
                    {events.map((event) => (
                      <label className="invitation-event-option" key={event.id}>
                        <input
                          type="checkbox"
                          checked={selectedEvents.includes(event.id)}
                          onChange={() => toggleEvent(household._id, event.id)}
                        />
                        <span className="invitation-event-copy">
                          <strong>{event.name}</strong>
                          <span>
                            {new Intl.DateTimeFormat("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                              timeZone: event.timeZone,
                            }).format(new Date(event.startAt))}
                            {event.venueName ? ` · ${event.venueName}` : ""}
                          </span>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                ) : (
                  <p className="invitation-missing-help">
                    Add a household email address before preparing an email
                    invitation.
                  </p>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="event-empty-state invitation-no-events">
          <span aria-hidden="true">♧</span>
          <h3>No active households yet</h3>
          <p>Add a household before preparing an invitation.</p>
        </div>
      )}

      <div className="invitation-review-dock">
        <div>
          <strong>
            {selected.length} households · {selectedGuestCount} guests
          </strong>
          <span>
            {selected.length
              ? "Ready for review"
              : "Choose households and events to preview"}
          </span>
        </div>
        <button
          className="button"
          type="button"
          disabled={!selected.length}
          onClick={() => setReviewOpen(true)}
        >
          Review selection
        </button>
      </div>

      {reviewOpen ? (
        <div
          className="invitation-review-overlay"
          role="presentation"
          onClick={() => !busy && setReviewOpen(false)}
        >
          <section
            className="invitation-review-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="invitation-review-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="invitation-review-heading">
              <div>
                <span className="eyebrow">Household email</span>
                <h2 id="invitation-review-title">Review invitations</h2>
              </div>
              <button
                type="button"
                className="text-button"
                onClick={() => !busy && setReviewOpen(false)}
                aria-label="Close review"
              >
                Close
              </button>
            </div>
            <ul className="invitation-review-list">
              {selected.map((household) => (
                <li key={household._id}>
                  <strong>
                    {household.name} · {household.emailNormalized}
                  </strong>
                  <span>
                    {events
                      .filter((event) =>
                        eventSelection[household._id]?.includes(event.id),
                      )
                      .map((event) => event.name)
                      .join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
            <div className="invitation-review-blocked" role="note">
              {demoMode
                ? "Sending is unavailable in demo mode."
                : "One private link per household. Sending again replaces access to the selected events in earlier links. Other events remain unchanged."}
            </div>
            <div className="invitation-review-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => !busy && setReviewOpen(false)}
              >
                Continue editing
              </button>
              <button
                type="button"
                className="button"
                disabled={demoMode || busy || !selected.length}
                onClick={send}
              >
                {busy ? "Queuing…" : "Send invitations"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
