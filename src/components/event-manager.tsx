"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  formatDateTimeInput,
  formatEventDate,
  formatEventTime,
  localDateTimeToUtc,
} from "@/modules/events/time";

type EventView = {
  _id: string;
  weddingId: string;
  name: string;
  description: string | null;
  startAt: string;
  endAt: string | null;
  timeZone: string;
  venue: { name: string; address: string; mapUrl: string | null } | null;
  guestInstructions: string | null;
  status: "draft" | "published" | "cancelled";
  createdAt: string;
  updatedAt: string;
};

type EventDraft = {
  name: string;
  description: string;
  startAt: string;
  endAt: string;
  timeZone: string;
  venueName: string;
  venueAddress: string;
  mapUrl: string;
  guestInstructions: string;
  status: "draft" | "published";
};

function blankDraft(timeZone: string): EventDraft {
  return {
    name: "",
    description: "",
    startAt: "",
    endAt: "",
    timeZone,
    venueName: "",
    venueAddress: "",
    mapUrl: "",
    guestInstructions: "",
    status: "draft",
  };
}

function draftFromEvent(event: EventView, weddingTimeZone: string): EventDraft {
  return {
    name: event.name,
    description: event.description ?? "",
    startAt: formatDateTimeInput(new Date(event.startAt), weddingTimeZone),
    endAt: event.endAt
      ? formatDateTimeInput(new Date(event.endAt), weddingTimeZone)
      : "",
    timeZone: weddingTimeZone,
    venueName: event.venue?.name ?? "",
    venueAddress: event.venue?.address ?? "",
    mapUrl: event.venue?.mapUrl ?? "",
    guestInstructions: event.guestInstructions ?? "",
    status: event.status === "published" ? "published" : "draft",
  };
}

function readableApiError(body: unknown) {
  if (body && typeof body === "object" && "error" in body) {
    const error = (body as { error?: { message?: unknown } }).error;
    if (typeof error?.message === "string") return error.message;
  }
  return "The event could not be saved. Please try again.";
}

