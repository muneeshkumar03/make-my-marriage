import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/password-reset-form";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ResetPasswordPage() {
  return <main className="auth-shell"><section className="auth-card" aria-labelledby="reset-title">
    <Link href="/" className="auth-brand"><span className="brand-mark">g</span><span className="brand-name">TheGather</span></Link>
    <div className="section-overline">YOUR WEDDING WORKSPACE</div>
    <h1 id="reset-title">Set a new password</h1>
    <p className="auth-intro">Choose a password with at least 12 characters. Your existing sessions will be signed out.</p>
    <ResetPasswordForm />
    <Link className="auth-guest-link" href="/sign-in">Back to sign in</Link>
  </section></main>;
}
