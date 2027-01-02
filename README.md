# Clieto Fit

A responsive gym-training portal with a Next.js web app and a separately deployable REST API service, plus tenant-scoped Platform Administrator, Gym Admin/Trainer, and Member experiences. The API is the authority for authentication, permissions, and gym ownership; clients never access Prisma or the database directly.

## Local setup

Requirements: npm and a Node.js version supported by Expo, as listed in
`apps/mobile/package.json`.

The repository is an npm workspace: the web app is in `apps/web`, the Expo
mobile app is in `apps/mobile`, the existing Next.js API is in `services/api`,
and shared auth contracts are in `packages/shared`.

1. Copy `.env.example` to `.env`. Set `SUPABASE_URL` to your Supabase PostgreSQL connection string, a random `SESSION_SECRET` of at least 32 characters, and `SEED_PLATFORM_ADMIN_EMAIL`, `SEED_PLATFORM_ADMIN_NAME`, and `SEED_PLATFORM_ADMIN_PASSWORD` (at least 12 characters). Configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (a sender verified in Resend), and `APP_URL` for Gym Admin and member welcome emails. Keep `.env` private.
2. From the project directory, run:

   ```powershell
   npm install
   npm run db:generate
   npm run db:deploy
   npm run db:seed
   ```

3. Start both the web app and API together:

   ```powershell
   npm run dev
   ```

   The web app runs at `http://localhost:3000` and the API at `http://localhost:3001`. Start `npm run dev:api` in one terminal first, then `npm run dev:web` in a second terminal; the web app requires the API to be ready. Alternatively, `npm run dev` starts both services together.

4. Visit `http://localhost:3000/login` and sign in with the Platform Administrator seed account; it opens the **Platform Management Console** at `/platform-admin`.
5. Create a gym in **Gyms & accounts**, then create its Admin account. Admins can add members, assign fees, and manage gym operations.

`npm run db:deploy` applies the committed PostgreSQL migrations; `npm run db:seed` is safe to repeat and sets the account password to the current environment value. Use a Supabase direct or session-pooler connection for migrations; transaction-pooler connections are not suitable for Prisma Migrate. Logo uploads are stored privately under `storage/logos`, which is excluded from Git.

## Mobile app

The separate Android and iOS Expo / React Native project is in [`apps/mobile`](./apps/mobile/README.md). Configure `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` for the device or simulator, then run `npm run dev:mobile` from the repository root to start Expo on the LAN and generate an Expo Go QR code. The app uses the existing API and stores mobile bearer sessions with Expo SecureStore.

## Installable web app

The web portal exposes a Web App Manifest and install icons and registers a network-only service worker. From `/login`, choose **Install app** when your browser offers it. On iPhone/iPad, use Safari's **Share → Add to Home Screen**. Authenticated pages and API responses are deliberately not cached; an internet connection is still required.

## Portals and capabilities

- **Platform Administrator:** use the Platform Management Console and Platform Overview to create and suspend gyms and gym accounts, create additional `PLATFORM_ADMIN` accounts without assigning them to a gym, configure allow-listed platform settings, review an audit trail for platform mutations, and manage support tickets from every gym. Platform Administrator temporary passwords must be shared securely out of band; the last active Platform Administrator cannot be suspended or deleted.
- **Admin / Trainer:** manage members and fee assignments, training and diet plans, daily attendance, fee structures, manual payment records, offers, equipment, gym timezone, and a validated gym logo; submit and track their own support tickets.
- **Member:** view only their assigned plans, own attendance and payment history, assigned fee, enabled/in-date gym offers, and gym equipment; check in once per local gym day; update their own name and password; submit and track their own support tickets.
- On first sign-in, every member completes a six-step profile wizard: Personal Information, Address Information, Emergency Contact, Health & Medical, Fitness Profile, and Fitness Goals. Each step saves independently, optional sections can be skipped, and progress resumes on the next login; the portal opens after all six steps are visited. First name, date of birth, and mobile number are required, and existing account details are prefilled. BMI is calculated from height and current weight.
- Health details are restricted to the member and Gym Admin accounts in that member's gym; Platform Administrators cannot read them. Access by gym staff is audit logged. The form records PAR-Q+ completion and follow-up status without reproducing the official questionnaire; use the licensed questionnaire for the screening itself. Local profile photos use `MEMBER_PHOTO_STORAGE_DIR`; Cloudflare Workers store them in the private `R2_MEDIA_BUCKET` R2 binding.