export function EventManager({
  weddingId,
  timeZone,
  role,
  initialEvents,
  demoMode,
}: {
  weddingId: string;
  timeZone: string;
  role: "admin" | "manager" | null;
  initialEvents: EventView[];
  demoMode: boolean;
}) {
  const router = useRouter();
  const [events, setEvents] = useState(initialEvents);
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canManage = !demoMode && Boolean(role);

  function startCreate() {
    setEditingId(null);
    setDraft(blankDraft(timeZone));
    setError("");
  }

  function startEdit(event: EventView) {
    setEditingId(event._id);
    setDraft(draftFromEvent(event, timeZone));
    setError("");
  }

  function closeForm() {
    setDraft(null);
    setEditingId(null);
    setError("");
  }

  function updateDraft<K extends keyof EventDraft>(key: K, value: EventDraft[K]) {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setError("");
    const startAt = localDateTimeToUtc(draft.startAt, draft.timeZone);
    const endAt = draft.endAt
      ? localDateTimeToUtc(draft.endAt, draft.timeZone)
      : null;
    if (!startAt || (draft.endAt && !endAt)) {
      setError("Enter a valid date and time for this time zone.");
      return;
    }
    if (endAt && endAt <= startAt) {
      setError("The end time must be later than the start time.");
      return;
    }
    const venue =
      draft.venueName || draft.venueAddress || draft.mapUrl
        ? {
            name: draft.venueName,
            address: draft.venueAddress,
            mapUrl: draft.mapUrl || null,
          }
        : null;
    setBusy(true);
    try {
      const response = await fetch(
        `/api/v1/weddings/${weddingId}/events${editingId ? `/${editingId}` : ""}`,
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: draft.name,
            description: draft.description,
            startAt: startAt.toISOString(),
            endAt: endAt?.toISOString() ?? null,
            timeZone: draft.timeZone,
            venue,
            guestInstructions: draft.guestInstructions,
            status: draft.status,
          }),
        },
      );
      const result = (await response.json()) as {
        data?: { event?: EventView };
      };
      if (!response.ok || !result.data?.event) {
        throw new Error(readableApiError(result));
      }
      const saved = result.data.event;
      setEvents((current) => {
        const withoutSaved = current.filter((item) => item._id !== saved._id);
        return [...withoutSaved, saved].sort(
          (a, b) => Date.parse(a.startAt) - Date.parse(b.startAt),
        );
      });
      closeForm();
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The event could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelEvent(event: EventView) {
    if (!window.confirm(`Cancel “${event.name}”? It will be removed from the public itinerary.`)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/v1/weddings/${weddingId}/events/${event._id}`,
        { method: "DELETE" },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(readableApiError(result));
      setEvents((current) =>
        current.map((item) =>
          item._id === event._id ? { ...item, status: "cancelled" } : item,
        ),
      );
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The event could not be cancelled.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="event-manager">
      <div className="event-manager-toolbar">
        <p>
          Published events appear on your wedding website. Drafts stay private
          to your planning team.
        </p>
        <button className="button" type="button" onClick={startCreate} disabled={!canManage || busy}>
          ＋ Add event
        </button>
      </div>
      {demoMode ? (
        <div className="manager-demo-note" role="note">
          Sample itinerary only. Connect MongoDB and turn off demo mode to create and save events.
        </div>
      ) : null}
      {error && !draft ? <p className="event-form-error" role="alert">{error}</p> : null}

      {draft ? (
        <form className="event-form" onSubmit={save}>
          <div className="event-form-heading">
            <div>
              <span className="eyebrow">Event details</span>
              <h2>{editingId ? "Edit event" : "Create an event"}</h2>
            </div>
            <button className="text-button" type="button" onClick={closeForm} disabled={busy}>
              Close
            </button>
          </div>
          <label className="event-field event-field-wide">
            Event name
            <input required maxLength={120} value={draft.name} onChange={(e) => updateDraft("name", e.target.value)} placeholder="Mehendi & welcome lunch" />
          </label>
          <label className="event-field">
            Starts
            <input required type="datetime-local" value={draft.startAt} onChange={(e) => updateDraft("startAt", e.target.value)} />
          </label>
          <label className="event-field">
            Ends <span className="event-optional">Optional</span>
            <input type="datetime-local" value={draft.endAt} onChange={(e) => updateDraft("endAt", e.target.value)} />
          </label>
          <label className="event-field">
            Time zone
            <input required maxLength={80} value={timeZone} readOnly aria-describedby="event-time-zone-hint" />
            <span className="event-field-hint" id="event-time-zone-hint">Event times use your wedding’s time zone.</span>
          </label>
          <label className="event-field">
            Venue name <span className="event-optional">Optional</span>
            <input maxLength={160} value={draft.venueName} onChange={(e) => updateDraft("venueName", e.target.value)} placeholder="The Garden Courtyard" />
          </label>
          <label className="event-field event-field-wide">
            Venue address <span className="event-optional">Optional</span>
            <input maxLength={500} value={draft.venueAddress} onChange={(e) => updateDraft("venueAddress", e.target.value)} placeholder="Venue address or directions" />
          </label>
          <label className="event-field event-field-wide">
            Map link <span className="event-optional">Optional</span>
            <input type="url" maxLength={2048} value={draft.mapUrl} onChange={(e) => updateDraft("mapUrl", e.target.value)} placeholder="https://maps.google.com/..." />
          </label>
          <label className="event-field event-field-wide">
            Description <span className="event-optional">Optional</span>
            <textarea rows={3} maxLength={2000} value={draft.description} onChange={(e) => updateDraft("description", e.target.value)} placeholder="Share a little about this gathering." />
          </label>
          <label className="event-field event-field-wide">
            Guest instructions <span className="event-optional">Optional</span>
            <textarea rows={3} maxLength={2000} value={draft.guestInstructions} onChange={(e) => updateDraft("guestInstructions", e.target.value)} placeholder="Dress code, arrival notes, or other helpful details." />
          </label>
          <label className="event-field">
            Visibility
            <select value={draft.status} onChange={(e) => updateDraft("status", e.target.value as EventDraft["status"])}>
              <option value="draft">Draft · team only</option>
              <option value="published">Published · public itinerary</option>
            </select>
          </label>
          {error ? <p className="event-form-error event-field-wide" role="alert">{error}</p> : null}
          <div className="event-form-actions event-field-wide">
            <button className="button secondary" type="button" onClick={closeForm} disabled={busy}>Cancel</button>
            <button className="button" type="submit" disabled={busy}>{busy ? "Saving…" : editingId ? "Save changes" : "Create event"}</button>
          </div>
        </form>
      ) : null}

      <div className="event-list-heading">
        <h2>Your events</h2>
        <span>{events.length} {events.length === 1 ? "event" : "events"}</span>
      </div>
      {events.length ? (
        <div className="event-record-list">
          {events.map((event) => (
            <article className={`event-record-card${event.status === "cancelled" ? " is-cancelled" : ""}`} key={event._id}>
              <div className="event-record-date">
                <span>{formatEventDate(new Date(event.startAt), event.timeZone)}</span>
                <strong>{formatEventTime(new Date(event.startAt), event.timeZone)}{event.endAt ? ` – ${formatEventTime(new Date(event.endAt), event.timeZone)}` : ""}</strong>
              </div>
              <div className="event-record-copy">
                <div className="event-record-title-row">
                  <h3>{event.name}</h3>
                  <span className={`event-record-status ${event.status}`}>{event.status}</span>
                </div>
                {event.description ? <p>{event.description}</p> : null}
                {event.venue ? <p className="event-record-meta">{event.venue.name}{event.venue.address ? ` · ${event.venue.address}` : ""}</p> : null}
                {event.guestInstructions ? <p className="event-record-instructions">Guest note: {event.guestInstructions}</p> : null}
              </div>
              {canManage && event.status !== "cancelled" ? (
                <div className="event-record-actions">
                  <button className="text-button" type="button" onClick={() => startEdit(event)} disabled={busy}>Edit</button>
                  {role === "admin" ? <button className="text-button danger" type="button" onClick={() => void cancelEvent(event)} disabled={busy}>Cancel event</button> : null}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <div className="event-empty-state">
          <span aria-hidden="true">✧</span>
          <h3>No events yet</h3>
          <p>Add your first celebration to start shaping the itinerary.</p>
        </div>
      )}
    </div>
  );
}
