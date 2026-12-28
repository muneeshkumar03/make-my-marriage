# TheGather · wedding planning foundation

A modular Next.js foundation for the wedding planning platform described in the repository PDFs. It includes a responsive Admin/Manager workspace shell, sample pages for the planning areas, public wedding pages, guest invitation access and a shared photo album, and server-side integration boundaries.

## Photo album

Open **Workspace → Photo album** to add private wedding photos. Admins can activate a one-month guest link and QR code. Copy the link when it appears. Guests can contribute without an account. See [photo album setup and rollout](docs/photo-album.md) for R2 CORS, upload limits, access rules and background processing.

## Task management

Open **Workspace → Tasks** to assign work, set priorities and deadlines, link
events, comment, and move tasks between stages. Admins and Managers can manage
tasks together. Only Admins can delete. The overview shows the next three open
deadlines. Demo mode uses read-only samples.

Live mode uses MongoDB transactions. Apply the declared indexes to the reviewed
database with `npm run db:indexes`. See the [task API and design](docs/task-management.md)
for permissions, version checks, filters and rollout details.

## Start locally

Requirements: Node.js 20.9 or newer and npm.

```sh
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The app starts in **demo mode** by default and uses clearly labeled sample content. No production credentials or MongoDB instance are needed. The dashboard is at `/workspace`; guest-facing samples are `/w/uma-muneesh`, `/i/demo-invitation`, and `/album/demo-album`.

To run the worker shell separately:

```sh
npm run worker
```

The demo worker logs its mode and waits for shutdown signals without claiming jobs. In live mode, the worker handles queued Admin/Manager invitation and password-reset emails when the email mode and token-encryption key are configured. With R2 configured it also handles photo processing and deletion independently of email settings.

## Project map

- `src/app`: App Router pages, public route shells, and `/api/health`.
- `src/modules`: feature boundaries for auth, weddings, events, guests, invitations, RSVPs, expenses, albums, photos, jobs, and email.
- `src/infrastructure`: MongoDB connection/index/repository boundaries and R2 adapter setup.
- `src/worker`: separate graceful worker entry point.
- `render.yaml`: Render web and worker service definitions.

The main MongoDB collection names and a first-pass index initializer match the database structure PDF. Run `npm run db:indexes` as an explicit operation after reviewing existing data; indexes are not created automatically at app startup.

## Integration status

- **Working locally:** Next.js pages, responsive workspace and public wedding website shells, sample content, health endpoint, Admin/Manager email-password sign-in and sign-out, database-backed revocable sessions, workspace membership checks, Manager invitation setup workflows, persisted wedding event create/read/update/cancel, household and named-guest management, public display of published events, and password/token primitives using Node.js `crypto`.
- **Photo storage:** Private R2 uploads, signed reads, Sharp processing, album sharing and individual photo deletion. Wedding-wide retention jobs remain pending.
- **Not implemented:** Signed-in password change, multi-session management, guest session cookies and RSVP submission, persisted wedding settings and expenses, and additional email templates. Login and reset rate limits are process-local and need a shared store before horizontal scaling. Demo mode continues to show sample events and guest records and does not persist changes.

### Authentication form privacy

Sign-in, registration, invitation acceptance and password recovery use the
shared `AuthForm` component. It sets an explicit POST action in the initial
HTML and keeps the form inactive until JavaScript can submit JSON. Use the
same component for new credential forms to avoid browser GET submissions.

The sign-in page redirects URLs containing `email` or `password` query
parameters to `/sign-in` and uses a no-referrer policy. This redirect cannot
erase previously recorded URLs from browser history or server logs. If a
password appeared in a URL, change it and remove the affected history entries.

### Forgot password

On the sign-in page, select **Forgot password?** and enter the account email. The response is the same for known and unknown accounts. An active account receives a one-use link that expires after 30 minutes. Setting a new password (at least 12 characters) revokes all existing sessions.

Use live MongoDB mode and the same email and encryption configuration as invitations. Restart any running services after changing environment settings. For local testing, use `EMAIL_DELIVERY_MODE=local` and open [the local inbox](http://127.0.0.1:8025). For real delivery, configure Resend and an authorized sender. Resend's `onboarding@resend.dev` is limited to the account owner's address until a sender domain is verified. No email is sent in demo mode.

For a missing reset email, filter private runtime logs for `forgot_password`.
A 202 response has one final `outcome`. The first unmatched lookup returns
`no_active_user`, `no_active_membership`, or `no_active_wedding`.
`queued` means MongoDB committed the token, delivery and worker job. Check
the server logs for delivery progress. A 503 logs `configuration_unavailable`
with readiness flags or `queue_failed` for a queue operation error.
Keep these logs private because they indicate account eligibility.

### First Admin setup

Visitors can also create an Admin account and a new wedding workspace at
[/register](/register) when live mode and MongoDB are configured. Admins can
invite additional Admins and Managers from Settings. See
[registration requirements](docs/registration-requirements.md) for the updated
access rules and remaining verification work.

Local development defaults to demo mode, where `/workspace` is available with sample data and sign-in is intentionally disabled. To use database-backed sign-in, configure `MONGODB_URI` in `.env.local`, set `DEMO_MODE=false`, review the target database, then run:

```sh
npm run db:indexes
npm run bootstrap:admin
```

The interactive bootstrap runs only against an empty account/workspace database. It creates the initial wedding workspace and two Admin accounts; password input is hidden. It does not create public registration. After setup, open `/sign-in`. Never add real passwords or provider credentials to `.env.example` or source control.

Registration requires the unique index on normalized account emails. If duplicate
accounts may already exist, first review the read-only audit with
`npm run db:audit-accounts`. Reconcile any reported accounts and their workspace
memberships manually before running `npm run db:indexes` against the reviewed
database. Neither command deletes or merges accounts. Restart the web app after
updating the code.

Login and invitation throttling are process-local in this first pass. Use a shared rate-limit store before scaling the web app to multiple instances.

For registration HTTP 503 errors, filter private runtime logs for `registration`.
The `database_selected` entry shows the MongoDB database, configuration source
and SRV cluster hostname. Compare these with the intended production target.
If `databaseSelected` is false on a failure, only the configured name is known.
Unusual names are redacted. Check `databaseWhitespace` for accidental spaces.
Check `outcome` for `demo_mode`, `missing_unique_email_index` or `failed`.
For failures, use `stage`, `errorType` and any numeric `mongoCode` to diagnose the
operation. If `commitConfirmed` is true, sign in with the account already created.
A false value means the server could not confirm the commit.

### Manager invitations

An Admin can invite a family member from **Settings → People & access**. The invitee receives a one-time setup link that expires after seven days. A pending invitation can be resent or revoked; activated Manager access can be revoked or restored. Setup links are hashed in `authTokens`; their encrypted outbox payload is decrypted by the server-side delivery handler. The raw token is never returned by the Admin API.

For Resend delivery, configure the production settings below. Generate a stable
32-byte base64 encryption key with `openssl rand -base64 32` if none exists.
Keep the same key while any jobs are pending.

For local testing without a verified domain, set `EMAIL_DELIVERY_MODE=local`, `APP_BASE_URL=http://localhost:3000`, and `DEMO_MODE=false` in `.env.local`. Keep the same encryption key and MongoDB configuration. Start `npm run dev` and `npm run worker` in separate terminals, then open [the local inbox](http://127.0.0.1:8025). The worker captures due invitations locally and marks them as captured. It sends no external email. Links work on this computer while the worker is running. The inbox is held in memory and clears when the worker stops, so use **Resend** to create a new link if needed. Use a dedicated development database because the worker claims queued jobs in its configured database. Local capture is disabled in production and requires a loopback app URL. Set `EMAIL_DELIVERY_MODE=resend` when ready for verified delivery.

