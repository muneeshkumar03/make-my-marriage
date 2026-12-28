"use client";

import { AuthForm } from "@/components/auth-form";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/v1/auth/forgot-password", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setError(result?.error?.message ?? "Password reset is temporarily unavailable.");
        return;
      }
      setSubmitted(true);
    } catch { setError("We couldn’t reach the reset service. Try again."); }
    finally { setBusy(false); }
  }
  if (submitted) return <div className="auth-form">
    <p className="auth-success" role="status">If an active account uses this email, a reset link will be sent. Check your inbox or spam folder.</p>
    <button className="button" type="button" onClick={() => { setSubmitted(false); setEmail(""); }}>Request another link</button>
  </div>;
  return <AuthForm action="/api/v1/auth/forgot-password" onSubmit={submit}>
    <label className="auth-field"><span>Email address</span>
      <input type="email" name="email" autoComplete="email" autoCapitalize="none" maxLength={254}
        placeholder="you@example.com" required value={email} onChange={(event) => setEmail(event.target.value)} />
    </label>
    {error && <p className="auth-error" role="alert">{error}</p>}
    <button className="button auth-submit" disabled={busy} type="submit">{busy ? "Sending…" : "Send reset link"}</button>
  </AuthForm>;
}

export function ResetPasswordForm() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token");
    if (value) {
      setToken(/^[A-Za-z0-9_-]{43}$/.test(value) ? value : "");
      window.history.replaceState(window.history.state, "", window.location.pathname);
    } else {
      setToken((previous) => previous ?? "");
    }
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password !== confirmation) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/v1/auth/reset-password", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, password }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setError(result?.error?.message ?? "Password reset is temporarily unavailable.");
        return;
      }
      setPassword("");
      setConfirmation("");
      setToken("");
      router.replace("/sign-in?reset=1");
    } catch { setError("We couldn’t reach the reset service. Try again."); }
    finally { setBusy(false); }
  }
  if (token === null) return null;
  if (!token) return <p className="auth-error" role="alert">This link is invalid. <Link href="/forgot-password">Request a new link</Link>.</p>;
  return <AuthForm action="/api/v1/auth/reset-password" onSubmit={submit}>
    <label className="auth-field"><span>New password</span>
      <input type="password" autoComplete="new-password" minLength={12} maxLength={1024} required
        value={password} onChange={(event) => setPassword(event.target.value)} />
    </label>
    <label className="auth-field"><span>Confirm new password</span>
      <input type="password" autoComplete="new-password" minLength={12} maxLength={1024} required
        value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
    </label>
    {error && <p className="auth-error" role="alert">{error} {error.includes("expired") && <Link href="/forgot-password">Request a new link</Link>}</p>}
    <button className="button auth-submit" disabled={busy} type="submit">{busy ? "Updating…" : "Set new password"}</button>
  </AuthForm>;
}
