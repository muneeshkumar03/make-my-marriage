import type { ObjectId } from "mongodb";

export type EmailDeliveryStatus =
  "queued" | "accepted" | "delivered" | "bounced" | "failed" | "cancelled";

export type EmailDeliveryRecord = {
  _id: ObjectId;
  weddingId: ObjectId;
  deliveryKey: string;
  recipientEmail: string;
  recipientName?: string | null;
  template: string;
  providerMessageId: string | null;
  deliveryProvider?: "local" | "resend";
  status: EmailDeliveryStatus;
  attempts: number;
  failureCode: string | null;
  acceptedAt: Date | null;
  deliveredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
