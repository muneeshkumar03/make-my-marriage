"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SignOutButton() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function signOut() {
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/v1/auth/logout", { method: "POST" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        if (payload?.browserSignedOut === true) {
          router.replace("/sign-in?logout=revocation-unavailable");
          router.refresh();
          return;
        }
        setError("Sign-out is temporarily unavailable.");
        return;
      }
      router.replace("/sign-in");
      router.refresh();
    } catch {
      setError("Sign-out is temporarily unavailable.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="sign-out-wrap">
      <button
        className="sign-out-button"
        disabled={submitting}
        onClick={signOut}
        type="button"
      >
        {submitting ? "Signing out…" : "Sign out"}
      </button>
      {error ? (
        <span className="sign-out-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
