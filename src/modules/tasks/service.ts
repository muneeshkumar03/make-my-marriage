import { ObjectId, type Db, type ClientSession } from "mongodb";
import { getDatabase } from "@/infrastructure/mongodb/client";
import { collections as c } from "@/infrastructure/mongodb/collections";
import type { MembershipRecord, UserRecord } from "@/modules/auth/types";
import type { EventRecord } from "@/modules/events/types";
import {
  taskStatuses,
  taskPriorities,
  taskDefaults,
  type TaskRecord,
  type TaskAuditRecord,
  type TaskCommentRecord,
} from "./types";

export class TaskError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
export function id(value: unknown) {
  if (typeof value !== "string" || !/^[0-9a-f]{24}$/.test(value))
    throw new TaskError("Invalid identifier.");
  return new ObjectId(value);
}
function string(value: unknown, max: number) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    throw new TaskError("Enter text between 1 and " + max + " characters.");
  return value.trim();
}
function choice<T extends string>(value: unknown, options: readonly T[]): T {
  if (typeof value !== "string" || !options.includes(value as T))
    throw new TaskError("Invalid task option.");
  return value as T;
}
function date(value: unknown) {
  if (value === null) return null;
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw new TaskError("Invalid due date.");
  return value;
}
const missing = () => new TaskError("Task not found.", 404);
const conflict = () =>
  new TaskError("This task changed. Refresh and try again.", 409);
