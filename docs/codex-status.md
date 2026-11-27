# Codex Project Status

Last updated: 2026-11-27

This file tracks major development milestones and the current state of the Make My Marriage project. Product requirements and architecture remain defined by the source documents in this folder and the repository guidance in `AGENTS.md`.

## Current state

- The project has a modular Next.js App Router foundation using TypeScript and the Node.js runtime.
- A responsive wedding workspace shell and an Admin dashboard are in place. The dashboard follows the connected Stitch design direction and uses the Gather name selected for the product.
- Dashboard metrics, event schedule, RSVP summary, team, expenses, and album preview are demo content. They are not backed by production workflows or persisted application data.
- Local development defaults to clearly labeled demo mode. Provider boundaries exist for MongoDB, Cloudflare R2, Resend, and durable jobs; live services are not provisioned or connected by this work.
- Authentication and security primitives are part of the foundation, but end-to-end sign-in/session flows and role-scoped product operations are still future work.
- RSVP dashboard figures were corrected to be internally consistent: 124 responses (67%), 18 declined, and 44 pending out of 186 invited.
- Source formatting and TypeScript type checking were completed during the foundation/dashboard work.

## Milestones

| Date | Milestone | Details |
| --- | --- | --- |
| 2026-11-27 | Wedding platform foundation | Added the modular application structure, responsive workspace shell, demo mode, health endpoint, security primitives, provider boundaries, and a separate worker shell. See commit `ebc909d`. |
| 2026-11-27 | Admin dashboard | Refreshed the wedding workspace dashboard around the selected Gather visual direction, with overview sections for upcoming events, RSVPs, team, expenses, and albums. Content and interactions remain demo placeholders. See commit `526b1d9`. |
| 2026-11-27 | RSVP figures corrected | Updated the dashboard response figures for consistency. See commit `db9f2d6`. |

## Suggested next work

The next feature should follow the user's priority. The main implementation areas still include:

- App-owned authentication, sessions, wedding membership, and server-side Admin/Manager authorization.
- Persisted wedding operations such as events, households, invitations, and household/event RSVPs.
- Durable job handlers and worker processing with idempotency, leases, retry limits, and safe shutdown.
- Direct-to-R2 photo uploads, background validation/processing, and album lifecycle behavior.
- Transactional email through the configured provider boundary, when explicitly set up for development/deployment.
- Persisted expenses, team management, and replacing dashboard demo data with authorized application data.

## Open product details

Confirm relevant product details from the source documents before implementing affected workflows, including accepted photo formats and size limits, the exact anchor for one-month album expiry, and archive restore/export behavior. The repository guidance requires app-owned authentication with Node.js built-in cryptography; do not introduce another authentication library.

## Development note

If a build is run while the development server is active and stale `.next` chunks cause a runtime error, restart the development server before diagnosing application code. Follow `AGENTS.md` for the current local workflow and verification commands.
