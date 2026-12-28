import { ObjectId } from "mongodb";
import { HouseholdManagerPanel } from "@/components/household-manager-panel";
import type { InvitationEventOption } from "@/components/household-invitation-designer";
import { PageShell } from "@/components/page-shell";
import { isDemoMode } from "@/infrastructure/config";
import { getWorkspaceContext } from "@/modules/auth/server";
import { listWeddingEvents } from "@/modules/events/repository";
import { listHouseholds } from "@/modules/guests/repository";
import { serializeHousehold } from "@/modules/guests/serialization";
import type { GuestRecord, HouseholdRecord } from "@/modules/guests/types";

const demoInvitationEvents: InvitationEventOption[] = [
  { id: "demo-mehendi", name: "Mehendi & welcome lunch", startAt: "2026-11-28T11:00:00+05:30", timeZone: "Asia/Kolkata", venueName: "The Garden Courtyard" },
  { id: "demo-sangeet", name: "Sangeet evening", startAt: "2026-12-05T19:00:00+05:30", timeZone: "Asia/Kolkata", venueName: "The Glasshouse" },
  { id: "demo-ceremony", name: "Wedding ceremony", startAt: "2026-12-12T16:30:00+05:30", timeZone: "Asia/Kolkata", venueName: "Anand Bagh" },
  { id: "demo-reception", name: "Reception dinner", startAt: "2026-12-13T19:00:00+05:30", timeZone: "Asia/Kolkata", venueName: "The Oberoi" },
];

function makeDemoHouseholds() {
  const weddingId = new ObjectId("68f510000000000000000002");
  const now = new Date("2026-01-01T00:00:00.000Z");
  const rows = [
    {
      name: "Shah family",
      emailNormalized: "shah.family@example.com",
      phone: "+91 98765 01001",
      notes: "Contact Rohan for travel details.",
      guests: ["Rohan Shah", "Anika Shah", "Aarav Shah", "Meera Shah"],
    },
    {
      name: "Riya & Kabir",
      emailNormalized: "riya.kabir@example.com",
      phone: null,
      notes: null,
      guests: ["Riya Mehta", "Kabir Mehta"],
    },
    {
      name: "Mehta family",
      emailNormalized: null,
      phone: "+91 98765 01003",
      notes: null,
      guests: ["Sanjay Mehta", "Priya Mehta", "Neha Mehta", "Aman Mehta", "Tara Mehta", "Dev Mehta"],
    },
    {
      name: "Nandini Rao",
      emailNormalized: "nandini.rao@example.com",
      phone: null,
      notes: "Prefers text messages.",
      guests: ["Nandini Rao"],
    },
  ];
  return rows.map((row) => {
    const householdId = new ObjectId();
    const household: HouseholdRecord = {
      _id: householdId,
      weddingId,
      name: row.name,
      emailNormalized: row.emailNormalized,
      phone: row.phone,
      notes: row.notes,
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    const guests: GuestRecord[] = row.guests.map((name) => ({
      _id: new ObjectId(),
      weddingId,
      householdId,
      name,
      email: null,
      phone: null,
      notes: null,
      status: "active",
      createdAt: now,
      updatedAt: now,
    }));
    return serializeHousehold({ ...household, guests });
  });
}

export default async function GuestsPage() {
  const demoMode = isDemoMode();
  const context = demoMode ? null : await getWorkspaceContext();
  let households = demoMode ? makeDemoHouseholds() : [];
  let events = demoMode ? demoInvitationEvents : [];
  let nextCursor: string | null = null;
  let loadError = false;
  if (context && !demoMode) {
    const weddingId = new ObjectId(context.wedding.id);
    const [householdResult, eventResult] = await Promise.allSettled([
      listHouseholds(weddingId),
      listWeddingEvents(weddingId),
    ]);
    if (householdResult.status === "fulfilled") {
      households = householdResult.value.households.map(serializeHousehold);
      nextCursor = householdResult.value.nextCursor;
    } else {
      loadError = true;
    }
    if (eventResult.status === "fulfilled") {
      events = eventResult.value
        .filter((event) => event.status === "published")
        .map((event) => ({
          id: event._id.toHexString(),
          name: event.name,
          startAt: event.startAt.toISOString(),
          timeZone: event.timeZone,
          venueName: event.venue?.name ?? null,
        }));
    }
  }

  return (
    <PageShell
      eyebrow="People & invitations"
      title="Guests & RSVPs"
      description="Manage households and send invitations. Online RSVPs are coming soon."
    >
      {loadError ? (
        <p className="household-error" role="alert">
          Households could not be loaded. Check the database connection and try again.
        </p>
      ) : null}
      <HouseholdManagerPanel
        weddingId={context?.wedding.id ?? ""}
        role={context?.membership.role ?? null}
        demoMode={demoMode}
        initialHouseholds={households}
        initialCursor={nextCursor}
        events={events}
      />
    </PageShell>
  );
}