type Scope = { weddingId: ObjectId; actorId: string; admin: boolean };
export async function mutate(
  scope: Scope,
  action: "create" | "edit" | "delete" | "comment",
  taskId: ObjectId,
  input: Record<string, unknown>,
) {
  const { weddingId, actorId, admin } = scope;
  if (action === "delete" && !admin)
    throw new TaskError("Only Admins can delete tasks.", 403);
  const fields = [
    "title",
    "description",
    "dueDate",
    "assigneeMembershipId",
    "eventId",
    "priority",
    "status",
  ];
  const allowed =
    action === "comment"
      ? ["version", "body"]
      : action === "delete"
        ? ["version"]
        : action === "edit"
          ? [...fields, "version"]
          : fields;
  if (
    Object.keys(input).some((k) => !allowed.includes(k)) ||
    (action === "edit" && !fields.some((k) => k in input))
  )
    throw new TaskError("Invalid task fields.");
  if (action !== "create" && !Number.isSafeInteger(input.version))
    throw new TaskError("Task version required.");
  const db = await getDatabase();
  const tasks = db.collection<TaskRecord>(c.tasks);
  return db.client.withSession((session) =>
    session.withTransaction(async () => {
      const now = new Date();
      const filter = { weddingId, _id: taskId, deletedAt: null };
      const old =
        action === "create" ? null : await tasks.findOne(filter, { session });
      if (action !== "create" && !old) throw missing();
      if (old && old.version !== input.version) throw conflict();
      const version = (old?.version ?? 0) + 1;
      const base = {
        actorId,
        weddingId,
        entityType: "task" as const,
        entityId: taskId,
        createdAt: now,
      };
      const logs: TaskAuditRecord[] = [];
      let task: TaskRecord;
      const changes = { updatedAt: now, updatedBy: actorId, version };
      if (old && action === "delete") {
        task = { ...old, ...changes, deletedAt: now, deletedBy: actorId };
        logs.push({
          ...base,
          _id: new ObjectId(),
          action: "task.deleted",
          summary: { version },
        });
      } else if (old && action === "comment") {
        const commentId = new ObjectId();
        await db.collection<TaskCommentRecord>(c.taskComments).insertOne(
          {
            _id: commentId,
            weddingId,
            taskId,
            authorId: actorId,
            body: string(input.body, 2000),
            createdAt: now,
          },
          { session },
        );
        logs.push({
          ...base,
          _id: new ObjectId(),
          action: "task.commented",
          summary: { commentId },
        });
        task = { ...old, ...changes };
      } else {
        const prior = old ?? taskDefaults;
        const status = choice(
          input.status === undefined ? prior.status : input.status,
          taskStatuses,
        );
        const priority = choice(
          input.priority === undefined ? prior.priority : input.priority,
          taskPriorities,
        );
        function link(key: "assigneeMembershipId" | "eventId") {
          return input[key] === undefined
            ? prior[key]
            : input[key] === null
              ? null
              : id(input[key]);
        }
        const assigneeMembershipId = link("assigneeMembershipId"),
          eventId = link("eventId");
        const assigned =
          String(prior.assigneeMembershipId) !== String(assigneeMembershipId);
        if (
          assigneeMembershipId &&
          (assigned || status !== "completed" || prior.status !== "completed")
        ) {
          // Serialize assignment against concurrent membership revocation.
          const member = await db
            .collection<MembershipRecord>(c.memberships)
            .findOneAndUpdate(
              {
                _id: assigneeMembershipId,
                weddingId,
                status: "active",
                role: { $in: ["admin", "manager"] },
              },
              { $set: { updatedAt: now } },
              { session },
            );
          if (
            !member?.userId ||
            !(await db
              .collection<UserRecord>(c.users)
              .findOne(
                { _id: member.userId, status: "active" },
                { session, projection: { _id: 1 } },
              ))
          )
            throw new TaskError("Choose an active team member.");
        }
        if (
          eventId &&
          String(eventId) !== String(prior.eventId) &&
          !(await db.collection<EventRecord>(c.events).findOne(
            {
              _id: eventId,
              weddingId,
              status: { $in: ["draft", "published"] },
            },
            { session },
          ))
        )
          throw new TaskError("Choose an available event.");
        task = {
          ...changes,
          _id: taskId,
          weddingId,
          title: string(
            input.title === undefined ? old?.title : input.title,
            160,
          ),
          description:
            input.description === undefined
              ? (old?.description ?? null)
              : input.description === null || input.description === ""
                ? null
                : string(input.description, 4000),
          status,
          priority,
          assigneeMembershipId,
          eventId,
          dueDate:
            input.dueDate === undefined ? prior.dueDate : date(input.dueDate),
          createdBy: old?.createdBy ?? actorId,
          createdAt: old?.createdAt ?? now,
          completedAt:
            status === "completed" ? (old?.completedAt ?? now) : null,
          completedBy:
            status === "completed" ? (old?.completedBy ?? actorId) : null,
          deletedAt: null,
          deletedBy: null,
        };
        if (
          !old ||
          ["title", "description", "priority", "eventId", "dueDate"].some(
            (k) =>
              k in input &&
              String(task[k as keyof TaskRecord]) !==
                String(old[k as keyof TaskRecord]),
          )
        )
          logs.push({
            ...base,
            _id: new ObjectId(),
            action: old ? "task.updated" : "task.created",
            summary: { version },
          });
        if (assigned)
          logs.push({
            ...base,
            _id: new ObjectId(),
            action: "task.assigned",
            summary: {
              from: prior.assigneeMembershipId,
              to: assigneeMembershipId,
            },
          });
        if (prior.status !== status)
          logs.push({
            ...base,
            _id: new ObjectId(),
            action: "task.status_changed",
            summary: { from: prior.status, to: status },
          });
      }
      if (old) {
        const result = await tasks.replaceOne(
          { ...filter, version: old.version },
          task,
          { session },
        );
        if (!result.matchedCount) throw conflict();
      } else await tasks.insertOne(task, { session });
      if (logs.length)
        await db
          .collection<TaskAuditRecord>(c.auditEvents)
          .insertMany(logs, { session });
      return task;
    }),
  );
}

