export type RsvpRecord = {
  _id: string;
  weddingId: string;
  eventId: string;
  householdId: string;
  response: "yes" | "no" | "pending";
  attendingCount: number | null;
  respondedAt: Date | null;
};
