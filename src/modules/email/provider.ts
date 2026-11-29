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

export function getEmailProvider() {
  if (isDemoMode()) return { mode: "demo" as const };
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not configured");
  return { mode: "live" as const, client: new Resend(key) };
}
