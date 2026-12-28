"use client";
import Link from "next/link";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  taskDefaults,
  taskPriorities,
  taskStatuses,
  type TaskStatus,
  type TaskPriority,
} from "@/modules/tasks/types";
import "./task-panel.css";

type Draft = {
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string | null;
  eventId: string | null;
  assigneeMembershipId: string | null;
};
type Task = Draft & {
  _id: string;
  version: number;
  comments: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};
type Data = {
  tasks: Task[];
  members: { id: string; userId: string; name: string; role: string }[];
  events: { _id: string; name: string; status: string }[];
  admin: boolean;
  me: string;
};
type Activity = {
  _id: string;
  actorId: string;
  createdAt: string;
  action: string;
  summary: { to?: string | null };
  body?: string;
};
type Thread = { history: Activity[]; next: string | null; task: Task };
const labels = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};
const empty: Draft = { ...taskDefaults, title: "", description: null };
const filters = {
  search: "",
  status: "",
  priority: "",
  member: "",
  event: "",
  due: "",
  sort: "date",
};
function calendar(zone: string, date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(date);
}
function shift(day: string, n: number) {
  return new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10);
}
function short(day: string) {
  return new Date(day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
function sample(today: string): Data {
  const members = ["Aanya Rao", "Priya Nair", "Rohan Kapoor"].map(
    (name, i) => ({
      name,
      id: String(i),
      userId: String(i),
      role: i === 1 ? "manager" : "admin",
    }),
  );
  const events = ["Wedding ceremony", "Mehendi", "Sangeet", "Reception"].map(
    (name, i) => ({ name, _id: String(i), status: "published" }),
  );
  return {
    members,
    events,
    admin: true,
    me: "0",
    tasks: [
      "Finalize wedding venue",
      "Confirm Mehendi artist",
      "Arrange airport pickup for relatives",
      "Book wedding photographer",
      "Finalize catering menu",
      "Arrange Sangeet sound system",
      "Purchase wedding return gifts",
      "Distribute wedding invitations",
    ].map((title, i) => ({
      ...empty,
      title,
      _id: String(i),
      version: 1,
      comments: 0,
      createdBy: "0",
      createdAt: today,
      updatedAt: today,
      completedAt: i >= 6 ? today : null,
      status: i >= 6 ? "completed" : i < 2 ? "in_progress" : "not_started",
      priority: taskPriorities[3 - (i % 4)],
      eventId: i === 2 ? null : String(i % 4),
      assigneeMembershipId: i === 4 ? null : String(i % 3),
      dueDate: i === 5 ? null : shift(today, i * 2 - 4),
    })),
  };
}
async function request<T>(
  url: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.data)
    throw Error(result?.error?.message ?? "Could not reach Tasks. Try again.");
  return result.data;
}
export function TaskPanel({
  weddingId,
  zone,
  demo,
  compact = false,
}: {
  weddingId: string;
  zone: string;
  demo: boolean;
  compact?: boolean;
}) {
  const base = "/api/v1/weddings/" + weddingId + "/tasks";
  const [today, setToday] = useState(() => calendar(zone));
  const [data, setData] = useState<Data | null>(() =>
    demo ? sample(today) : null,
  );
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false),
    [mine, setMine] = useState(false),
    [board, setBoard] = useState(false),
    [show, setShow] = useState(false);
  const [f, setF] = useState(filters);
  const [draft, setDraft] = useState<Draft | null>(null),
    [current, setCurrent] = useState<Task | null>(null);
  const [thread, setThread] = useState<Thread | null>(null),
    [comment, setComment] = useState(""),
    [deleting, setDeleting] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const load = useCallback(async () => {
    if (demo || !weddingId) return;
    const first = await request<Data & { next: string | null }>(base);
    let next = first.next;
    while (next) {
      const page = await request<{ tasks: Task[]; next: string | null }>(
        base + "?before=" + next,
      );
      first.tasks.push(...page.tasks);
      next = page.next;
    }
    setData(first);
  }, [demo, base, weddingId]);
  useEffect(() => {
    load().catch((e) => setError(e.message));
    const timer = setInterval(() => setToday(calendar(zone)), 30000);
    return () => clearInterval(timer);
  }, [load, zone]);
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(""), 5000);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  const selected = current?._id;
  const version = current?.version;
  useEffect(() => {
    if (!selected || demo) return;
    let ignore = false;
    request<Thread>(base + "/" + selected)
      .then((t) => {
        if (!ignore) setThread(t);
      })
      .catch((e) => {
        if (!ignore) setError(e.message);
      });
    return () => {
      ignore = true;
    };
  }, [selected, version, base, demo]);
  function close() {
    dialog.current?.close();
    setDraft(null);
    setCurrent(null);
    setDeleting(false);
    setThread(null);
    setError("");
    setComment("");
  }
  function open(t?: Task, status: TaskStatus = "not_started") {
    setCurrent(t ?? null);
    setError("");
    setNotice("");
    setThread(null);
    setDraft(
      t
        ? {
            title: t.title,
            description: t.description,
            priority: t.priority,
            status: t.status,
            eventId: t.eventId,
            dueDate: t.dueDate,
            assigneeMembershipId: t.assigneeMembershipId,
          }
        : {
            ...empty,
            status,
            assigneeMembershipId: mine ? (data?.me ?? null) : null,
          },
    );
  }
  const drawerOpen = !!draft;
  useEffect(() => {
    if (drawerOpen) dialog.current?.showModal();
  }, [drawerOpen]);
  async function save(
    t: Task | null,
    body: Partial<Draft> & { body?: string },
    message: string,
    method = t ? "PATCH" : "POST",
  ) {
    if (busy || demo) return;
    setBusy(true);
    setError("");
    setNotice("");
    const commenting = !!body.body;
    try {
      const result = await request<{ version: number }>(
        base + (t ? "/" + t._id : "") + (commenting ? "/comments" : ""),
        method,
        t ? { ...body, version: t.version } : body,
      );
      if (commenting && t) {
        setCurrent({ ...t, version: result.version });
        setComment("");
      } else if (draft) close();
      setNotice(message);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  const warning = error && (
    <p role="alert" className="auth-error">
      {error}{" "}
      <button type="button" onClick={() => window.location.reload()}>
        Refresh
      </button>
    </p>
  );
  if (!data)
    return <div className="content">{warning || "Loading tasks…"}</div>;
  const { members, events, admin } = data;
  const member = (id?: string | null) =>
    members.find((m) => m.id === id)?.name ??
    (id ? "Former member" : "Unassigned");
  const user = (id: string) =>
    members.find((m) => m.userId === id)?.name ?? "Former member";
  const event = (id: string | null) => events.find((e) => e._id === id);
  const eventName = (id: string | null) =>
    id
      ? (event(id)?.name ?? "Unavailable event") +
        (event(id)?.status === "cancelled" ? " (cancelled)" : "")
      : "All ceremonies";
  const late = (t: Task) =>
    t.status !== "completed" && !!t.dueDate && t.dueDate < today;
  const scope = data.tasks.filter(
    (t) => !mine || t.assigneeMembershipId === data.me,
  );
  const count = (s: TaskStatus) => scope.filter((t) => t.status === s).length;
  const done = count("completed"),
    pct = scope.length ? Math.round((100 * done) / scope.length) : 0;
  const weekStart = shift(today, -((new Date(today).getUTCDay() + 6) % 7));
  const visible = scope
    .filter(
      (t) =>
        t.title.toLowerCase().includes(f.search.trim().toLowerCase()) &&
        (!f.status || t.status === f.status) &&
        (!f.priority || t.priority === f.priority) &&
        (!f.member || (t.assigneeMembershipId ?? "none") === f.member) &&
        (!f.event || (t.eventId ?? "none") === f.event) &&
        (!f.due ||
          (f.due === "late"
            ? late(t)
            : f.due === "today"
              ? t.dueDate === today
              : f.due === "week"
                ? t.dueDate &&
                  t.dueDate >= weekStart &&
                  t.dueDate < shift(weekStart, 7)
                : !t.dueDate)),
    )
    .sort(
      (a, b) =>
        (f.sort === "priority"
          ? taskPriorities.indexOf(b.priority) -
            taskPriorities.indexOf(a.priority)
          : 0) ||
        (a.dueDate ?? "z").localeCompare(b.dueDate ?? "z") ||
        a._id.localeCompare(b._id),
    );
  function change(t: Task, status: TaskStatus) {
    if (t.status !== status)
      void save(
        t,
        { status },
        status === "completed" ? "Task completed" : "Status updated",
      );
  }
  function row(t: Task) {
    const complete = t.status === "completed";
    const name = member(t.assigneeMembershipId);
    return (
      <article
        key={t._id}
        className={"tk-row " + (complete ? "tk-done" : "")}
        draggable={board && !demo && !busy}
        onDragStart={(e) => e.dataTransfer.setData("application/x-task", t._id)}
      >
        <input
          type="checkbox"
          aria-label={"Complete " + t.title}
          checked={complete}
          disabled={busy || demo}
          onChange={() => change(t, complete ? "in_progress" : "completed")}
        />
        <button className="tk-title" disabled={busy} onClick={() => open(t)}>
          {t.title}
          {t.comments > 0 && <small> · {t.comments} comments</small>}
        </button>
        {!compact && <span className="tk-event">{eventName(t.eventId)}</span>}
        <span className="tk-person" title={name}>
          <b>
            {t.assigneeMembershipId
              ? name
                  .split(" ")
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join("")
              : "–"}
          </b>
          {!compact && name}
        </span>
        {!compact && (
          <>
            <span className={"tk-tag " + t.priority}>{labels[t.priority]}</span>
            <select
              className={"tk-stage " + t.status}
              aria-label={"Status for " + t.title}
              value={t.status}
              disabled={busy || demo}
              onChange={(e) => change(t, e.target.value as TaskStatus)}
            >
              {taskStatuses.map((s) => (
                <option key={s} value={s}>
                  {labels[s]}
                </option>
              ))}
            </select>
          </>
        )}
        <span className={late(t) ? "tk-late" : ""} title={t.dueDate ?? ""}>
          {late(t) ? "⚠ " : ""}
          {complete && t.completedAt
            ? "Done " + short(calendar(zone, new Date(t.completedAt)))
            : t.dueDate
              ? short(t.dueDate)
              : "No due date"}
        </span>
        {!compact && (
          <button
            aria-label={"Open details for " + t.title}
            disabled={busy}
            onClick={() => open(t)}
          >
            •••
          </button>
        )}
      </article>
    );
  }
  const upcoming = visible
    .filter((t) => t.status !== "completed" && t.dueDate)
    .slice(0, 3);
  const stats = [
    ["Total tasks", scope.length, ""],
    ["Active", scope.length - done, "mobile"],
    ["Not started", count("not_started"), "desktop"],
    ["In progress", count("in_progress"), "desktop"],
    ["Completed", done, "desktop"],
    ["Overdue", scope.filter(late).length, "late"],
  ];
  function filter(key: keyof typeof f, label: string, options: string[][]) {
    return (
      <select
        aria-label={label}
        value={f[key]}
        onChange={(e) => setF({ ...f, [key]: e.target.value })}
      >
        {key !== "sort" && <option value="">{label}</option>}
        {options.map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </select>
    );
  }
  const groups = [
    ["Overdue", visible.filter(late)],
    [
      "Due today",
      visible.filter((t) => t.status !== "completed" && t.dueDate === today),
    ],
    [
      "Upcoming",
      visible.filter(
        (t) => t.status !== "completed" && t.dueDate && t.dueDate > today,
      ),
    ],
    [
      "No due date",
      visible.filter((t) => t.status !== "completed" && !t.dueDate),
    ],
    ["Completed", visible.filter((t) => t.status === "completed")],
  ] as const;
  return (
    <section className={"tk " + (compact ? "tk-compact dashboard-panel" : "")}>
      {demo && (
        <p className="demo-banner">
          Demo tasks · Sample data, changes disabled
        </p>
      )}
      <header className="tk-head">
        <div>
          {compact ? (
            <h2>Upcoming tasks</h2>
          ) : (
            <>
              <div className="eyebrow">Wedding planning</div>
              <h1>Tasks</h1>
              <p>Keep every little detail on track, together.</p>
            </>
          )}
        </div>
        {compact && <Link href="/workspace/tasks">View all tasks →</Link>}
        <button className="button" disabled={busy} onClick={() => open()}>
          ＋ Create task
        </button>
      </header>
      {!draft && warning}
      {notice && !draft && (
        <p className="tk-notice" role="status">
          {notice}
        </p>
      )}
      {!compact && (
        <div className="tk-stats">
          {stats.map(([label, num, cls]) => (
            <div className={String(cls)} key={label}>
              <span>{label}</span>
              <strong>{num}</strong>
            </div>
          ))}
        </div>
      )}
      <div className="tk-progress">
        <span>{mine ? "My" : "Overall"} task completion</span>
        <strong>
          {pct}% · {done} of {scope.length}
        </strong>
        <progress value={pct} max="100" />
      </div>
      {compact ? (
        upcoming.length ? (
          upcoming.map(row)
        ) : (
          <p>No upcoming deadlines.</p>
        )
      ) : (
        <>
          <div className="tk-tabs">
            {["All tasks", "My tasks", "List view", "Board view"].map(
              (label, i) => (
                <button
                  key={label}
                  aria-pressed={i < 2 ? mine === !!i : board === (i === 3)}
                  onClick={() => (i < 2 ? setMine(!!i) : setBoard(i === 3))}
                >
                  {label}
                </button>
              ),
            )}
          </div>
          <div className="tk-search">
            <input
              type="search"
              aria-label="Search tasks"
              placeholder="Search tasks…"
              maxLength={100}
              value={f.search}
              onChange={(e) => setF({ ...f, search: e.target.value })}
            />
            <button
              className="tk-toggle"
              onClick={() => setShow(!show)}
              aria-expanded={show}
            >
              Filters {show ? "−" : "+"}
            </button>
            <div className={"tk-filters " + (show ? "shown" : "")}>
              {filter(
                "status",
                "Status",
                taskStatuses.map((s) => [s, labels[s]]),
              )}
              {filter(
                "priority",
                "Priority",
                taskPriorities.map((s) => [s, labels[s]]),
              )}
              {filter("member", "Member", [
                ["none", "Unassigned"],
                ...members.map((m) => [m.id, m.name]),
              ])}
              {filter("event", "Event", [
                ["none", "All ceremonies"],
                ...events.map((e) => [e._id, eventName(e._id)]),
              ])}
              {filter("due", "Due date", [
                ["late", "Overdue"],
                ["today", "Today"],
                ["week", "This week"],
                ["none", "Undated"],
              ])}
              {filter("sort", "Sort", [
                ["date", "By due date"],
                ["priority", "By priority"],
              ])}
              <button onClick={() => setF(filters)}>Clear</button>
            </div>
          </div>
          {scope.length > 0 && scope.length === done && (
            <p className="tk-notice">
              ✧ All {done} tasks completed! Take a moment to celebrate.
            </p>
          )}
          {!visible.length ? (
            <div className="tk-empty">
              <h2>
                {scope.length
                  ? "No matching tasks"
                  : mine
                    ? "No tasks assigned to you"
                    : "No tasks yet"}
              </h2>
              {scope.length ? (
                <button onClick={() => setF(filters)}>Clear filters</button>
              ) : (
                <button onClick={() => open()}>＋ Create a task</button>
              )}
            </div>
          ) : board ? (
            <div className="tk-board">
              {taskStatuses.map((s) => {
                const items = visible.filter((t) => t.status === s);
                return (
                  <section
                    key={s}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const t = visible.find(
                        (x) =>
                          x._id ===
                          e.dataTransfer.getData("application/x-task"),
                      );
                      if (t && !busy && !demo) change(t, s);
                    }}
                  >
                    <h3>
                      {labels[s]} · {items.length}
                    </h3>
                    {items.map(row)}
                    <button onClick={() => open(undefined, s)}>
                      ＋ Add task
                    </button>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="tk-list">
              <div className="tk-row tk-columns">
                <span>✓</span>
                <span>Task name</span>
                <span>Wedding event</span>
                <span>Assigned to</span>
                <span>Priority</span>
                <span>Status</span>
                <span>Due date</span>
              </div>
              {mine
                ? groups.map(
                    ([label, items]) =>
                      items.length > 0 && (
                        <section key={label}>
                          <h3>
                            {label} ({items.length})
                          </h3>
                          {items.map(row)}
                        </section>
                      ),
                  )
                : visible.map(row)}
            </div>
          )}
        </>
      )}
      <dialog
        className="tk-drawer"
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
        aria-labelledby="tk-heading"
      >
        {draft && (
          <>
            <header className="tk-head">
              <h2 id="tk-heading">
                {deleting
                  ? "Delete this task?"
                  : current
                    ? "Task details"
                    : "Create task"}
              </h2>
              <button disabled={busy} aria-label="Close" onClick={close}>
                ✕
              </button>
            </header>
            {warning}
            {notice && (
              <p className="tk-notice" role="status">
                {notice}
              </p>
            )}
            {deleting && current ? (
              <>
                <p>
                  Delete “{current.title}” and hide its comments? This cannot be
                  undone.
                </p>
                <div className="tk-head">
                  <button disabled={busy} onClick={() => setDeleting(false)}>
                    Cancel
                  </button>
                  <button
                    disabled={busy || demo}
                    className="button tk-danger"
                    onClick={() => save(current, {}, "Task deleted", "DELETE")}
                  >
                    Delete task
                  </button>
                </div>
              </>
            ) : (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save(
                      current,
                      {
                        ...draft,
                        title: draft.title.trim(),
                        description: draft.description?.trim() || null,
                      },
                      current
                        ? current.assigneeMembershipId !==
                          draft.assigneeMembershipId
                          ? "Assignment updated"
                          : "Task updated"
                        : "Task created",
                    );
                  }}
                >
                  <fieldset disabled={busy} className="tk-fields">
                    <label>
                      Task title *
                      <input
                        required
                        maxLength={160}
                        value={draft.title}
                        onChange={(e) =>
                          setDraft({ ...draft, title: e.target.value })
                        }
                        placeholder="Confirm the caterer"
                      />
                    </label>
                    <label>
                      Description
                      <textarea
                        rows={3}
                        maxLength={4000}
                        value={draft.description ?? ""}
                        onChange={(e) =>
                          setDraft({ ...draft, description: e.target.value })
                        }
                        placeholder="Add details for your team"
                      />
                    </label>
                    <label>
                      Assign to
                      <select
                        value={draft.assigneeMembershipId ?? ""}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            assigneeMembershipId: e.target.value || null,
                          })
                        }
                      >
                        <option value="">Unassigned</option>
                        {draft.assigneeMembershipId &&
                          !members.some(
                            (m) => m.id === draft.assigneeMembershipId,
                          ) && (
                            <option disabled value={draft.assigneeMembershipId}>
                              Former member
                            </option>
                          )}
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.role})
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="tk-pair">
                      <label>
                        Priority
                        <select
                          value={draft.priority}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              priority: e.target.value as TaskPriority,
                            })
                          }
                        >
                          {taskPriorities.map((s) => (
                            <option key={s} value={s}>
                              {labels[s]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Status
                        <select
                          value={draft.status}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              status: e.target.value as TaskStatus,
                            })
                          }
                        >
                          {taskStatuses.map((s) => (
                            <option key={s} value={s}>
                              {labels[s]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label>
                      Due date
                      <input
                        type="date"
                        value={draft.dueDate ?? ""}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            dueDate: e.target.value || null,
                          })
                        }
                      />
                    </label>
                    <label>
                      Related wedding event
                      <select
                        value={draft.eventId ?? ""}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            eventId: e.target.value || null,
                          })
                        }
                      >
                        <option value="">All ceremonies</option>
                        {events
                          .filter(
                            (e) =>
                              e.status !== "cancelled" ||
                              current?.eventId === e._id,
                          )
                          .map((e) => (
                            <option key={e._id} value={e._id}>
                              {eventName(e._id)}
                            </option>
                          ))}
                      </select>
                    </label>
                    {current && (
                      <small>
                        Created by {user(current.createdBy)} ·{" "}
                        {calendar(zone, new Date(current.createdAt))} · Updated{" "}
                        {calendar(zone, new Date(current.updatedAt))}
                      </small>
                    )}
                    <div className="tk-head">
                      {admin && current && (
                        <button
                          disabled={demo}
                          type="button"
                          className="tk-late"
                          onClick={() => setDeleting(true)}
                        >
                          Delete
                        </button>
                      )}
                      <button type="button" onClick={close}>
                        Cancel
                      </button>
                      <button
                        className="button"
                        disabled={demo || !draft.title.trim()}
                      >
                        {current ? "Save changes" : "Create task"}
                      </button>
                    </div>
                    {current && current.status !== "completed" && (
                      <button
                        type="button"
                        disabled={demo}
                        onClick={() =>
                          save(
                            current,
                            { ...draft, status: "completed" },
                            "Task completed",
                          )
                        }
                      >
                        ✓ Mark as completed
                      </button>
                    )}
                  </fieldset>
                </form>
                {demo && <p>Demo preview · Saving is disabled.</p>}
                {current && (
                  <section className="tk-history">
                    <h3>Comments &amp; activity</h3>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void save(
                          current,
                          { body: comment },
                          "Comment added",
                          "POST",
                        );
                      }}
                    >
                      <textarea
                        aria-label="Comment"
                        placeholder="Add a comment…"
                        value={comment}
                        maxLength={2000}
                        onChange={(e) => setComment(e.target.value)}
                        disabled={busy || demo}
                      />
                      <button disabled={busy || !comment.trim() || demo}>
                        Send
                      </button>
                    </form>
                    {thread?.history.map((h) => (
                      <article key={h._id}>
                        <strong>{user(h.actorId)}</strong>{" "}
                        {h.action === "task.commented"
                          ? "commented"
                          : h.action === "task.assigned"
                            ? h.summary.to
                              ? "assigned to " + member(h.summary.to)
                              : "removed the assignment"
                            : h.action === "task.status_changed"
                              ? "changed status to " +
                                labels[h.summary.to as TaskStatus]
                              : h.action === "task.created"
                                ? "created this task"
                                : "updated this task"}{" "}
                        <small>· {calendar(zone, new Date(h.createdAt))}</small>
                        {h.body && <p>{h.body}</p>}
                      </article>
                    ))}
                    {thread?.next && (
                      <button
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const older = await request<Thread>(
                              base +
                                "/" +
                                current._id +
                                "?before=" +
                                thread.next,
                            );
                            setThread({
                              ...older,
                              history: [...thread.history, ...older.history],
                            });
                          } catch {
                            setError("Could not load activity.");
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Earlier activity
                      </button>
                    )}
                  </section>
                )}
              </>
            )}
          </>
        )}
      </dialog>
    </section>
  );
}
