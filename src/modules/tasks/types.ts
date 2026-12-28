import type { ObjectId } from "mongodb";

export const taskStatuses = [
  "not_started",
  "in_progress",
  "completed",
] as const;
export const taskPriorities = ["low", "medium", "high", "urgent"] as const;
export type TaskStatus = (typeof taskStatuses)[number];
export type TaskPriority = (typeof taskPriorities)[number];

export type TaskRecord = {
  _id: ObjectId;
  weddingId: ObjectId;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeMembershipId: ObjectId | null;
  eventId: ObjectId | null;
  /** Calendar date (YYYY-MM-DD) in the wedding's time zone. */
  dueDate: string | null;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  completedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  version: number;
};

export const taskDefaults = {
  status: "not_started",
  priority: "medium",
  assigneeMembershipId: null,
  eventId: null,
  dueDate: null,
} as const satisfies Partial<TaskRecord>;

export type TaskCommentRecord = {
  _id: ObjectId;
  weddingId: ObjectId;
  taskId: ObjectId;
  authorId: string;
  body: string;
  createdAt: Date;
};

export type TaskAuditRecord = {
  _id: ObjectId;
  weddingId: ObjectId;
  actorId: string;
  entityType: "task";
  entityId: ObjectId;
  createdAt: Date;
} & (
  | {
      action: "task.created" | "task.updated" | "task.deleted";
      summary: { version: number };
    }
  | {
      action: "task.status_changed";
      summary: { from: TaskStatus; to: TaskStatus };
    }
  | {
      action: "task.assigned";
      summary: { from: ObjectId | null; to: ObjectId | null };
    }
  | { action: "task.commented"; summary: { commentId: ObjectId } }
);
