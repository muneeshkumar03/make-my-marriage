# Codex Project Status

Last updated: 2026-12-28

This file tracks major development milestones and the current state of the Make My Marriage project. Product requirements and architecture remain defined by the source documents in this folder and the repository guidance in `AGENTS.md`.

## Current state

- [Photo albums](photo-album.md) support private team uploads, one-month guest sharing, R2 processing, moderation and dashboard counts. Album requests use bounded JSON reads, per-album visitor quotas and higher IP ceilings. Gallery refreshes retry transient failures. Live upload verification and index rollout are pending.

- [Task management](task-management.md) includes wedding-scoped APIs, list, board, My Tasks, the overview widget, comments and activity. Atlas index rollout and live role verification remain pending.

- The project has a modular Next.js App Router foundation using TypeScript and the Node.js runtime.
- A responsive wedding workspace shell and an Admin dashboard are in place. The dashboard follows the connected Stitch design direction and uses the product name TheGather.
- The wedding-specific public site at `/w/[slug]` now follows the new Stitch guest-site direction, including a hero, invitation entry point, story, itinerary, travel notes, album preview, and FAQ. It remains a static demo using sample wedding details.
- Online RSVPs are marked “Coming soon” on the dashboard and guest page. Expenses also show “Coming soon” without sample amounts or entries. The dashboard planning team remains sample content.
- Wedding events now have persisted Admin/Manager create, read, and update workflows using the configured MongoDB database. Event writes enforce the wedding's IANA time zone; Admin cancellation retains the record. Draft events stay private; published events appear in the public itinerary. The dashboard schedule reads from the same wedding-scoped collection in live mode. Demo mode continues to use labeled sample events.
- Household and named-guest records now have wedding-scoped Admin/Manager search, create, read, update, and deactivation workflows. Contact fields stay behind authenticated workspace APIs; deactivation preserves record history. Live household invitations now support event selection, email queueing and private read-only links. Online RSVP submission remains pending.
- Local development defaults to clearly labeled demo mode. Live mode uses MongoDB, Cloudflare R2, Resend and durable jobs.
- Admin/Manager email-password sign-in and sign-out use database-backed revocable sessions. Workspace pages check the active user, membership, and wedding lifecycle server-side. A controlled CLI bootstrap creates the first two Admin accounts; local demo mode remains explicitly unauthenticated. Manager invitation, acceptance, resend, revoke, and restore workflows are implemented with hashed one-time tokens and a bounded email worker. Resend delivery starts in the web app after commit. Live delivery needs verification.
- Sign-out is available in the workspace top bar at desktop and mobile sizes. The wedding name is presented as static workspace context, and the displayed couple name uses a red heart in place of the ampersand.
- Source formatting and TypeScript type checking were completed during the foundation/dashboard work.
- The current implementation passes `npm run typecheck` and `npm run build`.

- Local development can capture Manager invitation emails in a loopback inbox. The worker stores links in memory, and real delivery still requires a verified Resend domain.
- Password reset is available from sign-in in live mode. It uses short-lived one-use links, queued email delivery, and revokes existing sessions after a successful reset. Live email and MongoDB end-to-end verification remain pending.

## Milestones

