"use client";

import { AuthForm } from "@/components/auth-form";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function RegistrationForm() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [values, setValues] = useState({
    displayName: "", email: "", password: "", confirm: "", weddingName: "",
    weddingDate: "", location: "", timeZone: "Asia/Kolkata", currency: "INR",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function field(key: keyof typeof values, label: string, type = "text", autoComplete?: string) {
    return <label className="auth-field"><span>{label}</span>
      <input required type={type} autoComplete={autoComplete} value={values[key]}
        minLength={type === "password" ? 12 : undefined} maxLength={type === "password" ? 1024 : 160}
        onChange={(event) => setValues({ ...values, [key]: event.target.value })} />
    </label>;
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (step === 1) {
      if (values.password !== values.confirm) { setError("Passwords do not match."); return; }
      setStep(2);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/v1/auth/register", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
      });
      const result = await response.json();
      if (!response.ok) { setError(result.error?.message ?? "Registration failed."); return; }
      router.replace("/onboarding/team");
      router.refresh();
    } catch { setError("Registration is temporarily unavailable."); }
    finally { setBusy(false); }
  }
  return <>
    <div className="section-overline">STEP {step} OF 2</div>
    <h1>{step === 1 ? "Create Admin Account" : "Set Up Your Wedding"}</h1>
    <p className="auth-intro">{step === 1 ? "Create your account to start a wedding workspace." : "Add the details for your new workspace."}</p>
    <AuthForm action="/api/v1/auth/register" onSubmit={submit}>
      {step === 1 ? <>
        {field("displayName", "Full name", "text", "name")}
        {field("email", "Email address", "email", "email")}
        {field("password", "Password (at least 12 characters)", "password", "new-password")}
        {field("confirm", "Confirm password", "password", "new-password")}
      </> : <>
        {field("weddingName", "Couple or wedding name")}
        {field("weddingDate", "Wedding date", "date")}
        {field("location", "City and country")}
        {field("timeZone", "Time zone (e.g. Asia/Kolkata)")}
        {field("currency", "Currency code (e.g. INR)")}
      </>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="button auth-submit" disabled={busy} type="submit">{busy ? "Creating workspace…" : step === 1 ? "Continue" : "Create wedding workspace"}</button>
      {step === 2 && <button className="button secondary" type="button" onClick={() => setStep(1)}>Back</button>}
    </AuthForm>
  </>;
}
