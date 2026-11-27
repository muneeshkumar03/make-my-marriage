import Link from "next/link";
export default function SignInPage() {
  return (
    <main className="guest-shell">
      <section className="guest-main" style={{ maxWidth: 440 }}>
        <Link href="/" className="brand" style={{ justifyContent: "center" }}>
          <span className="brand-mark">g</span>
          <span className="brand-name">gather</span>
        </Link>
        <div className="guest-card" style={{ marginTop: 30 }}>
          <div className="guest-kicker">Your wedding workspace</div>
          <h1
            className="serif"
            style={{ textAlign: "center", fontSize: 34, margin: "8px 0 4px" }}
          >
            Welcome back
          </h1>
          <p style={{ textAlign: "center", color: "var(--muted)" }}>
            Sign in to continue planning together.
          </p>
          <label style={{ display: "block", fontSize: 12, marginTop: 20 }}>
            Email address
            <input disabled placeholder="you@example.com" style={inputStyle} />
          </label>
          <label style={{ display: "block", fontSize: 12, marginTop: 13 }}>
            Password
            <input
              disabled
              type="password"
              placeholder="Your password"
              style={inputStyle}
            />
          </label>
          <button
            className="button"
            disabled
            style={{ width: "100%", marginTop: 19, opacity: 0.65 }}
          >
            Sign in · coming soon
          </button>
          <p className="guest-footer">
            Application-owned email/password sign-in is a placeholder in this
            foundation.
          </p>
        </div>
      </section>
    </main>
  );
}
const inputStyle = {
  display: "block",
  width: "100%",
  padding: "11px 12px",
  marginTop: 6,
  border: "1px solid var(--line)",
  borderRadius: 7,
  background: "#fffefa",
  font: "inherit",
};