| Date       | Milestone                        | Details                                                                                                                                                                                                                                                                                                                                                           |
| ---------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-27 | Wedding platform foundation      | Added the modular application structure, responsive workspace shell, demo mode, health endpoint, security primitives, provider boundaries, and a separate worker shell. See commit `ebc909d`.                                                                                                                                                                     |
| 2026-11-27 | Admin dashboard                  | Refreshed the wedding workspace dashboard around the selected TheGather visual direction, with overview sections for upcoming events, RSVPs, team, expenses, and albums. Content and interactions remain demo placeholders. See commit `526b1d9`.                                                                                                                    |
| 2026-11-27 | RSVP figures corrected           | Updated the dashboard response figures for consistency. See commit `db9f2d6`.                                                                                                                                                                                                                                                                                     |
| 2026-11-27 | Public wedding website design    | Expanded `/w/[slug]` into a responsive guest-facing wedding site based on the Stitch screen and TheGather branding. Invitation and album destinations remain demo previews; wedding details are not loaded from persisted records.                                                                                                                                   |
| 2026-11-27 | Authentication foundation        | Added Admin/Manager sign-in and sign-out, hashed opaque session tokens, secure cookie settings, workspace membership checks, an empty-database Admin bootstrap CLI, and login abuse limiting.                                                                                                                                                                     |
| 2026-11-29 | Authentication setup refinement  | Made the bootstrap and index scripts compatible with the current `tsx` module mode, and added safe, actionable bootstrap failure guidance. Database initialization remains pending until the MongoDB TLS/network issue is resolved.                                                                                                                               |
| 2026-11-29 | Workspace and couple-name polish | Moved sign-out into the responsive top bar, removed a nonfunctional wedding switcher cue and redundant breadcrumb label, and displayed the couple name with a red heart across the app.                                                                                                                                                                           |
| 2026-11-29 | Manager invitations              | Added Admin-only invitation/member APIs and Settings controls, seven-day hashed one-time setup tokens, acceptance and account setup, resend/revoke/restore actions, rate-limited invitation requests, and a bounded email worker with retry handling. Live invitation delivery is on hold until a sender domain is verified and Resend is configured; MongoDB connectivity also needs end-to-end verification. |
| 2026-11-29 | Persisted wedding events         | Added Admin/Manager event CRUD APIs and responsive workspace controls, IANA time-zone handling with UTC persistence, draft/published visibility, and Admin-only cancellation. Dashboard and public itinerary use wedding-scoped event data in live mode; demo mode remains sample-only. Live MongoDB workflows still need end-to-end verification. |
| 2026-11-29 | Household and guest management  | Replaced the sample guest list with wedding-scoped household/guest APIs and workspace UI for search, contact details, notes, add/edit, pagination, and soft deactivation. Admins deactivate households; Admins and Managers manage guest records. Invitations and RSVPs are not included. Live MongoDB workflows still need end-to-end verification. |
| 2026-12-03 | Invitation interface design    | Adapted Stitch's desktop and mobile invitation references to the existing workspace shell. Refined the Admin team invitation screen with role, delivery, and member states; added a household/event invitation preview with a review step. Guest selections are temporary, email delivery is not triggered, and guest invitation/RSVP workflows remain unimplemented. |
| 2026-12-25 | Local invitation inbox | Added opt-in local email capture for Manager setup links. Verified a queued invitation was captured and its token was valid. Inbox contents clear when the worker stops; real email delivery requires Resend configuration. |
| 2026-12-26 | Admin registration | Added public registration with wedding setup, workspace scoped Admin creation and invitations for Admins or Managers. Updated the requirements in [registration-requirements.md](registration-requirements.md). Email ownership verification remains future work. |
| 2026-12-26 | Password reset | Added the forgot-password and reset screens, rate-limited APIs, 30-minute hashed one-use tokens, encrypted email jobs, local inbox and Resend delivery, and session revocation on reset. Restart the worker to handle the new job kind. Live delivery remains dependent on provider configuration. |
| 2026-12-26 | Account email uniqueness | Registration now rejects normalized duplicate emails and requires the full unique MongoDB email index; invitation acceptance also requires it. Added a read-only account audit. Existing duplicates require manual review before index creation. |
| 2026-12-27 | Production deployment guidance | Documented Vercel production environment variables, redeployment, MongoDB readiness checks, index setup, and the separate email worker. Hosting settings and live connectivity remain unverified. |
| 2026-12-27 | Forgot password diagnostics | Added server-only lookup and queue outcomes for reset requests. Production diagnosis awaits a fresh request on the updated deployment. |
| 2026-12-27 | Registration diagnostics | Added private HTTP 503 logs for configuration, index checks, account creation and sign-in. Production cause remains unconfirmed. |
| 2026-12-27 | Registration database diagnostics | Added the selected database, configuration source and SRV hostname to private registration logs. A production request is needed to confirm the deployed target. |
| 2026-12-27 | Vercel authentication email | Added post-response sending and short retries for new Admin and Manager invitations, resends and password resets. Local capture, backlog and later retries require the separate worker. Live delivery remains unverified. |
| 2026-12-27 | Guest invitation sending | Connected the household review screen to event invitations, pending RSVPs, the email queue and private event details. Demo stays preview-only. Live delivery and link access still need verification. |
| 2026-12-28 | Task management design | Reviewed 14 Stitch exports. Defined tasks, taskComments and task activity in auditEvents, with wedding-scoped indexes and permissions. No live schema changes. |
| 2026-12-28 | Task management implementation | Added the task API, responsive list and board, assignment and priority controls, creation and edit drawer, Admin deletion, My Tasks, comments, audit history, dashboard deadlines and revocation cleanup. Demo is read-only. Live verification remains pending. |
| 2026-12-28 | Authentication form privacy | Added explicit POST actions and delayed form interaction until JavaScript is ready. Sign-in redirects credential query parameters to a clean URL. Verified the local HTML and redirect with empty parameters. Previously exposed passwords still require rotation. |
| 2026-12-28 | Cloudflare R2 photo album | Added signed direct uploads, Sharp derivatives, hashed guest links and QR codes, guest access controls, pagination, retry and deletion jobs. Demo stays read-only. Live verification remains pending. |

## Suggested next work

Manager invitations can be captured in a development inbox on loopback. A verified sender domain is still required for real delivery. Event and household/guest workflows are implemented but still need live MongoDB verification. The main implementation areas still include:

- Signed-in password change, multi-session management, and shared-store authentication rate limiting before scaling.
- Guest session exchange, invitation management and household/event RSVP submission.
- Wedding-wide retention jobs; Manager-invitation email work has bounded retries and idempotent provider keys.
- Verify R2 CORS and end-to-end uploads, deploy gallery indexes, and arrange unattended cleanup.
- Additional transactional email templates and delivery-status webhooks through the configured provider.
- Persisted expenses, team management, and replacing dashboard demo data with authorized application data.

## Open product details

Confirm relevant product details from the source documents before implementing affected workflows, including archive restore/export behavior. Review the initial 10 MiB limit, image formats and one-month activation rule before rollout. The repository guidance requires app-owned authentication with Node.js built-in cryptography; do not introduce another authentication library.

## Development note

If a build is run while the development server is active and stale `.next` chunks cause a runtime error, restart the development server before diagnosing application code. Follow `AGENTS.md` for the current local workflow and verification commands.
