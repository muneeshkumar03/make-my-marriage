"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  HouseholdInvitationDesigner,
  type InvitationEventOption,
} from "@/components/household-invitation-designer";

type GuestView = {
  _id: string;
  weddingId: string;
  householdId: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: "active" | "inactive";
  createdAt: string;
  updatedAt: string;
};

type HouseholdView = {
  _id: string;
  weddingId: string;
  name: string;
  emailNormalized: string | null;
  phone: string | null;
  notes: string | null;
  status: "active" | "inactive";
  createdAt: string;
  updatedAt: string;
  guests: GuestView[];
};

type HouseholdDraft = {
  name: string;
  email: string;
  phone: string;
  notes: string;
  guestNames: string;
};

type GuestDraft = {
  name: string;
  email: string;
  phone: string;
  notes: string;
};

type Filter = "all" | "active" | "inactive";

function blankHousehold(): HouseholdDraft {
  return { name: "", email: "", phone: "", notes: "", guestNames: "" };
}

function householdDraft(household: HouseholdView): HouseholdDraft {
  return {
    name: household.name,
    email: household.emailNormalized ?? "",
    phone: household.phone ?? "",
    notes: household.notes ?? "",
    guestNames: "",
  };
}

function guestDraft(guest: GuestView): GuestDraft {
  return {
    name: guest.name,
    email: guest.email ?? "",
    phone: guest.phone ?? "",
    notes: guest.notes ?? "",
  };
}

function getError(result: unknown) {
  if (result && typeof result === "object" && "error" in result) {
    const message = (result as { error?: { message?: unknown } }).error?.message;
    if (typeof message === "string") return message;
  }
  return "That change could not be saved. Please try again.";
}

function normalizeHouseholdResult(value: Record<string, unknown>): HouseholdView {
  return value as unknown as HouseholdView;
}

