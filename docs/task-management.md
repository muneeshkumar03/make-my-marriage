# TheGather task management

Requirements amendment and MongoDB design · 2026-12-28

This adds private wedding coordination tasks to the existing product documents.
The original PDFs remain unchanged. The task page, overview widget, private API,
MongoDB writes and index definitions are implemented. Demo data is read-only.

## Stitch review

Reviewed the HTML exports for seven desktop screens (1280 px wide) and their
seven mobile counterparts (390 px wide) in the
[Stitch project](https://stitch.withgoogle.com/projects/6985891124309592203).
This was a design review, not a browser interaction test.

| Screen pair | Requirements and review findings |
| --- | --- |
| 1. Task Management Dashboard | Place Tasks below Events in the existing shell. Keep the other workspace destinations. Use a desktop table and stacked mobile cards. Show total, status counts, overdue and completion. Mobile Active combines Not Started and In Progress. |
| 2. Kanban Board | Show three status columns, counts, task title, priority, event, assignee, due date and comment count. Add task within a column preselects that status. Support cross-column dragging plus a keyboard and touch status menu. Mobile columns scroll horizontally. The export shows layout only. |
| 3. Create Task | Use a desktop drawer and mobile full-screen form. Require a title. Default to Unassigned, Medium, Not Started and no event. Provide validation, cancel and success feedback. Remove the prototype validation toggle. |
| 4. Details and Edit | Show editable fields, creator, creation and update times, completion action, comments and activity. Derive permissions from the session. Remove the prototype role switch and hide Delete from Managers on both layouts. |
| 5. My Tasks | Scope to the signed-in membership in this wedding. Group open tasks into Overdue, Due today, Upcoming and No due date. Show Completed separately. The additional undated group prevents optional dates from hiding tasks. |
| 6. Empty States and Confirmations | Distinguish first task, no matches with Clear filters, and all completed. Confirm deletion and show creation and reassignment feedback. Also show actionable failures and stale-edit prompts on both devices. |
| 7. Dashboard — Upcoming Tasks | Use wedding-wide completion and three earliest dated open tasks, overdue first. Include quick completion, View all tasks and Create task. Show an empty state when none qualify. |

Use live wedding, event and team data. The sample dashboard pairs a November
wedding with December deadlines and a future countdown. Calculate labels from
the wedding calendar and allow follow-up tasks after the wedding.

## Access and behavior

An active Admin or Manager in an active wedding can see **all** its tasks,
create and edit them, assign or reassign any active team member including
themselves, unassign, change priority or status, reopen and comment. Only Admins
can delete after confirmation. Guests, pending invites and revoked members have
no task access. My Tasks is a filter, never an authorization rule.

- All tasks and My tasks share search, status, priority, assignee, event and due
  filters across list and board. Include Unassigned, no event, overdue, today,
  this week (Monday through Sunday) and undated. Search titles as escaped,
  case-insensitive literal text up to 100 characters. Sort by due date or by
  Urgent, High, Medium, Low. Use text labels alongside color.
- The summary reflects the selected All or My scope before search and filters.
  Columns show matching totals across pages. Exclude deleted tasks everywhere.
  Overdue is a subset of open tasks, never a fourth status. In the mockup,
  8 + 10 + 6 = 24, Active = 18 and 6 / 24 = 25%. Show 0% for zero tasks.
  Celebrate only when a nonempty scope is entirely completed.
- Any status can transition to either other status. Completion records actor
  and server time, including creation as completed. Repeat completion preserves
  those fields. Reopening clears both. Unchecking sets In Progress. A board
  move changes status only. Manual ordering within columns is deferred.
- Compare a real calendar date against today in the wedding's IANA time zone.
  An open task is overdue only after its due day ends. Completed tasks use
  completion time for their Done label. Undated tasks never become overdue.
- Assign one active membership at a time. When membership access is revoked,
  clear open assignments in the revocation workflow and record the change.
  Keep completed-task history. Revalidate the assignee when reopening.
  Never cascade-delete tasks when cancelling an event. Keep its cancelled label
  on existing links and prevent new assignments to cancelled events.
- Notifications, recurring tasks, attachments, subtasks and multiple assignees
  are deferred. Dates, reopening behavior, soft deletion and field limits below
  are implementation choices for cases the screens leave open.

## MongoDB model

[Record definitions](../src/modules/tasks/types.ts) use ObjectIds for domain
records and opaque strings for user IDs. Store instants as BSON dates in UTC.
Use the existing memberships, users, weddings, events and auditEvents collections.
Every lookup, join, count, update and deletion includes the authorized weddingId.

| Collection | Relationships and constraints |
| --- | --- |
| tasks | One document per task. Required weddingId, trimmed title (1–160 characters), status, priority, createdBy, updatedBy, createdAt, updatedAt and version starting at 1. Description is nullable plain text up to 4,000 characters. Duplicate titles are allowed. |
| tasks | Optional assigneeMembershipId references memberships._id, eventId references events._id, dueDate is a validated YYYY-MM-DD string. Store absent values as null. Null event means wedding-wide, including the All Ceremonies label. |
| tasks | Status is not_started, in_progress or completed. Priority is low, medium, high or urgent. completedAt and completedBy are set together only on completed tasks. deletedAt and deletedBy default to null. Deletion hides the task and thread with no end-user undo. Apply wedding retention rules without TTL indexes. |
| taskComments | One document per comment with _id, weddingId, taskId, authorId, body (trimmed plain text, 1–2,000 characters) and createdAt. Append only for the first release. Resolve the visible parent task first. |
| auditEvents | Reuse entityType task, entityId equal to taskId, weddingId, actorId, action, limited summary and createdAt. Record creation, edits, status transitions, assignments, comments and deletion. Reference comment IDs and avoid duplicating comment text, task descriptions or private contact data. |

### Write and query contract

1. Resolve session, active user, membership and wedding server-side. Validate
   JSON at runtime, reject unknown fields, parse ObjectIds and enforce enum,
   date and length limits. Derive actor IDs and timestamps on the server.
   Validate every linked membership and event against the same wedding.
2. In a transaction, write the task and its audit events. Updates and deletion
   match _id, weddingId, deletedAt null and expected version, then increment
   version. Return 409 for stale edits to visible tasks and 404 for missing
   or out-of-scope records. Use the same mutation for list, board and dashboard.
3. Insert comments and their audit reference together. Guard the active parent
   with a versioned update in that transaction to serialize concurrent deletion.
   Render comment audit entries with the referenced body once. Resolve display
   names at read time and group comment counts for visible task IDs only.
4. Use the [index initializer](../src/infrastructure/mongodb/indexes.ts).
   Four task indexes start with weddingId and deletedAt, then optionally status,
   assigneeMembershipId or eventId, then dueDate and _id. Read dated tasks first
   and undated tasks last. Use _id as the deterministic tie-breaker. Priority
   sort uses the ordered priority enum. The browser fetches the wedding's task
   pages and applies search, filtering, ordering and counts locally. Large
   workspaces may eventually need server-side filtering and summaries.
5. Page comments by weddingId and taskId, and activity by weddingId, entityType
   and entityId. Both use descending createdAt and _id. Use cursor pagination.
   Derive dashboard counts from tasks to avoid counter drift.

### HTTP API

All paths below are relative to `/api/v1/weddings/{weddingId}/tasks`.
Use a signed-in workspace session and same-origin JSON writes. Successful
responses use a `data` envelope. Failed requests return `error.message`.

| Method and suffix | Behavior |
| --- | --- |
| GET base | Up to 100 visible tasks with comment counts. The first page also includes members, events, current membership ID and Admin flag. |
| POST base | Create with title and optional description, priority, status, assigneeMembershipId, eventId and dueDate. Returns 201 with ID and version. |
| GET /{taskId} | Task and 30 most recent activity entries, including comment bodies. |
| PATCH /{taskId} | Send version and at least one changed task field. Use null to clear nullable values. |
| POST /{taskId}/comments | Send version and a plain-text body. Returns 201 and the new parent version. |
| DELETE /{taskId} | Admin-only soft deletion with version in the JSON body. |

For both paginated reads, pass the returned `next` ID as `?before=` until null.
Writes return the task ID and version. Refresh after a 409 before editing again.
The UI refreshes after local writes. Reload for updates made by teammates.
My Tasks preselects the current member for new tasks. Board creation preselects
the column status. Drag across columns on desktop or use the status selector
with a keyboard or touch. Open a task title to edit, comment or confirm deletion.

### Rollout and acceptance

The existing `npm run db:indexes` command applies all declared indexes to a
reviewed target database. No data migration or bootstrap tasks are required.
The index declarations have not been applied to Atlas by this change.

Before release, verify both roles can assign and complete tasks, a Manager
cannot delete, cross-wedding IDs and inactive assignees are rejected, stale
writes conflict, undated tasks remain visible, midnight changes overdue counts
in the wedding zone, and a board move updates list, My Tasks and dashboard.
