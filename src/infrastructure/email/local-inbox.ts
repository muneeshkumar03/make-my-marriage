import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";

type CapturedEmail = {
  id: string;
  recipient: string;
  subject: string;
  invitationUrl: string;
  linkLabel?: string;
  expiresAt: Date;
};

const messages = new Map<string, CapturedEmail>();
let server: Server | undefined;

function escapeHtml(value: string) {
  const escapes: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  };
  return value.replace(/[&<>"']/g, (character) => escapes[character] ?? character);
}

/** Development only. Messages and their links live in worker memory until shutdown. */
export async function startLocalInbox() {
  if (process.env.NODE_ENV === "production" || process.env.EMAIL_DELIVERY_MODE !== "local") {
    throw new Error("LOCAL_INBOX_DISABLED");
  }
  if (server) return;
  const inbox = createServer((request, response) => {
    if (
      request.method !== "GET" || request.url !== "/" ||
      !["127.0.0.1:8025", "localhost:8025"].includes(request.headers.host || "")
    ) {
      response.writeHead(404).end();
      return;
    }
    const now = Date.now();
    for (const [key, message] of messages) {
      if (message.expiresAt.getTime() <= now) messages.delete(key);
    }
    const items = [...messages.values()].reverse().map((message) =>
      `<li><strong>${escapeHtml(message.subject)}</strong><p>To: ${escapeHtml(message.recipient)}</p><a rel="noreferrer" href="${escapeHtml(message.invitationUrl)}">${escapeHtml(message.linkLabel || "Set up account")}</a></li>`,
    ).join("");
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    });
    response.end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Local email inbox</title><h1>Local email inbox</h1><p>Development only. Messages disappear when the worker stops.</p><ul>${items || "<li>No captured messages yet.</li>"}</ul></html>`);
  });
  await new Promise<void>((resolve, reject) => {
    inbox.once("error", reject);
    inbox.listen(8025, "127.0.0.1", () => {
      inbox.removeListener("error", reject);
      resolve();
    });
  });
  server = inbox;
}

export function captureLocalInvitation(input: {
  key: string;
  recipient: string;
  subject: string;
  invitationUrl: string;
  linkLabel?: string;
  expiresAt: Date;
}) {
  if (!server) throw new Error("LOCAL_INBOX_NOT_RUNNING");
  const url = new URL(input.invitationUrl);
  if (url.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("LOCAL_INBOX_URL_INVALID");
  }
  const existing = messages.get(input.key);
  if (existing) return existing.id;
  if (messages.size >= 100) messages.delete(messages.keys().next().value!);
  const id = `local-${randomUUID()}`;
  messages.set(input.key, { ...input, id });
  return id;
}

export async function stopLocalInbox() {
  const inbox = server;
  server = undefined;
  messages.clear();
  if (inbox) await new Promise<void>((resolve) => inbox.close(() => resolve()));
}
