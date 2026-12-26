import Link from "next/link";
import { isDemoMode } from "@/infrastructure/config";
import { RegistrationForm } from "@/components/registration-form";

export const dynamic = "force-dynamic";

export default function RegisterPage() {
  return (
    <main className="auth-shell">
      <section className="auth-card onboarding-card">
        <Link href="/welcome" className="auth-brand"><span className="brand-mark">g</span><span className="brand-name">TheGather</span></Link>
        {isDemoMode() ? <p className="auth-error">Registration requires a live database configuration.</p> : <RegistrationForm />}
        <Link href="/sign-in" className="auth-guest-link">Already have an account? Sign in</Link>
      </section>
    </main>
  );
}