### Wedding events

Admins and Managers can create, edit, and publish wedding events from **Workspace → Events** when live MongoDB mode is enabled. Drafts stay private to the planning workspace; published events appear in the public itinerary. Events use the wedding's IANA time zone and are stored as UTC dates. Admins can cancel an event; cancellation retains the record and removes it from the public itinerary. The default demo mode uses sample events and disables event writes.

### Households and guests

Admins and Managers can create and search households, record private contact details and planning notes, add named guests, and edit or deactivate guest records from **Workspace → Guests & RSVPs** when live MongoDB mode is enabled. Admins can deactivate households. Deactivation retains records and related invitation/RSVP history. Guest emails, phone numbers, and notes are returned only to authorized workspace members; no guest contact fields are exposed on public routes. In **Guests & RSVPs → Invite households**, select published events for active households with an email address. Review recipients before sending. Demo mode keeps the preview only.

Each household request queues one email and creates or updates one invitation per selected event. New RSVP records start pending. Sending again replaces link access for the selected events, preserves existing responses and leaves other events unchanged. Check `emailDeliveries` for template `event_invitation`. A queued message has not yet been accepted by the provider. The web app attempts Resend delivery after commit. Local capture and backlog processing use the updated worker.

Guests open a private read-only link without an account. The page posts the URL fragment to the guest endpoint and checks the household, recipient, wedding and published event scope on each load. Anyone with the link can read the invitation, so keep it private. Links have no automatic expiry. Guests should reply to the host directly until online RSVP submission is available.

