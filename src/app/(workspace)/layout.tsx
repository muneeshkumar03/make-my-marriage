import Link from "next/link";
import { redirect } from "next/navigation";
import { isDemoMode } from "@/infrastructure/config";
import { getWorkspaceContext } from "@/modules/auth/server";
import { SignOutButton } from "@/components/sign-out-button";
import { CoupleName } from "@/components/couple-name";

const links = [
  ["⌂", "Overview", "/workspace"],
  ["✧", "Events", "/workspace/events"],
  ["☑", "Tasks", "/workspace/tasks"],
  ["♧", "Guests & RSVPs", "/workspace/guests"],
  ["◷", "Expenses", "/workspace/expenses"],
  ["▧", "Photo album", "/workspace/album"],
  ["⚙", "Settings", "/workspace/settings"],
];

export default async function WorkspaceLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const demoMode = isDemoMode();
  let context = null;
  if (!demoMode) {
    try {
      context = await getWorkspaceContext();
    } catch {
      redirect("/sign-in?error=unavailable");
    }
    if (!context) redirect("/sign-in");
  }
  const weddingName = context?.wedding.name ?? "Demo workspace";
  const displayName = context?.user.displayName ?? "";
  const roleLabel = context?.membership.role === "admin" ? "Admin" : "Manager";

  return (
    <div className="layout">
      <aside className="sidebar">
        <Link href="/workspace" className="brand">
          <span className="brand-mark">g</span>
          <span className="brand-name">TheGather</span>
        </Link>
        <div className="wedding-switch">
          <div className="eyebrow">Your wedding</div>
          <div className="switch-title">
            <CoupleName name={weddingName} />
          </div>
        </div>
        <div className="nav-label">Workspace</div>
        <nav className="nav">
          {links.map(([icon, label, href]) => (
            <Link key={href} href={href}>
              <span className="nav-icon">{icon}</span>
              {label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="eyebrow">A little help</span>
            <strong>Here for the happy chaos</strong>
            <p>Find your way around your wedding workspace.</p>
            <a className="top-link" href="#help">
              Visit help centre ↗
            </a>
          </div>
          {context ? <div className="user-row">
            <div className="avatar">
              {displayName.slice(0, 1).toUpperCase()}
            </div>
            <div className="user-meta">
              <strong>{displayName}</strong>
              <span>{context ? roleLabel : "Admin · Demo account"}</span>
            </div>
          </div> : <Link className="top-link" href="/sign-in">Sign in</Link>}
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="mobile-brand">
            <span className="brand-mark">g</span> TheGather
          </div>
          <div className="crumb">
            <strong style={{ color: "#363934" }}>
              <CoupleName name={weddingName} />
            </strong>
          </div>
          <div className="top-actions">
            <a
              className="top-link"
              href={`/w/${context?.wedding.slug ?? "demo-wedding"}`}
            >
              ↗ View wedding site
            </a>
            {context ? <span
              className="avatar"
              style={{ width: 30, height: 30, fontSize: 11 }}
            >
              {displayName.slice(0, 1).toUpperCase()}
            </span> : null}
            {context ? <SignOutButton /> : <Link className="sign-out-button" href="/sign-in">Sign in</Link>}
          </div>
        </header>
        {children}
      </main>
      <nav className="mobile-nav">
        {links.map(([icon, label, href]) => (
          <Link href={href} key={href}>
            <span>{icon}</span>
            <span>{label.split(" ")[0]}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
