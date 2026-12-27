"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Member = {
  id: string;
  displayName: string | null;
  email: string;
  role: "admin" | "manager";
  status: "invited" | "active" | "revoked";
  createdAt: string;
  emailProvider: "local" | "resend" | null;
  emailStatus:
    | "queued"
    | "accepted"
    | "delivered"
    | "bounced"
    | "failed"
    | "cancelled"
    | null;
};

type ErrorPayload = { error?: { message?: string } };

export function ManagerMembersPanel({
  weddingId,
  role,
  demoMode,
  deliveryConfigured,
  localInbox,
}: {
  weddingId: string;
  role: "admin" | "manager" | null;
  demoMode: boolean;
  deliveryConfigured: boolean;
  localInbox: boolean;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "manager">("manager");
  const [loading, setLoading] = useState(!demoMode && role === "admin");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canInvite = !demoMode && role === "admin" && deliveryConfigured;

  const loadMembers = useCallback(async (background = false) => {
    if (demoMode || role !== "admin" || !weddingId) return;
    if (!background) setLoading(true);
    try {
      const response = await fetch(`/api/v1/weddings/${weddingId}/members`, {
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(
          payload?.error?.message ?? "Members could not be loaded.",
        );
      setMembers(payload.data.members as Member[]);
      if (!background) setError("");
    } catch (cause) {
      if (background) return;
      setError(
        cause instanceof Error ? cause.message : "Members could not be loaded.",
      );
    } finally {
      if (!background) setLoading(false);
    }
  }, [demoMode, role, weddingId]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const waiting = members.some((member) =>
    member.status === "invited" && member.emailStatus === "queued"
  );
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => {
    if (!waiting || localInbox) return;
    const timers = [3000, 12000, 30000].map((delay) =>
      window.setTimeout(() => void loadMembers(true), delay)
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [waiting, refreshKey, localInbox, loadMembers]);

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/v1/weddings/${weddingId}/members/invitations`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ displayName, email, role: inviteRole }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as ErrorPayload;
      if (!response.ok)
        throw new Error(
          payload.error?.message ?? "The invitation could not be created.",
        );
      setDisplayName("");
      setEmail("");
      setNotice(
        "Invitation created. Check the email status below.",
      );
      setRefreshKey((key) => key + 1);
      await loadMembers();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The invitation could not be created.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function memberAction(
    member: Member,
    action: "resend" | "active" | "revoked",
  ) {
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        action === "resend"
          ? `/api/v1/weddings/${weddingId}/members/${member.id}/resend`
          : `/api/v1/weddings/${weddingId}/members/${member.id}`,
        {
          method: action === "resend" ? "POST" : "PATCH",
          headers:
            action === "resend"
              ? undefined
              : { "Content-Type": "application/json" },
          body:
            action === "resend"
              ? undefined
              : JSON.stringify({ status: action }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as ErrorPayload;
      if (!response.ok)
        throw new Error(
          payload.error?.message ?? "The member could not be updated.",
        );
      setNotice(
        action === "resend"
          ? "A new setup link has been queued."
          : `Manager access ${action === "active" ? "restored" : "revoked"}.`,
      );
      setRefreshKey((key) => key + 1);
      await loadMembers();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The member could not be updated.",
      );
    }
  }

  if (!demoMode && role !== "admin") {
    return (
      <p className="manager-access-note">
        Only an Admin can invite or manage Managers.
      </p>
    );
  }

  return (
    <div className="manager-members-panel">
      {localInbox && !demoMode ? (
        <div className="manager-delivery-note" role="note">
          <strong>Local email testing</strong>
          <span>Run the worker and open the <a href="http://127.0.0.1:8025" target="_blank" rel="noreferrer">local inbox</a> to view setup links. Emails stay on this computer.</span>
        </div>
      ) : null}
      <div className="manager-invite-intro">
        <div className="manager-invite-title-row">
        <h3>Invite a team member</h3>
        <span className="manager-role-badge">Team access</span>
        </div>
        <p>
          Managers can help plan the wedding and manage guests and events. Admins
          keep control of workspace access and wedding details.
        </p>
      </div>

      {demoMode ? (
        <div className="manager-delivery-note" role="note">
          <strong>Demo workspace</strong>
          <span>Manager invitations are unavailable in demo mode. No invitation will be created or sent.</span>
        </div>
      ) : !deliveryConfigured ? (
        <div className="manager-delivery-note" role="alert">
          <strong>Email delivery is not configured</strong>
          <span>Set the stable token-encryption key, Resend API key, sender address, and app URL. Verify the sender domain before inviting team members.</span>
        </div>
      ) : null}

      <form className="manager-invite-form" onSubmit={invite}>
        <label className="auth-field">
          <span>Family member’s name</span>
          <input
            autoComplete="name"
            maxLength={100}
            onChange={(event) => setDisplayName(event.target.value)}
            required
            disabled={!canInvite || submitting}
            value={displayName}
            placeholder="e.g. Ananya Iyer"
          />
        </label>
        <label className="auth-field">
          <span>Email address</span>
          <input
            autoComplete="email"
            inputMode="email"
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            disabled={!canInvite || submitting}
            value={email}
            placeholder="family@example.com"
          />
        </label>
        <label className="auth-field"><span>Role</span>
          <select value={inviteRole} disabled={!canInvite || submitting} onChange={(event) => setInviteRole(event.target.value as "admin" | "manager")}>
            <option value="manager">Manager</option><option value="admin">Admin</option>
          </select>
        </label>
        <button className="button" disabled={!canInvite || submitting} type="submit">
          {submitting ? "Queuing invitation…" : "Send invitation"}
        </button>
      </form>

      {!demoMode && deliveryConfigured ? (
        <p className="manager-delivery-caption">
          Each setup link expires in seven days. Use Resend invite to replace a pending link.
        </p>
      ) : null}

      {error ? (
        <p className="auth-error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="auth-success" role="status">
          {notice}
        </p>
      ) : null}

      <div className="manager-list-heading">
        <h3>Workspace members</h3>
        {demoMode ? (
          <span>Live member list unavailable in demo</span>
        ) : loading ? (
          <span>Loading…</span>
        ) : (
          <span>{members.length} members</span>
        )}
      </div>
      {demoMode ? (
        <p className="manager-empty-state">
          Connect the live workspace to view and manage its Admins and Managers.
        </p>
      ) : loading ? (
        <div className="manager-loading-state" role="status">Loading workspace members…</div>
      ) : members.length ? (
        <ul className="manager-member-list">
          {members.map((member) => (
            <li key={member.id}>
              <div className="manager-member-info">
                <strong>{member.displayName ?? member.email}</strong>
                {member.displayName ? <span>{member.email}</span> : null}
                <span className={`manager-status-pill is-${member.status}`}>
                  {member.status === "invited"
                      ? "Invitation pending"
                      : member.status === "active"
                        ? member.role === "admin" ? "Admin" : "Manager"
                        : "Access revoked"}
                </span>
                {member.status === "invited" ? (
                  <span className="manager-email-state">
                    Email: {member.emailProvider === "local" && member.emailStatus === "accepted" ? "captured locally" : (member.emailStatus ?? "not queued")}
                  </span>
                ) : null}
              </div>
              {member.role === "manager" || member.status !== "active" ? (
                <div className="manager-member-actions">
                  {member.status === "invited" ||
                  (member.status === "revoked" && !member.displayName) ? (
                    <button
                      className="text-button"
                      onClick={() => void memberAction(member, "resend")}
                      disabled={!deliveryConfigured}
                      type="button"
                    >
                      Resend invite
                    </button>
                  ) : null}
                  {member.status === "invited" || member.status === "active" ? (
                    <button
                      className="text-button danger"
                      onClick={() => void memberAction(member, "revoked")}
                      type="button"
                    >
                      Revoke
                    </button>
                  ) : member.status === "revoked" && member.displayName ? (
                    <button
                      className="text-button"
                      onClick={() => void memberAction(member, "active")}
                      type="button"
                    >
                      Restore access
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="manager-empty-state">
          No other team members yet. Add a trusted family member above to share the planning.
        </p>
      )}
    </div>
  );
}
