import Link from "next/link";
import { ForgotPasswordForm } from "@/components/password-reset-form";

export default function ForgotPasswordPage() {
  return <main className="auth-shell"><section className="auth-card" aria-labelledby="forgot-title">
    <Link href="/" className="auth-brand"><span className="brand-mark">g</span><span className="brand-name">TheGather</span></Link>
    <div className="section-overline">YOUR WEDDING WORKSPACE</div>
    <h1 id="forgot-title">Forgot password?</h1>
    <p className="auth-intro">Enter your account email and we’ll send you a link to reset your password.</p>
    <ForgotPasswordForm />
    <Link className="auth-guest-link" href="/sign-in">Back to sign in</Link>
  </section></main>;
}