All data-bearing APIs enforce role, gym, and (for members) record ownership on the server. Sessions use random opaque tokens stored as HMAC digests; web sessions use HTTP-only cookies and mobile sessions use bearer tokens. Cookie-authenticated mutations check the configured web origin. Passwords are bcrypt-hashed. Admin and Platform Administrator account creation requires a 12-character minimum password; the Platform Administrator bootstrap values are supplied only through environment variables.

Gym and member accounts can save an optional contact number when created, and members can manage it in their profile. A saved number is automatically attached to support tickets; if it is missing, the ticket form requires a number and saves it to the account.

Support tickets receive a reference number and are assigned to an active Platform Administrator. Requesters choose from Account & access, Billing & payments, Attendance, Training & diet, Equipment & facilities, App/technical, and Other categories; an optional subcategory; and Low/Medium/High priority. The ticket uses the contact number saved on the account; if none is saved, the requester must provide one when submitting, and it is saved to their account for future tickets. The number is included for Platform Administrator follow-up. Requesters can describe the issue and follow its public updates. Platform Administrators can reprioritize tickets, move them through New, In Progress, On Hold, Resolved, and Closed, and record resolution notes. Ticket menu badges show the number of tickets updated since that user last opened the menu, and clear when the user opens it. Only the requester and Platform Administrators can view a ticket and its conversation.

## Explicit initial policies

- Attendance is unique per member, gym, and calendar date in the gym's configured IANA timezone. The database constraint prevents duplicate same-day check-ins even under concurrent requests.
- The payment dashboard counts active members with an active fee assignment. A member is paid for a `YYYY-MM` billing month only when the authoritative payment record is `PAID` and its amount covers the fee snapshot. Partial, refunded, overdue, and missing records count as unpaid. Members without an active fee are reported separately and excluded from paid/unpaid totals.
- Payment records are manually maintained; no payment gateway, collection, or settlement integration is included. Member reminders are in-app only.
- Offers apply to all members in a gym when enabled and within their configured date range.
- Ticket status transitions are controlled: New can move to In Progress, On Hold, or Resolved; active tickets can move between In Progress and On Hold before resolution; Resolved can be reopened or Closed; Closed is terminal. Resolution notes are required before resolving or closing.

## API outline

The standalone API service lives in `services/api`; run it with `npm run dev:api` and build it with `npm run api:build`. Interactive Swagger UI is available at `http://localhost:3001/`, with the OpenAPI document at `http://localhost:3001/openapi.json`. Its Prisma schema and migrations live under `services/api/prisma`. Browser requests use same-origin `/api/*` routes in the web app, which forward to the API origin configured by `API_INTERNAL_URL` (production: `https://api.clietofit.clietocode.com`). This keeps browser requests and session cookies on the web origin and avoids browser CORS failures. The API also allows credentialed cross-origin requests from `https://clietofit.clietocode.com` and `http://localhost:3000`; other origins receive no CORS permission. API responses are marked `no-store`. `SESSION_COOKIE_DOMAIN` is only needed if a session cookie must be shared across hostnames outside the web proxy flow.

For the Cloudflare web Worker, set the root directory to `apps/web`, the build command to `npx opennextjs-cloudflare build`, and the deploy command to `npx wrangler deploy`. Set `API_INTERNAL_URL` to the deployed API origin in the web app's Cloudflare environment.

The API also has a Cloudflare build configuration. Set its project root directory to `services/api`, build command to `npm run build:cloudflare`, and deploy command to `npm run deploy:cloudflare`. Create the private R2 bucket with `npx wrangler r2 bucket create clietofit-media` and keep the `R2_MEDIA_BUCKET` binding configured in `services/api/wrangler.jsonc`. Gym logos use `{gym-code}/{original-filename}`; admin, trainer, and member profile images use `{gym-code}/admin_profile/{original-filename}`, `{gym-code}/trainer_profile/{original-filename}`, and `{gym-code}/member_profile/{original-filename}`. R2 creates these prefixes implicitly when the first image is uploaded. Images are served through authenticated API routes, not public bucket URLs. No R2 credentials or settings belong in the mobile app's public environment. For production database access, create a Cloudflare Hyperdrive configuration for Supabase and bind it as `HYPERDRIVE` in `services/api/wrangler.jsonc`; keep the connection credentials inside Hyperdrive and never put them in Wrangler configuration or source control. The API uses that binding in Cloudflare Workers and uses local `SUPABASE_URL` for development and Prisma migrations. Set `SESSION_SECRET` as a Worker secret with `npx wrangler secret put SESSION_SECRET`. The API uses Prisma's JavaScript engine and PostgreSQL driver adapter for Cloudflare Workers.

