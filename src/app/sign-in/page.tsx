import { redirect } from "next/navigation";
import Link from "next/link";
import { isDemoMode } from "@/infrastructure/config";
import { SignInForm } from "@/components/sign-in-form";

export const metadata = { referrer: "no-referrer" as const };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; invited?: string; logout?: string; reset?: string }>;
}) {
  const query = await searchParams;
  if ("email" in query || "password" in query) redirect("/sign-in");
  const { error, invited, logout, reset } = query;
  const demoMode = isDemoMode();
  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="sign-in-title">
        <Link href="/" className="auth-brand">
          <span className="brand-mark">g</span>
          <span className="brand-name">TheGather</span>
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
        {reset === "1" ? (
          <p className="auth-success" role="status">
            Your password has been updated. Sign in with your new password.
          </p>
        ) : null}
        {logout === "revocation-unavailable" ? (
          <p className="auth-error auth-page-error" role="alert">
            You have been signed out of this browser. The server could not revoke
            the session and it may remain valid until it expires.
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

        <Link href="/w/demo-wedding" className="auth-guest-link">
          Visiting as a guest? View the wedding website{" "}
          <span aria-hidden="true">↗</span>
        </Link>
        <Link href="/register" className="auth-guest-link">Create an Admin account</Link>
      </section>
    </main>
  );
}
