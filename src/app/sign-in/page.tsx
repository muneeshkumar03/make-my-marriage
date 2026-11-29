import Link from "next/link";
import { isDemoMode } from "@/infrastructure/config";
import { SignInForm } from "@/components/sign-in-form";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; invited?: string }>;
}) {
  const { error, invited } = await searchParams;
  const demoMode = isDemoMode();
  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="sign-in-title">
        <Link href="/" className="auth-brand">
          <span className="brand-mark">g</span>
          <span className="brand-name">gather</span>
        </Link>
        <div className="section-overline">YOUR WEDDING WORKSPACE</div>
        <h1 id="sign-in-title">Welcome back</h1>
        <p className="auth-intro">Sign in to continue planning together.</p>

        {error === "unavailable" ? (
          <p className="auth-error auth-page-error" role="alert">
            Sign-in services are temporarily unavailable. Please try again
            later.
          </p>
        ) : null}

        {invited === "1" ? (
          <p className="auth-success" role="status">
            Your Manager account is ready. Sign in to continue.
          </p>
        ) : null}

        {demoMode ? (
          <div className="auth-demo">
            <p>
              This app is running in demo mode. The workspace uses sample data
              and does not authenticate or access a database.
            </p>
            <Link className="button auth-submit" href="/workspace">
              Continue to demo workspace
            </Link>
            <small>
              To use real sign-in, configure MongoDB, switch off demo mode, and
              create the initial Admin accounts with the bootstrap command.
            </small>
          </div>
        ) : (
          <SignInForm />
        )}

        <Link href="/w/uma-muneesh" className="auth-guest-link">
          Visiting as a guest? View the wedding website{" "}
          <span aria-hidden="true">↗</span>
        </Link>
      </section>
    </main>
  );
}
