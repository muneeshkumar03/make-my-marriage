import type { ObjectId } from "mongodb";

export type JobType =
  "photo.process" | "photo.delete" | "email.send" | "wedding.retention";
export type JobRecord = {
  _id: ObjectId;
  type: JobType;
  payload: Record<string, unknown>;
  weddingId?: ObjectId;
  state: "queued" | "running" | "completed" | "failed" | "cancelled";
  priority: number;
  runAt: Date;
  attempts: number;
  maxAttempts: number;
  lockedBy?: string;
  lockedUntil?: Date;
  idempotencyKey: string;
  lastError?: string;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
};