Image uploads accept PNG, JPG/JPEG, and WebP, require the filename extension and MIME type to match the image data, and default to a 2 MiB limit. Set `GYM_IMAGE_MAX_BYTES` to a positive byte count to change the limit. Profile images and logos remain private and are delivered by the authenticated API.

Legacy R2 keys can be migrated with the API CLI. Configure `SUPABASE_URL`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` in the local process environment; use a least-privilege R2 key and never commit these values. Generate and review a dry-run manifest first:

```powershell
npm run media:migrate --workspace=@clieto-fit/api -- --dry-run --manifest .\gym-media-migration.json
```

After reviewing the manifest and taking a database backup, apply its verified copies:

```powershell
npm run media:migrate --workspace=@clieto-fit/api -- --apply --manifest .\gym-media-migration.json
```

Roll back database references with `--rollback`; copied targets are intentionally retained. Legacy objects are never deleted by apply or rollback. Only after verifying application reads and accepting that cleanup cannot be rolled back, run `--cleanup --delete-old` explicitly:

```powershell
npm run media:migrate --workspace=@clieto-fit/api -- --cleanup --delete-old --manifest .\gym-media-migration.json
```

Existing UUID-based objects retain their stored basename because their former client filename is not recorded in the database. The migration CLI is never run automatically.

The API route wrapper emits privacy-safe `api_request_slow` logs for requests taking at least 300 ms and `api_request_error` logs for 5xx responses. These logs include only the handler name, HTTP method, status, and duration; they omit request bodies, query strings, and account identifiers. Cloudflare Worker observability is enabled in both Wrangler configurations.

For production Gym Admin and member emails, set `RESEND_API_KEY` as an API Worker secret with `npx wrangler secret put RESEND_API_KEY`, and set `RESEND_FROM_EMAIL` as a Worker variable to an address verified in Resend. The API Worker uses `APP_URL` from `services/api/wrangler.jsonc` to build the `/login` link.

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- Mobile clients can send `"client": "mobile"` to the login endpoint to receive a bearer session token; include it as `Authorization: Bearer <token>` on subsequent requests and call logout to revoke it. Keep tokens in the platform's secure storage.
- `GET /api/health` (service and database readiness)
- `GET /api/portal`
- `GET /api/records/{members|training|diets|attendance|fees|payments|offers|equipment}`
- `POST /api/records/{resource}`, `PATCH|DELETE /api/records/{resource}/{id}`
- `GET|POST|PATCH /api/platform` (Platform Administrator only)
- `GET|POST /api/tickets`, `GET /api/tickets/notifications`, `PATCH /api/tickets/{id}` (Gym Admins and members can create and comment on their own tickets; Platform Administrators can manage all tickets)
- `GET|PATCH /api/gym` (Admin only)
- `PUT|DELETE /api/branding`, `GET /api/branding/{gymId}`
- `PATCH /api/account` (the signed-in account only)

## Static QR attendance

The web portal supports gym-level static QR attendance using the existing `Attendance` records. A signed-in member can select the scanner icon on the Member home page to scan the printed gym code; the app validates the gym, requests location when required, and automatically records check-in. Camera access requires HTTPS and permission. Scanning a QR code does not check in members who open the QR directly outside the Member portal; those visits continue through the confirmation page.

To enable it:

1. Apply the new database migration with `npm run db:deploy` and deploy the API and web Workers.
2. In **Platform Administrator → Subscriptions & billing**, enable **Static QR attendance** for the gym's platform plan.
3. In the gym portal, open **Attendance QR & settings**, generate the QR code, and print it or save the print dialog as PDF. Regeneration revokes old copies. The QR image is generated locally in the browser; no QR-code service is used.
4. Configure the attendance rules and, optionally, the gym coordinates and GPS radius before enabling GPS verification. Browser geolocation requires HTTPS and member permission.

QR tokens are random 256-bit values; the database stores a SHA-256 digest and an AES-GCM-encrypted copy so authorized gym administrators can reopen and print the current code. The token is placed in the scan URL fragment (for example, `/attendance/scan#...`) so it is not sent in the HTTP request path or referrer. The encryption key is derived from `SESSION_SECRET`; after rotating that secret, regenerate the QR code. Attendance writes require authenticated sessions and UUID `Idempotency-Key` headers. Check-in validates the token, the gym's subscription entitlement, the member's gym, the latest membership subscription when one exists, daily-visit policy, and GPS data when enabled. GPS coordinates are not persisted; only the verification result, distance, and accuracy are stored. Staff manual check-in/check-out requires an active gym member, a reason, and a signed-in Gym Administrator; actions are audit logged.

