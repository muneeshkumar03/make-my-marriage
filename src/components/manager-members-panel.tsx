"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Member = {
  id: string;
  displayName: string | null;
  email: string;
  role: "admin" | "manager";
  status: "invited" | "active" | "revoked";
  createdAt: string;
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
}: {
  weddingId: string;
  role: "admin" | "manager" | null;
  demoMode: boolean;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(!demoMode && role === "admin");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadMembers = useCallback(async () => {
    if (demoMode || role !== "admin" || !weddingId) return;
    setLoading(true);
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
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Members could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [demoMode, role, weddingId]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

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
          body: JSON.stringify({ displayName, email }),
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
        "Manager invitation queued. The worker will email the setup link when email delivery is configured and running.",
      );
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
      await loadMembers();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The member could not be updated.",
      );
    }
  }

  if (demoMode) {
    return (
      <div className="manager-demo-note">
        Manager invitations are unavailable in demo mode. The form becomes
        active when database-backed sign-in is configured.
      </div>
    );
  }
  if (role !== "admin") {
    return (
      <p className="manager-access-note">
        Only an Admin can invite or manage Managers.
      </p>
    );
  }

  return (
    <div className="manager-members-panel">
      <form className="manager-invite-form" onSubmit={invite}>
        <label className="auth-field">
          <span>Family member’s name</span>
          <input
            autoComplete="name"
            maxLength={100}
            onChange={(event) => setDisplayName(event.target.value)}
            required
            value={displayName}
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
            value={email}
          />
        </label>
        <button className="button" disabled={submitting} type="submit">
          {submitting ? "Queuing invitation…" : "Invite as Manager"}
        </button>
      </form>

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
        {loading ? (
          <span>Loading…</span>
        ) : (
          <span>{members.length} members</span>
        )}
      </div>
      {loading ? null : members.length ? (
        <ul className="manager-member-list">
          {members.map((member) => (
            <li key={member.id}>
              <div className="manager-member-info">
                <strong>{member.displayName ?? member.email}</strong>
                {member.displayName ? <span>{member.email}</span> : null}
                <span>
                  {member.role === "admin"
                    ? "Admin"
                    : member.status === "invited"
                      ? "Invitation pending"
                      : member.status === "active"
                        ? "Manager"
                        : "Access revoked"}
                </span>
                {member.role === "manager" && member.status === "invited" ? (
                  <span className="manager-email-state">
                    Email: {member.emailStatus ?? "not queued"}
                  </span>
                ) : null}
              </div>
              {member.role === "manager" ? (
                <div className="manager-member-actions">
                  {member.status === "invited" ||
                  (member.status === "revoked" && !member.displayName) ? (
                    <button
                      className="text-button"
                      onClick={() => void memberAction(member, "resend")}
                      type="button"
                    >
                      Resend invite
                    </button>
                  ) : null}
                  {member.status === "active" ? (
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
        <p className="manager-access-note">
          No members were found for this workspace.
        </p>
      )}
    </div>
  );
}
