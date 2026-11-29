import { ObjectId } from "mongodb";
import { EventManager } from "@/components/event-manager";
import { PageShell } from "@/components/page-shell";
import { isDemoMode } from "@/infrastructure/config";
import { getWorkspaceContext } from "@/modules/auth/server";
import { listWeddingEvents } from "@/modules/events/repository";
import type { EventRecord } from "@/modules/events/types";

const demoEvents: EventRecord[] = [
  {
    _id: new ObjectId("68f510000000000000000001"),
    weddingId: new ObjectId("68f510000000000000000002"),
    name: "Mehendi & welcome lunch",
    description: "An afternoon of henna, family, and a first toast to the celebrations ahead.",
    startAt: new Date("2026-11-28T05:30:00.000Z"),
    endAt: new Date("2026-11-28T09:30:00.000Z"),
    timeZone: "Asia/Kolkata",
    venue: { name: "The Garden Courtyard", address: "Jaipur, Rajasthan", mapUrl: null },
    guestInstructions: "Garden festive attire.",
    status: "published",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  },
  {
    _id: new ObjectId("68f510000000000000000003"),
    weddingId: new ObjectId("68f510000000000000000002"),
    name: "Sangeet evening",
    description: "Music, dancing, and a joyful evening together.",
    startAt: new Date("2026-12-05T13:30:00.000Z"),
    endAt: null,
    timeZone: "Asia/Kolkata",
    venue: { name: "The Glasshouse", address: "Jaipur, Rajasthan", mapUrl: null },
    guestInstructions: null,
    status: "published",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  },
  {
    _id: new ObjectId("68f510000000000000000004"),
    weddingId: new ObjectId("68f510000000000000000002"),
    name: "Wedding ceremony",
    description: "Join us beneath the garden pavilion as we exchange our vows.",
    startAt: new Date("2026-12-12T11:00:00.000Z"),
    endAt: null,
    timeZone: "Asia/Kolkata",
    venue: { name: "Anand Bagh", address: "Jaipur, Rajasthan", mapUrl: null },
    guestInstructions: "Traditional festive attire.",
    status: "published",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  },
  {
    _id: new ObjectId("68f510000000000000000005"),
    weddingId: new ObjectId("68f510000000000000000002"),
    name: "Reception dinner",
    description: "Dinner, music, and one more evening to celebrate together.",
    startAt: new Date("2026-12-13T13:30:00.000Z"),
    endAt: null,
    timeZone: "Asia/Kolkata",
    venue: { name: "The Oberoi", address: "Jaipur, Rajasthan", mapUrl: null },
    guestInstructions: "Formal Indian or black tie.",
    status: "published",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  },
];

export default async function EventsPage() {
  const demoMode = isDemoMode();
  const context = demoMode ? null : await getWorkspaceContext();
  let events = demoMode ? demoEvents : [];
  let loadError = false;
  if (context && !demoMode) {
    try {
      events = await listWeddingEvents(new ObjectId(context.wedding.id));
    } catch {
      loadError = true;
    }
  }
  const serializedEvents = events.map((event) => ({
    ...event,
    _id: typeof event._id === "string" ? event._id : event._id.toHexString(),
    weddingId:
      typeof event.weddingId === "string"
        ? event.weddingId
        : event.weddingId.toHexString(),
    startAt: event.startAt.toISOString(),
    endAt: event.endAt?.toISOString() ?? null,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  }));

  return (
    <PageShell
      eyebrow="Your celebrations"
      title="Events"
      description="Every gathering, thoughtfully planned."
    >
      {loadError ? (
        <p className="event-form-error" role="alert">
          Events could not be loaded. Check the database connection and try again.
        </p>
      ) : null}
      <div id="event-list">
        <EventManager
          weddingId={context?.wedding.id ?? ""}
          timeZone={context?.wedding.timeZone ?? "Asia/Kolkata"}
          role={context?.membership.role ?? null}
          initialEvents={serializedEvents}
          demoMode={demoMode}
        />
      </div>
    </PageShell>
  );
}
