import type { EventInput } from "@/modules/events/types";
import { isValidTimeZone } from "@/modules/events/time";

export type EventValidation =
  | { ok: true; value: EventInput }
  | { ok: false; message: string };

function optionalText(value: unknown, maxLength: number) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > maxLength) {
    return undefined;
  }
  return value.trim();
}

function parseIsoDate(value: unknown, required: boolean) {
  if ((value === null || value === undefined || value === "") && !required) {
    return null;
  }
  if (typeof value !== "string" || value.length > 40) return undefined;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
    return undefined;
  }
  return date;
}

export function parseEventInput(
  body: unknown,
  weddingTimeZone: string,
): EventValidation {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Enter valid event details." };
  }
  const value = body as Record<string, unknown>;
  const name = optionalText(value.name, 120);
  const description = optionalText(value.description, 2000);
  const guestInstructions = optionalText(value.guestInstructions, 2000);
  const timeZone = typeof value.timeZone === "string" ? value.timeZone : "";
  const startAt = parseIsoDate(value.startAt, true);
  const endAt = parseIsoDate(value.endAt, false);
  if (!(startAt instanceof Date)) {
    return { ok: false, message: "Enter a valid start date and time." };
  }
  if (value.endAt != null && value.endAt !== "" && !(endAt instanceof Date)) {
    return { ok: false, message: "Enter a valid end date and time." };
  }
  if (
    !name ||
    name.length > 120 ||
    description === undefined ||
    guestInstructions === undefined ||
    !isValidTimeZone(weddingTimeZone) ||
    timeZone !== weddingTimeZone ||
    (endAt && endAt <= startAt)
  ) {
    return {
      ok: false,
      message: "Check the event name, date, time zone, and optional details.",
    };
  }

  let venue: EventInput["venue"] = null;
  if (value.venue !== undefined && value.venue !== null) {
    if (!value.venue || typeof value.venue !== "object" || Array.isArray(value.venue)) {
      return { ok: false, message: "Enter valid venue details." };
    }
    const rawVenue = value.venue as Record<string, unknown>;
    const venueName = optionalText(rawVenue.name, 160);
    const address = optionalText(rawVenue.address, 500);
    const mapUrl = optionalText(rawVenue.mapUrl, 2048);
    if (
      venueName === undefined ||
      address === undefined ||
      mapUrl === undefined
    ) {
      return { ok: false, message: "Check the venue details and map link." };
    }
    if (mapUrl) {
      try {
        const parsedUrl = new URL(mapUrl);
        if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
          return { ok: false, message: "The map link must start with http:// or https://." };
        }
      } catch {
        return { ok: false, message: "Enter a valid map link." };
      }
    }
    if (venueName || address || mapUrl) {
      venue = { name: venueName ?? "", address: address ?? "", mapUrl };
    }
  }

  if (value.status !== "draft" && value.status !== "published") {
    return { ok: false, message: "Choose draft or published status." };
  }

  return {
    ok: true,
    value: {
      name,
      description,
      startAt,
      endAt: endAt ?? null,
      timeZone,
      venue,
      guestInstructions,
      status: value.status,
    },
  };
}
