"use client";

import { AuthForm } from "@/components/auth-form";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export function SignInForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(
          result?.error?.message ?? "We couldn’t sign you in. Try again.",
        );
        return;
      }
      setPassword("");
      router.replace("/workspace");
      router.refresh();
    } catch {
      setError("We couldn’t reach the sign-in service. Try again in a moment.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthForm action="/api/v1/auth/login" onSubmit={handleSubmit}>
      <label className="auth-field">
        <span>Email address</span>
        <input
          autoComplete="username"
          autoCapitalize="none"
          inputMode="email"
          maxLength={254}
          name="email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          required
          type="email"
          value={email}
        />
      </label>
      <label className="auth-field">
        <span>Password</span>
        <input
          autoComplete="current-password"
          maxLength={1024}
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Your password"
          required
          type="password"
          value={password}
        />
      </label>
      <Link className="auth-guest-link" href="/forgot-password">Forgot password?</Link>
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
        {submitting ? "Signing in…" : "Sign in"}
      </button>
      <p className="auth-footnote">
        Admin and Manager accounts only. Guest invitations do not require an
        account.
      </p>
    </AuthForm>
  );
}
