# Photo album

## Using the album

1. In live mode, open **Workspace → Photo album**. Admins and Managers can add private photos before activation. The dashboard counts ready photos.
2. Choose up to ten JPEG, PNG or WebP files at once. Each file must be at most 10 MiB and 48 megapixels. Use still images. Convert HEIC before uploading. The browser uploads sequentially. Acceptance means processing has been queued.
3. An Admin selects **Activate album** when ready. All ready photos become accessible to anyone with the guest link, including people it is forwarded to. New verified photos appear automatically. There is no manual approval step.
4. Copy the link or capture the QR code before leaving. The server stores only a token hash. If lost, **Replace link & QR** invalidates the old link. **Pause guest uploads** preserves viewing. **Stop sharing** blocks guest access. Reopening issues a new token with the original deadline.
5. Admins and Managers can retry failures or permanently remove individual photos. Removal immediately hides the photo. Storage deletion runs asynchronously. A failed deletion can be retried.

Guest access lasts one UTC calendar month from activation, clamped to the final day of a shorter month. The UI displays the deadline in the viewer's local time. Expiry closes guest access without deleting files or ending team access. There is no automatic renewal, wedding-wide archive/export or retention deletion in this feature. The format limits and activation rule are initial product choices.

## Configuration and rollout

- Install with `npm ci` on Node 20.9+ with native optional packages for Sharp. Use `DEMO_MODE=false`, a transaction-capable MongoDB deployment and the intended `MONGODB_URI` and `MONGODB_DATABASE`. Review the target, then run `npm run db:indexes`. This includes unique wedding and token indexes for albums, original-key uniqueness, gallery pagination and queue indexes.
- Keep R2 private. Configure server-only `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` on the web app and any worker. The keys are S3 credentials scoped to object read/write. No public URL is required. Local and Production credentials currently target the same bucket. For isolated staging, use a separate bucket and database. Never point a development worker at production jobs.
- Allow the actual browser origins in bucket CORS. The current setup covers https://www.thegather.in, https://thegather.in and http://localhost:3000. Allow PUT with Content-Type and Content-MD5 and GET/HEAD for reads. A different port, preview hostname or 127.0.0.1 requires its own origin. See [R2 S3 compatibility](https://developers.cloudflare.com/r2/api/s3/api/).
- Redeploy Vercel after installing dependencies and setting Production variables. Restart local services after environment changes. Demo mode has a sample gallery only. Open links from the intended host because the QR uses the current origin.
- Next.js after() attempts each new due job after the response. Each authenticated gallery refresh can also resume one due photo job for that album. For unattended retries, delayed deletions and abandoned upload cleanup, run `npm run worker` continuously on a separate service. The worker checks photo and email jobs independently.
- Monitor R2 storage and requests, MongoDB job state, and failed photos. The 25,000-slot limit includes pending and failed uploads until successfully deleted. It is not a storage budget. Shared rate limiting, capacity testing and automated storage reconciliation remain open.

## API and storage

The application uses same-origin JSON POST requests to `/api/v1/album` with an `action` field. This consolidates the PDF's proposed endpoints and keeps guest tokens out of paths and query strings. The guest route is `/album/shared#<token>`. The client sends the fragment in the JSON body. Without a token, the server derives the wedding and role from the active session. An invalid token never falls back to staff access. Never log request bodies or signed URLs.

| Action | Input and result |
| --- | --- |
| list | Optional cursor. Returns 24 items at most, next cursor, total, sharing state and signed thumbnails. Guests see ready items only. |
| view | Photo id. Returns a signed display URL for a ready photo. |
| upload | Size in bytes, MIME type, base64 SHA-256 checksum and contentMD5. Returns a photo id and signed PUT URL. |
| complete | Photo id. Checks R2 metadata and transactionally queues processing. HTTP 202 indicates acceptance. |
| activate, rotate, disable, uploads | Admin only. The uploads action takes a boolean enabled. Activation and rotation return the new token once. |
| retry, delete | Staff only. Photo id. Queues a job and records the action in auditEvents. |

The API checks the network rate before reading JSON and caps the incoming stream at 4,096 bytes even without Content-Length. In each 15-minute window, one user or anonymous browser can request 100 uploads per album. The higher network ceilings are 2,000 uploads and 6,000 total requests per IP. The HTTP-only guest session cookie is for throttling only. Clearing cookies can reset the browser quota. Limits are process-local.

Gallery refreshes time out after 20 seconds. Network errors, HTTP 408, 429 and server failures retry after 4 seconds, doubling up to 60 seconds. Successful reads restore normal polling. Access denial clears the gallery.

MongoDB stores albums, photos and jobs. Originals go directly to R2. The PUT signature binds the content length, content type and Content-MD5. Signed URLs last at most five minutes and guest signatures are capped at expiry. A URL already issued can remain usable until its deadline after rotation or disabling access. Deletion waits until the upload URL has expired plus a short grace period. Uncompleted intents become eligible for cleanup one hour after URL expiry.

The worker checks SHA-256, file signature, decoded type and dimensions. Sharp applies orientation and generates metadata-stripped WebP thumbnails and display images with maximum edges of 480 and 2048 pixels. Original metadata may still exist in private originals. Only successful derivatives are served. Deterministic keys, conditional photo transitions, unique job IDs and fenced 150-second leases allow recovery. Processing attempts are bounded at three per job. Retries are scheduled after 15 and 30 seconds.

## Release verification

Use a dedicated wedding and a non-personal image. Check a private upload and both derivatives, then activate sharing and open the QR in a signed-out browser. Verify guest upload, view-only mode, link rotation, cross-wedding isolation and expired access. Confirm removal hides the item and eventually removes all three objects. Verify the worker recovers interrupted uploads and jobs. These live checks are pending.
