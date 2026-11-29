import { ObjectId } from "mongodb";
import { HouseholdManagerPanel } from "@/components/household-manager-panel";
import { PageShell } from "@/components/page-shell";
import { isDemoMode } from "@/infrastructure/config";
import { getWorkspaceContext } from "@/modules/auth/server";
import { listHouseholds } from "@/modules/guests/repository";
import { serializeHousehold } from "@/modules/guests/serialization";
import type { GuestRecord, HouseholdRecord } from "@/modules/guests/types";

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
  let nextCursor: string | null = null;
  let loadError = false;
  if (context && !demoMode) {
    try {
      const result = await listHouseholds(new ObjectId(context.wedding.id));
      households = result.households.map(serializeHousehold);
      nextCursor = result.nextCursor;
    } catch {
      loadError = true;
    }
  }

  return (
    <PageShell
      eyebrow="People & invitations"
      title="Guests & RSVPs"
      description="Keep your people close and their plans in one place."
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
      />
    </PageShell>
  );
}
