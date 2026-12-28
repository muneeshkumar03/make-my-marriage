"use client";

import { AuthForm } from "@/components/auth-form";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function AcceptManagerInvitationForm({ token }: { token: string }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/v1/auth/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, displayName, password }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        setError(
          payload?.error?.message ??
            "This invitation could not be accepted. Ask an Admin for a new link.",
        );
        return;
      }
      router.replace("/sign-in?invited=1");
    } catch {
      setError(
        "The invitation could not be accepted right now. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthForm action="/api/v1/auth/invitations/accept" onSubmit={submit}>
      <label className="auth-field">
        <span>Your name</span>
        <input
          autoComplete="name"
          maxLength={100}
          name="displayName"
          onChange={(event) => setDisplayName(event.target.value)}
          required
          value={displayName}
        />
      </label>
      <label className="auth-field">
        <span>Password</span>
        <input
          autoComplete="new-password"
          minLength={12}
          maxLength={1024}
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />
      </label>
      <label className="auth-field">
        <span>Confirm password</span>
        <input
          autoComplete="new-password"
          minLength={12}
          maxLength={1024}
          name="passwordConfirmation"
          onChange={(event) => setConfirmation(event.target.value)}
          required
          type="password"
          value={confirmation}
        />
      </label>
      {error ? (
        <p className="auth-error" role="alert">
          {error}
        </p>
      ) : null}
      <button
        className="button auth-submit"
        disabled={submitting}
        type="submit"
      >
        {submitting ? "Setting up account…" : "Accept invitation"}
      </button>
      <p className="auth-footnote">
        Use at least 12 characters. If you already have an account with this
        email, enter its current password.
      </p>
    </AuthForm>
  );
}
