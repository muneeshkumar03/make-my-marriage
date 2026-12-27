"use client";
import { useEffect, useState } from "react";
import type { resolveInvitation } from "@/modules/invitations/household";
type Details = NonNullable<
  Awaited<ReturnType<typeof resolveInvitation>>
>["details"];
export function GuestInvitation() {
  const [details, setDetails] = useState<Details | null>(null);
  const [message, setMessage] = useState("Opening your invitation…");
  useEffect(() => {
    const controller = new AbortController();
    async function open() {
      try {
        const response = await fetch("/api/v1/guest/invitation", {
          method: "POST",
          body: location.hash.slice(1),
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) {
          setMessage(
            response.status === 404
              ? "This invitation is unavailable. Ask your host for the latest link."
              : "Please try opening your invitation again later.",
          );
          return;
        }
        setDetails(await response.json());
      } catch {
        if (!controller.signal.aborted)
          setMessage("Could not open your invitation. Please try again.");
      }
    }
    void open();
    return () => controller.abort();
  }, []);
  return (
    <main className="guest-shell">
      <nav className="guest-nav">
        <span className="brand-name">TheGather</span>
        <span className="badge">Private invitation</span>
      </nav>
      <section className="guest-main" style={{ maxWidth: 640 }}>
        {!details ? (
          <p role="status">{message}</p>
        ) : (
          <>
            <div className="guest-kicker">
              A wedding invitation for {details.household}
            </div>
            <h1 className="guest-title" style={{ fontSize: 46 }}>
              {details.wedding}
            </h1>
            <p className="guest-sub">We’d love to celebrate with you.</p>
            {details.events.map((event, i) => (
              <article className="guest-card" key={i}>
                <h2>{event.name}</h2>
                <p>{event.when}</p>
                <strong>{event.venue}</strong>
                <p>{event.address}</p>
                <p>{event.instructions}</p>
              </article>
            ))}
            <p className="guest-footer">
              Please reply directly to your host to RSVP.
            </p>
          </>
        )}
      </section>
    </main>
  );
}
