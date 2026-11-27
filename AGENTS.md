# Repository guidance

## Project status tracking

- Maintain `docs/codex-status.md` as the concise, current record of completed major features, current implementation state, and remaining work.
- After completing a major feature or milestone, update that file with the date, what changed, and any important limitations or follow-up work. Keep entries factual and distinguish demo UI from implemented workflows.
- Preserve prior milestone history when updating the status file; do not rewrite or remove the product source documents in `docs/`.

## Product and architecture

- Read `README.md` and the relevant PDFs in `docs/` before changing product behavior. Keep those source documents intact.
- Build a modular Next.js App Router application on the Node.js runtime, using TypeScript.
- Keep feature logic in `src/modules/`, route handling in `src/app/`, shared providers and persistence in `src/infrastructure/`, and the separate worker entry point in `src/worker/`.
- MongoDB stores application records, photo metadata, and durable jobs. Cloudflare R2 stores photo bytes. Resend is for transactional email. Keep provider credentials server-side and out of `NEXT_PUBLIC_*` values.
- The bride and groom are Admins; family members are Managers; guests have no accounts. Every private read/write must be authorized server-side and scoped to the wedding. Guest invitation access is household-scoped and limited to invited events; RSVPs are per household and event.
- The app owns email/password authentication. Do not add Better Auth, another authentication library, or a hosted authentication provider. Use Node.js built-in cryptography for password derivation and random tokens; store only token hashes where the data model requires them.
- Photos should be uploaded directly to R2 using short-lived signed URLs, validated and processed in the background, and shown only after processing succeeds. Queue work must be idempotent, leased, bounded by retry limits, and safe during worker shutdown.
- The public album lasts one month. Album expiry closes public access; it does not itself delete wedding data or photos. Follow the documented retain/archive/delete lifecycle.

## Implementation expectations

- Treat the current UI and provider boundaries as a foundation. Clearly label demo content and placeholder interactions; do not present mocks as completed workflows or live integrations.
- Preserve the existing responsive visual shell and guest-friendly design unless a supplied design reference calls for a change. There is no exported Stitch UI code in this repository.
- Validate inputs at application boundaries. Do not rely on TypeScript types or client-side checks as runtime validation or authorization.
- Match persisted collection names, identifier types, field names, and enum values to the database design. Keep wedding ownership checks explicit across related records.
- Do not log passwords, raw access tokens, presigned URLs, private guest contact details, or provider secrets.
- Do not provision or connect to live third-party accounts as part of local development. Keep `.env.example` limited to safe placeholder values.
- Preserve existing user work. Do not overwrite or delete product documents, and do not commit real credentials, guest data, or wedding photos.

## Local workflow

- Install locked dependencies with `npm ci`.
- Start the web app with `npm run dev`; local mode defaults to clearly labeled demo mode.
- Start the separate worker shell with `npm run worker`. It must not claim work until handlers are implemented.
- Use `npm run typecheck` and `npm run build` to check application changes.
- Do not add or run test suites unless the user asks.
