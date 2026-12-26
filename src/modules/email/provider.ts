import { Resend } from "resend";
import { isDemoMode } from "@/infrastructure/config";

export function liveEmailConfigurationIsPresent() {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  const baseUrl = process.env.APP_BASE_URL?.trim();
  if (
    !key ||
    key.length < 20 ||
    /replace|placeholder|example/i.test(key) ||
    !from ||
    /example\.com/i.test(from) ||
    /[\r\n]/.test(from) ||
    !baseUrl
  ) {
    return false;
  }
  try {
    const url = new URL(baseUrl);
    return (
      (url.protocol === "https:" ||
        (process.env.NODE_ENV !== "production" && url.protocol === "http:")) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

/** Local capture is opt-in and can only link back to a local development app. */
export function emailDeliveryMode(): "local" | "resend" | "unavailable" {
  const mode = process.env.EMAIL_DELIVERY_MODE?.trim() || "resend";
  if (mode === "local") {
    if (process.env.NODE_ENV === "production") return "unavailable";
    try {
      const url = new URL(process.env.APP_BASE_URL || "");
      return url.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(url.hostname) &&
        !url.username && !url.password
        ? "local"
        : "unavailable";
    } catch {
      return "unavailable";
    }
  }
  return mode === "resend" && liveEmailConfigurationIsPresent()
    ? "resend"
    : "unavailable";
}

export function getEmailProvider() {
  if (isDemoMode()) return { mode: "demo" as const };
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not configured");
  return { mode: "live" as const, client: new Resend(key) };
}