`GET /api/health` reports demo mode as healthy with MongoDB marked `demo`. In live mode it pings MongoDB and returns `503` if MongoDB is unavailable. This reports web readiness; it does not claim the worker or other providers are healthy.

## Environment and deployment

Copy `.env.example` to `.env.local` if you want to configure local services. Keep all provider keys server-side; do not add them to `NEXT_PUBLIC_*` variables. The example contains placeholders only. `render.yaml` defaults both services to demo mode; configure private Render environment values before using real services.

### Vercel production

In **Project → Settings → Environment Variables**, add the following for the
**Production** environment.

| Variable | Value |
| --- | --- |
| `DEMO_MODE` | `false` |
| `MONGODB_URI` | Your private MongoDB connection string |
| `MONGODB_DATABASE` | The intended database name |
| `APP_BASE_URL` | Your custom domain with `https://` |

For photo albums add `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` as server-only variables. Run the separate worker for unattended backlog processing.

Redeploy to production after changing variables. Check `/api/health` for
`mode: live` and `dependencies.mongodb: connected`, then open `/sign-in`.
Ensure MongoDB Atlas permits connections from your deployment and the database
user has the required access. Review the target database and run
`npm run db:indexes` against it before registering accounts. If existing
duplicates are possible, run `npm run db:audit-accounts` first.

Invitation and password-reset email also require `AUTH_TOKEN_ENCRYPTION_KEY`,
`EMAIL_DELIVERY_MODE=resend`, `RESEND_API_KEY`, and `EMAIL_FROM` with an
authorized sender. Keep these values private.

After MongoDB commits a new Admin, Manager or household invitation, resend or password
reset, Next.js `after()` attempts Resend delivery for that specific job.
No separate worker or cron is needed for the first attempt. Up to two short
retries run within the function budget. The worker and web app share MongoDB
leases and provider idempotency keys. A 202 indicates queueing, and `accepted`
means provider acceptance. Check `job_completed`, `job_retry_scheduled`,
`job_failed` or `email_dispatch_unavailable` in private logs.

For older jobs, interrupted callbacks or remaining retries, run `npm run worker`
with matching production settings on a long-running service. Without it, use
**Resend invite** for an existing pending member or request a fresh password
reset. The deployment itself does not send older jobs. Local inbox mode still
requires its worker.

The product documents conflict on auth library use: the architecture proposal says Better Auth, while the database/API documents say application-managed auth without a third-party auth library. The project instruction resolves this scaffold in favor of application-owned auth. The PRD leaves several release behaviors open; those flows remain unimplemented. The public wedding website follows the connected Stitch guest-site design direction, adapted to the selected TheGather brand. It uses demo wedding content; guest invitation and album access use separate private links. Online RSVP submission remains pending.
