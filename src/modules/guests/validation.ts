import { isValidEmail, normalizeEmail } from "@/modules/auth/server";

export type HouseholdInput = {
  name: string;
  emailNormalized: string | null;
  phone: string | null;
  notes: string | null;
};

export type GuestInput = {
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
};

export type InputResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };

function text(value: unknown, maxLength: number) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > maxLength) {
    return undefined;
  }
  return value.trim() || null;
}

function parseContact(
  value: Record<string, unknown>,
  emailField: "email" | "emailNormalized",
): { email: string | null; phone: string | null; notes: string | null } | null {
  const rawEmail = text(value[emailField], 254);
  const phone = text(value.phone, 40);
  const notes = text(value.notes, 1000);
  if (rawEmail === undefined || phone === undefined || notes === undefined) {
    return null;
  }
  const email = rawEmail ? normalizeEmail(rawEmail) : null;
  if (email && !isValidEmail(email)) return null;
  return { email, phone, notes };
}

export function parseHouseholdInput(body: unknown): InputResult<HouseholdInput> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Enter valid household details." };
  }
  const value = body as Record<string, unknown>;
  const name = text(value.name, 160);
  const contact = parseContact(value, "email");
  if (!name || !contact) {
    return {
      ok: false,
      message: "Add a household name and check the optional contact details.",
    };
  }
  return {
    ok: true,
    value: {
      name,
      emailNormalized: contact.email,
      phone: contact.phone,
      notes: contact.notes,
    },
  };
}

export function parseGuestInput(body: unknown): InputResult<GuestInput> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Enter valid guest details." };
  }
  const value = body as Record<string, unknown>;
  const name = text(value.name, 160);
  const contact = parseContact(value, "email");
  if (!name || !contact) {
    return { ok: false, message: "Add a guest name and check the optional contact details." };
  }
  return { ok: true, value: { name, ...contact } };
}

export function parseGuestContactPatch(body: unknown): InputResult<GuestInput> {
  return parseGuestInput(body);
}

export function parseHouseholdPatch(body: unknown): InputResult<HouseholdInput> {
  return parseHouseholdInput(body);
}
