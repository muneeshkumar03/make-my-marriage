# Registration and team access

## Requirements amendment

This amendment updates the initial two Admin bootstrap requirement in the
product documents. The original PDFs remain the source for other requirements.

* A visitor can create an Admin account and a new wedding workspace together.
  Registration collects the account name, email, password, wedding name, date,
  location, time zone and currency. The creator receives Admin access only to
  the newly created workspace.
* An active Admin can invite another Admin or a Manager to the same workspace.
  Invitations use expiring, one-time setup links sent through the shared email queue.
  Resend delivery starts after the request commits. The worker handles backlog and later retries.
  An invitation does not grant access until it is accepted.
* Guests use household invitation links without accounts. Household invitations create pending RSVP records. Guest response submission remains future work.
* Existing bootstrap accounts and workspaces remain valid. The bootstrap CLI
  remains available for initial setup of an empty database.
* Registration currently creates an active account without email verification.
  Email ownership verification and shared rate limiting are follow-up work
  before opening registration broadly.
* Account emails are unique after trimming and lowercasing, across all account
  statuses. Registration and invitation acceptance require the full unique
  MongoDB index on `users.emailNormalized` to prevent concurrent duplicates.
  Existing duplicate accounts must be reviewed manually before creating the
  index. The application does not merge or delete accounts automatically.

## Design reference

The migrated Indian Wedding Coordination Platform project in Google Stitch
contains Welcome, Create Admin Account, Set Up Your Wedding, Invite Your Team,
Invitation Acceptance and Team Management screens for desktop and mobile.
The app uses the TheGather visual palette and responsive forms from this direction.