Attendance endpoints include `GET|POST /api/attendance/qr`, `POST /api/attendance/qr/regenerate`, `PATCH /api/attendance/qr/status`, `POST /api/attendance/qr/validate`, `GET|PUT /api/attendance/settings`, `POST /api/attendance/check-in`, `POST /api/attendance/check-out`, `POST /api/attendance/manual`, and `GET /api/attendance/current-status`. Member history remains available at `/api/member/attendance`; direct member check-in without a QR code is disabled.

**Current scope:** the data model has no gym-branch entity, so QR codes and settings are gym-wide and GPS has one gym location. Branch overrides, attendance reports/CSV/Excel/PDF export, hourly or monthly trend charts, notification delivery, rejected-attempt analytics, and editing past attendance records are not implemented. The manual workflow can close an open visit with an audited reason but is not a general historical correction tool. Static QR codes can be copied; authentication and optional GPS reduce misuse but cannot prove physical presence.

## Subscription and billing module

The billing module has two independent domains:

- Platform-to-gym plans and subscriptions: `/api/platform/subscriptions` and `/api/platform/subscriptions/{planId}`
- Gym Admin subscription status and entitlements: `GET /api/gym/subscription`
- Gym-to-client membership plans and subscriptions: `/api/gym/membership-plans`, `/api/gym/client-subscriptions`, and `/api/gym/payments`
- Member discovery and checkout: `/api/member/subscriptions`
- Server verification and webhooks: `/api/payments/confirm` and `/api/payments/{billingLevel}/webhook/{provider}`
- Lifecycle automation: `POST /api/subscriptions/lifecycle` with `x-subscription-automation-secret`

Configure separate platform and gym gateway credentials using `PLATFORM_PAYMENT_*` and `GYM_PAYMENT_*` variables in `services/api/.env`. Never activate a subscription in response to a browser success callback. The backend verifies with `*_PAYMENT_VERIFY_URL`, validates webhook signatures, stores gateway events, and processes them idempotently.

Every mutating route validates its input, checks the configured web origin for cookie-authenticated requests, and uses the authenticated principal's role and gym rather than trusting client-supplied ownership. Image uploads are served through authenticated, tenant-checked endpoints. Local development uses `LOGO_STORAGE_DIR` and `MEMBER_PHOTO_STORAGE_DIR`; Cloudflare API deployments use the private `R2_MEDIA_BUCKET` R2 binding.

For Cloudflare requests, every database-backed API route uses a request-scoped Prisma client and closes it before returning. Do not move the Worker database client to a module-level singleton; the web app remains database-free and communicates with the API over HTTP.

## Supabase PostgreSQL

Prisma connects to Supabase PostgreSQL using `SUPABASE_URL` from the root `.env`. Run `npm run db:deploy` to create the tables in a new, empty Supabase database, then run `npm run db:seed` to create the Platform Administrator. The role migration also updates existing `SUPER_ADMIN` accounts to `PLATFORM_ADMIN`; deploy it before running the updated application. Configure `API_INTERNAL_URL` on the web app at build time, and configure `SESSION_SECRET` and `SUPABASE_URL` on the API. For custom web and API subdomains on the same domain, set `SESSION_COOKIE_DOMAIN` to their shared parent domain. Changing the provider does not transfer data from an existing SQLite database; move any data you need with a deliberate export/import and reconciliation plan. Keep Supabase credentials on the server and use a least-privilege database role.

## Verification

```powershell
npm run typecheck
npm run api:typecheck
npm run lint
npm test
npm run build
npm run api:build
npm audit
```

The focused automated tests cover gym-timezone day/month boundaries and the full-payment rule. They are not a substitute for end-to-end testing against a production deployment. The login rate limiter is process-local and intended for this local-first baseline; use a shared rate-limit store for multi-instance deployment. Production also requires HTTPS, managed secrets, durable private R2 media storage, backups, monitoring, Platform Administrator MFA, and a deployment-specific review of proxy/origin configuration and access policy.