export function HouseholdManagerPanel({
  weddingId,
  role,
  demoMode,
  initialHouseholds,
  initialCursor,
  events,
}: {
  weddingId: string;
  role: "admin" | "manager" | null;
  demoMode: boolean;
  initialHouseholds: HouseholdView[];
  initialCursor: string | null;
  events: InvitationEventOption[];
}) {
  const router = useRouter();
  const [households, setHouseholds] = useState(initialHouseholds);
  const [cursor, setCursor] = useState(initialCursor);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [form, setForm] = useState<HouseholdDraft | null>(null);
  const [editingHouseholdId, setEditingHouseholdId] = useState<string | null>(null);
  const [expandedHouseholdId, setExpandedHouseholdId] = useState<string | null>(null);
  const [guestForm, setGuestForm] = useState<GuestDraft | null>(null);
  const [editingGuestId, setEditingGuestId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showInvitationDesigner, setShowInvitationDesigner] = useState(false);
  const requestVersion = useRef(0);
  const canManage = !demoMode && Boolean(role);

  const counts = useMemo(() => {
    const activeHouseholds = households.filter((item) => item.status === "active").length;
    const guestCount = households.reduce((count, item) => count + item.guests.length, 0);
    const activeGuests = households.reduce(
      (count, item) => count + item.guests.filter((guest) => guest.status === "active").length,
      0,
    );
    return { activeHouseholds, guestCount, activeGuests };
  }, [households]);

  useEffect(() => {
    if (demoMode) return;
    const timer = window.setTimeout(() => {
      void fetchHouseholds(query, filter);
    }, query || filter !== "all" ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [query, filter, demoMode]);

  async function fetchHouseholds(search: string, status: Filter, after?: string) {
    const requestId = ++requestVersion.current;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ status });
    if (search.trim()) params.set("q", search.trim());
    if (after) params.set("after", after);
    try {
      const response = await fetch(`/api/v1/weddings/${weddingId}/households?${params}`);
      const result = (await response.json()) as {
        data?: { households?: HouseholdView[]; nextCursor?: string | null };
      };
      if (requestId !== requestVersion.current) return;
      if (!response.ok || !result.data) throw new Error(getError(result));
      setHouseholds((current) =>
        after ? [...current, ...(result.data?.households ?? [])] : (result.data?.households ?? []),
      );
      setCursor(result.data.nextCursor ?? null);
    } catch (reason) {
      if (requestId !== requestVersion.current) return;
      setError(reason instanceof Error ? reason.message : "Households could not be loaded.");
    } finally {
      if (requestId === requestVersion.current) setLoading(false);
    }
  }

  function openCreate() {
    setEditingHouseholdId(null);
    setForm(blankHousehold());
    setError("");
  }

  function openEdit(household: HouseholdView) {
    setEditingHouseholdId(household._id);
    setForm(householdDraft(household));
    setError("");
  }

  async function saveHousehold(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    const guests = editingHouseholdId
      ? undefined
      : form.guestNames
          .split(/[\n,]/)
          .map((name) => name.trim())
          .filter(Boolean)
          .map((name) => ({ name }));
    if (guests && guests.length > 30) {
      setError("Add up to 30 guest names when creating a household.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/v1/weddings/${weddingId}/households${editingHouseholdId ? `/${editingHouseholdId}` : ""}`,
        {
          method: editingHouseholdId ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: form.name,
            email: form.email,
            phone: form.phone,
            notes: form.notes,
            ...(guests ? { guests } : {}),
          }),
        },
      );
      const result = (await response.json()) as { data?: { household?: HouseholdView } };
      if (!response.ok || !result.data?.household) throw new Error(getError(result));
      const saved = normalizeHouseholdResult(result.data.household as unknown as Record<string, unknown>);
      setHouseholds((current) => {
        const found = current.some((item) => item._id === saved._id);
        return found
          ? current.map((item) => (item._id === saved._id ? saved : item))
          : [saved, ...current];
      });
      setForm(null);
      setEditingHouseholdId(null);
      setQuery(saved.name);
      setFilter("all");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The household could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivateHousehold(household: HouseholdView) {
    if (!window.confirm(`Deactivate “${household.name}”? Its guest and RSVP history will be kept.`)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/v1/weddings/${weddingId}/households/${household._id}`,
        { method: "DELETE" },
      );
      const result = (await response.json()) as { data?: { household?: HouseholdView } };
      if (!response.ok || !result.data?.household) throw new Error(getError(result));
      setHouseholds((current) =>
        current.map((item) => (item._id === household._id ? result.data!.household! : item)),
      );
      setFilter("inactive");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The household could not be deactivated.");
    } finally {
      setBusy(false);
    }
  }

  async function saveGuest(event: FormEvent<HTMLFormElement>, household: HouseholdView) {
    event.preventDefault();
    if (!guestForm) return;
    setBusy(true);
    setError("");
    const editingId = editingGuestId;
    try {
      const response = await fetch(
        `/api/v1/weddings/${weddingId}${editingId ? `/guests/${editingId}` : `/households/${household._id}/guests`}`,
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(guestForm),
        },
      );
      const result = (await response.json()) as { data?: { guest?: GuestView } };
      if (!response.ok || !result.data?.guest) throw new Error(getError(result));
      const saved = result.data.guest;
      setHouseholds((current) =>
        current.map((item) => {
          if (item._id !== household._id) return item;
          const exists = item.guests.some((guest) => guest._id === saved._id);
          return {
            ...item,
            guests: exists
              ? item.guests.map((guest) => (guest._id === saved._id ? saved : guest))
              : [...item.guests, saved],
          };
        }),
      );
      setGuestForm(null);
      setEditingGuestId(null);
      setQuery(household.name);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The guest could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivateGuest(household: HouseholdView, guest: GuestView) {
    if (!window.confirm(`Remove ${guest.name} from this household? Their record will be retained as inactive.`)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/v1/weddings/${weddingId}/guests/${guest._id}`, { method: "DELETE" });
      const result = (await response.json()) as { data?: { guest?: GuestView } };
      if (!response.ok || !result.data?.guest) throw new Error(getError(result));
      setHouseholds((current) =>
        current.map((item) =>
          item._id === household._id
            ? { ...item, guests: item.guests.map((person) => (person._id === guest._id ? result.data!.guest! : person)) }
            : item,
        ),
      );
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The guest could not be removed.");
    } finally {
      setBusy(false);
    }
  }

  function changeForm<K extends keyof HouseholdDraft>(key: K, value: HouseholdDraft[K]) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  }

  function cancelHouseholdForm() {
    setForm(null);
    setEditingHouseholdId(null);
    setError("");
  }

  const visibleGuestCount = households.reduce((count, household) => count + household.guests.length, 0);

  if (showInvitationDesigner) {
    return (
      <div className="household-manager">
        <HouseholdInvitationDesigner
          weddingId={weddingId}
          demoMode={demoMode}
          households={households}
          events={events}
          onBack={() => setShowInvitationDesigner(false)}
        />
      </div>
    );
  }

  return (
    <div className="household-manager">
      <div className="household-summary-grid" aria-label="Household summary">
        <article className="dashboard-stat-card">
          <div className="dashboard-stat-top"><span>Households shown</span><span className="dashboard-stat-icon green" aria-hidden="true">⌂</span></div>
          <strong className="dashboard-stat-value">{households.length}</strong>
          <span className="dashboard-stat-note">{cursor ? "More households available" : "In this view"}</span>
        </article>
        <article className="dashboard-stat-card">
          <div className="dashboard-stat-top"><span>Active households</span><span className="dashboard-stat-icon sage" aria-hidden="true">♧</span></div>
          <strong className="dashboard-stat-value">{counts.activeHouseholds}</strong>
          <span className="dashboard-stat-note">Ready for event invitations</span>
        </article>
        <article className="dashboard-stat-card">
          <div className="dashboard-stat-top"><span>Named guests</span><span className="dashboard-stat-icon gold" aria-hidden="true">✧</span></div>
          <strong className="dashboard-stat-value">{counts.guestCount}</strong>
          <span className="dashboard-stat-note">{counts.activeGuests} active in this view</span>
        </article>
      </div>

      {demoMode ? (
        <div className="manager-demo-note" role="note">Sample guest list only. Connect MongoDB and turn off demo mode to save household or guest changes.</div>
      ) : null}
      <div className="household-toolbar">
        <label className="household-search">
          <span className="sr-only">Search households and guests</span>
          <span aria-hidden="true">⌕</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search households, guests, email, phone" />
        </label>
        <button className="button secondary" type="button" onClick={() => setShowInvitationDesigner(true)}>
          Invite households
        </button>
        <button className="button" type="button" onClick={openCreate} disabled={!canManage || busy}>＋ Add household</button>
      </div>
      <div className="household-filters" role="group" aria-label="Filter households">
        {(["all", "active", "inactive"] as Filter[]).map((value) => (
          <button key={value} type="button" className={filter === value ? "household-filter is-selected" : "household-filter"} onClick={() => setFilter(value)}>
            {value === "all" ? "All households" : value === "active" ? "Active" : "Inactive"}
          </button>
        ))}
        <span>{loading ? "Loading…" : `${visibleGuestCount} guests shown`}</span>
      </div>

      {error ? <p className="household-error" role="alert">{error}</p> : null}

      {form ? (
        <form className="household-form" onSubmit={saveHousehold}>
          <div className="household-form-heading">
            <div><span className="eyebrow">Household details</span><h2>{editingHouseholdId ? "Edit household" : "Add a household"}</h2></div>
            <button className="text-button" type="button" onClick={cancelHouseholdForm} disabled={busy}>Close</button>
          </div>
          <label className="event-field household-field-wide">Household name
            <input required maxLength={160} value={form.name} onChange={(event) => changeForm("name", event.target.value)} placeholder="Shah family" />
          </label>
          <label className="event-field">Contact email <span className="event-optional">Optional</span>
            <input type="email" maxLength={254} value={form.email} onChange={(event) => changeForm("email", event.target.value)} placeholder="family@example.com" />
          </label>
          <label className="event-field">Contact phone <span className="event-optional">Optional</span>
            <input type="tel" maxLength={40} value={form.phone} onChange={(event) => changeForm("phone", event.target.value)} placeholder="+91…" />
          </label>
          <label className="event-field household-field-wide">Notes <span className="event-optional">Optional · private to your planning team</span>
            <textarea rows={3} maxLength={1000} value={form.notes} onChange={(event) => changeForm("notes", event.target.value)} placeholder="Family contact, dietary notes, or planning context" />
          </label>
          {!editingHouseholdId ? <label className="event-field household-field-wide">Guest names <span className="event-optional">Optional · one per line, up to 30</span>
            <textarea rows={3} maxLength={5000} value={form.guestNames} onChange={(event) => changeForm("guestNames", event.target.value)} placeholder={"Aarav Shah\nMeera Shah"} />
          </label> : null}
          <div className="household-form-actions household-field-wide">
            <button className="button secondary" type="button" onClick={cancelHouseholdForm} disabled={busy}>Cancel</button>
            <button className="button" type="submit" disabled={busy}>{busy ? "Saving…" : editingHouseholdId ? "Save household" : "Create household"}</button>
          </div>
        </form>
      ) : null}

      {households.length ? (
        <div className="household-list">
          {households.map((household) => {
            const expanded = expandedHouseholdId === household._id;
            return (
              <article className={`household-card${household.status === "inactive" ? " is-inactive" : ""}`} key={household._id}>
                <div className="household-card-main">
                  <div className="household-avatar" aria-hidden="true">{household.name.slice(0, 1).toUpperCase()}</div>
                  <div className="household-card-copy">
                    <div className="household-card-title">
                      <h2>{household.name}</h2>
                      <span className={`event-record-status ${household.status === "active" ? "published" : "cancelled"}`}>{household.status}</span>
                    </div>
                    <div className="household-contact-line">
                      {household.emailNormalized ? <span>{household.emailNormalized}</span> : null}
                      {household.phone ? <span>{household.phone}</span> : null}
                      {!household.emailNormalized && !household.phone ? <span>No contact details yet</span> : null}
                    </div>
                    <p className="household-guest-count">{household.guests.length} {household.guests.length === 1 ? "guest" : "guests"}</p>
                    {household.notes ? <p className="household-private-note">Private note · {household.notes}</p> : null}
                  </div>
                  <div className="household-card-actions">
                    <button className="text-button" type="button" onClick={() => { setExpandedHouseholdId(expanded ? null : household._id); setGuestForm(null); setEditingGuestId(null); }}>
                      {expanded ? "Hide guests" : "Manage guests"}
                    </button>
                    {canManage ? <button className="text-button" type="button" onClick={() => openEdit(household)} disabled={busy}>Edit</button> : null}
                    {role === "admin" && household.status === "active" ? <button className="text-button danger" type="button" onClick={() => void deactivateHousehold(household)} disabled={busy}>Deactivate</button> : null}
                  </div>
                </div>
                {expanded ? (
                  <div className="household-guests-panel">
                    <div className="household-guests-heading"><h3>People in this household</h3>
                      {canManage && household.status === "active" ? <button className="text-button" type="button" onClick={() => { setGuestForm({ name: "", email: "", phone: "", notes: "" }); setEditingGuestId(null); setError(""); }}>＋ Add guest</button> : null}
                    </div>
                    {household.guests.length ? <ul className="household-guest-list">
                      {household.guests.map((guest) => (
                        <li key={guest._id}>
                          <div className="household-guest-avatar" aria-hidden="true">{guest.name.slice(0, 1).toUpperCase()}</div>
                          <div className="household-guest-copy"><strong>{guest.name}</strong><span>{[guest.email, guest.phone].filter(Boolean).join(" · ") || "No contact details"}</span>{guest.notes ? <span className="household-private-note">Private note · {guest.notes}</span> : null}</div>
                          <span className={`event-record-status ${guest.status === "active" ? "published" : "cancelled"}`}>{guest.status}</span>
                          {canManage && guest.status === "active" ? <div className="household-guest-actions">
                            <button className="text-button" type="button" onClick={() => { setEditingGuestId(guest._id); setGuestForm(guestDraft(guest)); setError(""); }}>Edit</button>
                            <button className="text-button danger" type="button" onClick={() => void deactivateGuest(household, guest)} disabled={busy}>Remove</button>
                          </div> : null}
                        </li>
                      ))}
                    </ul> : <p className="household-empty-guests">No named guests have been added yet.</p>}
                    {guestForm ? <form className="guest-edit-form" onSubmit={(event) => void saveGuest(event, household)}>
                      <div className="household-guests-heading"><h3>{editingGuestId ? "Edit guest" : "Add a guest"}</h3><button className="text-button" type="button" onClick={() => { setGuestForm(null); setEditingGuestId(null); }}>Close</button></div>
                      <label className="event-field">Name<input required maxLength={160} value={guestForm.name} onChange={(event) => setGuestForm((current) => current ? { ...current, name: event.target.value } : null)} placeholder="Guest name" /></label>
                      <label className="event-field">Email <span className="event-optional">Optional</span><input type="email" maxLength={254} value={guestForm.email} onChange={(event) => setGuestForm((current) => current ? { ...current, email: event.target.value } : null)} placeholder="guest@example.com" /></label>
                      <label className="event-field">Phone <span className="event-optional">Optional</span><input type="tel" maxLength={40} value={guestForm.phone} onChange={(event) => setGuestForm((current) => current ? { ...current, phone: event.target.value } : null)} placeholder="+91…" /></label>
                      <label className="event-field guest-edit-wide">Private note <span className="event-optional">Optional</span><textarea rows={2} maxLength={1000} value={guestForm.notes} onChange={(event) => setGuestForm((current) => current ? { ...current, notes: event.target.value } : null)} placeholder="Helpful planning details" /></label>
                      <div className="household-form-actions guest-edit-wide"><button className="button secondary" type="button" onClick={() => { setGuestForm(null); setEditingGuestId(null); }} disabled={busy}>Cancel</button><button className="button" type="submit" disabled={busy}>{busy ? "Saving…" : editingGuestId ? "Save guest" : "Add guest"}</button></div>
                    </form> : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : !loading ? (
        <div className="event-empty-state"><span aria-hidden="true">♧</span><h3>{query ? "No households match" : "No households yet"}</h3><p>{query ? "Try a different name or contact detail." : "Add a household to begin organizing your guests."}</p></div>
      ) : null}
      {cursor ? <button className="button secondary household-load-more" type="button" onClick={() => void fetchHouseholds(query, filter, cursor)} disabled={loading}>{loading ? "Loading…" : "Load more households"}</button> : null}
    </div>
  );
}