export async function unassignOpenTasks(
  db: Db,
  session: ClientSession,
  weddingId: ObjectId,
  member: ObjectId,
  actorId: string,
  now: Date,
) {
  const tasks = db.collection<TaskRecord>(c.tasks);
  const filter = {
    weddingId,
    deletedAt: null,
    status: { $ne: "completed" as const },
    assigneeMembershipId: member,
  };
  const open = await tasks
    .find(filter, { session, projection: { _id: 1 } })
    .toArray();
  if (!open.length) return;
  await tasks.updateMany(
    filter,
    {
      $set: { assigneeMembershipId: null, updatedAt: now, updatedBy: actorId },
      $inc: { version: 1 },
    },
    { session },
  );
  await db.collection<TaskAuditRecord>(c.auditEvents).insertMany(
    open.map((t) => ({
      _id: new ObjectId(),
      weddingId,
      actorId,
      entityType: "task" as const,
      entityId: t._id,
      createdAt: now,
      action: "task.assigned" as const,
      summary: { from: member, to: null },
    })),
    { session },
  );
}
export async function list(scope: Scope, after: ObjectId | null) {
  const { weddingId, actorId } = scope;
  const db = await getDatabase();
  const tasks = await db
    .collection<TaskRecord>(c.tasks)
    .find({
      weddingId,
      deletedAt: null,
      ...(after ? { _id: { $lt: after } } : {}),
    })
    .sort({ _id: -1 })
    .limit(101)
    .toArray();
  const more = tasks.length > 100;
  if (more) tasks.pop();
  const counts = await db
    .collection<TaskCommentRecord>(c.taskComments)
    .aggregate<{ _id: ObjectId; count: number }>([
      { $match: { weddingId, taskId: { $in: tasks.map((t) => t._id) } } },
      { $group: { _id: "$taskId", count: { $sum: 1 } } },
    ])
    .toArray();
  const byTask = new Map(counts.map((x) => [String(x._id), x.count]));
  const page = {
    tasks: tasks.map((t) => ({
      ...t,
      comments: byTask.get(String(t._id)) ?? 0,
    })),
    next: more ? tasks.at(-1)?._id : null,
  };
  if (after) return page;
  const memberships = await db
    .collection<MembershipRecord>(c.memberships)
    .find({ weddingId, status: "active", role: { $in: ["admin", "manager"] } })
    .toArray();
  const users = await db
    .collection<UserRecord>(c.users)
    .find(
      {
        _id: { $in: memberships.flatMap((m) => (m.userId ? [m.userId] : [])) },
        status: "active",
      },
      { projection: { displayName: 1 } },
    )
    .toArray();
  const members = memberships.flatMap((m) => {
    const user = users.find((u) => u._id === m.userId);
    return user
      ? [{ id: m._id, userId: user._id, name: user.displayName, role: m.role }]
      : [];
  });
  const events = await db
    .collection<EventRecord>(c.events)
    .find({ weddingId }, { projection: { name: 1, status: 1 } })
    .sort({ startAt: 1 })
    .toArray();
  return {
    ...page,
    members,
    events,
    me: members.find((m) => m.userId === actorId)?.id,
    admin: scope.admin,
  };
}
export async function detail(
  { weddingId }: Scope,
  taskId: ObjectId,
  before: ObjectId | null,
) {
  const db = await getDatabase();
  const task = await db
    .collection<TaskRecord>(c.tasks)
    .findOne({ _id: taskId, weddingId, deletedAt: null });
  if (!task) throw missing();
  const cursor = before
    ? await db
        .collection<TaskAuditRecord>(c.auditEvents)
        .findOne({
          _id: before,
          weddingId,
          entityType: "task",
          entityId: taskId,
        })
    : null;
  if (before && !cursor) throw new TaskError("Invalid activity cursor.");
  const history = await db
    .collection<TaskAuditRecord>(c.auditEvents)
    .find({
      weddingId,
      entityType: "task",
      entityId: taskId,
      ...(cursor
        ? {
            $or: [
              { createdAt: { $lt: cursor.createdAt } },
              { createdAt: cursor.createdAt, _id: { $lt: cursor._id } },
            ],
          }
        : {}),
    })
    .sort({ createdAt: -1, _id: -1 })
    .limit(31)
    .toArray();
  const more = history.length > 30;
  if (more) history.pop();
  const comments = await db
    .collection<TaskCommentRecord>(c.taskComments)
    .find({
      weddingId,
      taskId,
      _id: {
        $in: history.flatMap((h) =>
          h.action === "task.commented" ? [h.summary.commentId] : [],
        ),
      },
    })
    .toArray();
  return {
    task,
    history: history.map((h) => ({
      ...h,
      body:
        h.action === "task.commented"
          ? comments.find((x) => x._id.equals(h.summary.commentId))?.body
          : undefined,
    })),
    next: more ? history.at(-1)?._id : null,
  };
}
