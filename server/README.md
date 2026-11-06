# Marichi Orbit — Backend

REST API for Marichi Orbit, the project management and operations platform described in
`Marichi_Labs_PRD_and_RBAC_Model.docx`. Node.js, Express 5, TypeScript, MongoDB (Mongoose 9), Zod, JWT.

## Quick start

```bash
cd server
npm install
cp .env.example .env          # then set JWT_SECRET and MFA_ENCRYPTION_KEY
npm run seed                  # permissions, 15 system roles, field policies, SoD rules (idempotent)
npm run dev                   # http://localhost:5000
```

API docs: `GET /api/v1/docs` (Swagger UI) and `GET /api/v1/openapi.json`.

### First organization and Super Admin

Set `BOOTSTRAP_ORG_NAME` and `BOOTSTRAP_ADMIN_EMAIL` in `.env` and run `npm run seed`. The script creates the
organization, an *invited* Super Admin, default project templates, and prints a single-use invitation link
(valid 72 h). Accept it with `POST /api/v1/auth/accept-invitation { token, password }`; the first login then
asks for TOTP enrolment. No password is ever hard-coded and no public endpoint can create a Super Admin.
Bootstrap is skipped when the email already exists and refuses to run in production unless
`ALLOW_PRODUCTION_BOOTSTRAP=true`.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start with reload (tsx) |
| `npm run build` / `npm start` | Compile to `dist/` and run |
| `npm run seed` | Idempotent RBAC seed (+ optional bootstrap). Never deletes data |
| `npm test` | Vitest suite on an in-memory MongoDB replica set (never touches your database) |
| `npm run typecheck` | `tsc --noEmit` |

## Environment

| Variable | Required | Notes |
| --- | --- | --- |
| `MONGO_URI` | yes | Default `mongodb://127.0.0.1:27017/marichi-orbit` |
| `JWT_SECRET` | yes in production | Server refuses to start in production without it |
| `MFA_ENCRYPTION_KEY` | recommended | AES-256-GCM key material for TOTP secrets (falls back to `JWT_SECRET`) |
| `APP_BASE_URL` | no | Used in invitation / reset links |
| `CORS_ORIGINS` | no | Comma-separated allow-list; CORS is closed when unset |
| `TRUST_PROXY` | no | `true` behind a load balancer (correct client IPs for rate limiting) |
| `AUTH_RATE_LIMIT` | no | Auth requests per 15 min per IP (default 20) |
| `UPLOAD_DIR` | no | Local attachment storage (default `./storage/uploads`) |
| `JOBS_ENABLED` | no | `false` disables the in-process scheduler |
| `EMAIL_DRIVER` | no | `log` (default, prints to console) or `smtp` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` | with `smtp` | SMTP / SendGrid relay settings |
| `SSO_GOOGLE_*`, `SSO_MICROSOFT_*` | no | See SSO below |
| `SSO_CALLBACK_BASE_URL` | no | Public base URL the IdP redirects to (default `APP_BASE_URL`, which proxies `/api/v1`) |

### Transactions

Change-request approval updates the CR, project budget, end date and tasks in one MongoDB transaction when
the server is a replica set. A standalone server (like a default local install) logs
`standalone: transactions disabled`; state changes are still guarded by conditional updates so duplicate
approvals are rejected, but multi-document atomicity is not available. For local development run a
single-node replica set:

```bash
mongod --replSet rs0 --dbpath <path>
mongosh --eval "rs.initiate()"
# MONGO_URI=mongodb://127.0.0.1:27017/marichi-orbit?replicaSet=rs0
```

## Layout

```
server/
  app.ts, server.ts, openapi.ts
  config/db.ts                 connection + withTransaction helper
  middleware/                  auth (JWT + server-side session), validate (Zod), error handler
  modules/<name>/              <name>.model.ts, .service.ts, .controller.ts, .routes.ts, .validation.ts
  scripts/seed.ts
  tests/
```

Modules: auth, users, organizations, workspaces, clients, teams, roles (RBAC/ABAC), projects, templates,
work-items, milestones, sprints, releases, comments, attachments, notifications, time-logs, timesheets,
rate-cards, finance, deliverables, change-requests, risks, issues, audit, reports, jobs.

Request flow: `requireAuth` → Zod `validate` → controller → service (calls `authorize()` / `can()` from
`modules/roles/authorization.service.ts`) → Mongoose.

## Authentication

- Email + password (bcrypt, min 12 chars), lockout after 5 failures for 15 min, rate-limited auth routes.
- Access JWT (15 min) bound to a server-side session: 12 h absolute lifetime, idle timeout from org settings
  (default 30 min), refresh-token rotation (stored as SHA-256), logout, logout-all, admin remote sign-out.
  Browser sessions use HTTP-only `orbit.access` and `orbit.refresh` cookies; tokens are not stored in browser
  localStorage. Configure `COOKIE_SECURE` and `COOKIE_SAME_SITE` for deployed environments.
  Suspending/deactivating a user is effective on the next request.
- Invitations and password resets use single-use, expiring, hashed tokens.
- TOTP 2FA (otplib) is mandatory for roles in `organization.mfaRequiredRoles`
  (default SA, OA, SEC, FN, PG, AM, PM, PD). Secrets are AES-256-GCM encrypted; 8 recovery codes stored hashed.
- Emails go through `modules/notifications/mailer.ts`. With `EMAIL_DRIVER=smtp` they are sent with nodemailer
  (works with any SMTP server or SendGrid's SMTP relay); the default `log` driver prints them to the console.
  Each notification records `emailStatus` (`logged`, `sent`, `failed`, `not_sent`). Users can switch email
  notifications off with `PATCH /users/me { emailNotifications: false }`.
- Email ownership is verified by the invitation link (accounts are invite-only) or by the SSO provider.

### SSO (Google Workspace, Microsoft Entra ID)

OIDC authorization code flow with PKCE, state and nonce, in `modules/auth/sso.service.ts`.

1. Register an OAuth client in Google Cloud or an app registration in Entra ID. Redirect URI:
   `<SSO_CALLBACK_BASE_URL>/api/v1/auth/sso/google/callback` (or `/microsoft/callback`).
2. Set `SSO_GOOGLE_CLIENT_ID/SECRET` or `SSO_MICROSOFT_TENANT_ID/CLIENT_ID/CLIENT_SECRET`.
3. The login page shows a button for each configured provider (`GET /auth/sso/providers`).

The ID token comes straight from the provider's token endpoint over TLS; issuer, audience, expiry, nonce,
Google `email_verified` and the Entra tenant are checked. Users must already exist (invited); the first SSO
sign-in activates an invited account and links the provider subject, after which the link cannot be swapped.
The callback hands the browser a one-time code (2 min) that `POST /auth/sso/exchange` trades for the normal
login response, so 2FA rules still apply.

## Authorization (PRD Part B)

- `roles.data.ts` holds the B5 permission catalogue and the B7 matrix transcribed cell-for-cell
  (`Y` = ●, `C` = ○). Every ○ cell maps to a named condition; a test fails if one is missing.
- A user's access is the union of active, unexpired role bindings (user + role + scope) that reach the
  resource: organization → workspace / client → project → work item (downward only).
- Global deny rules run first: tenant guard, external guard (internal/restricted permissions never reach
  external users), project-type filter (IN-6), write block on archived/cancelled projects, not-self on approvals,
  Restricted projects (IN-3: only direct bindings, plus Super Admin).
- Conditions: own/assigned item, shared-only, same client, client admin, team scope (Team Lead), project
  owner, CR amount limits / executive threshold, finance-team timesheets, workspace finance flag, OA delegation.
- Field security: money (contract value, budget amount) only with unrestricted `budget.view`; PM/PD see
  hours and burn %; cost rates only for SA/FN; Account Managers see bill rates; Executives see averages;
  estimates, labels, history and risk registers are internal. Applied to API responses, CSV exports and search.
- Separation of duties: self-approval blocked everywhere; SA/FN/SEC grants need a second Super Admin;
  rate cards need a second FN/SA; custom roles cannot be activated by their author; toxic combinations
  (FN + PM on a service project, client + internal role) are blocked, others flagged in the audit log.
- Not-found concealment: records the caller cannot view return **404**; visible records without the
  required action return **403**.
- `GET /api/v1/admin/explain-access` shows which binding and conditions grant a decision;
  `GET /api/v1/admin/my-permissions` gives the UI its permission list.

### Assumptions where the PRD is silent or ambiguous

1. **Auditor (AUD)** has no B7 column: granted `org.audit.view/export`, `org.settings.view`, `user.view`,
   `role.view`, `report.view.own`; project access is via separate Guest bindings. AUD bindings expire (≤ 365 days).
2. Catalogue permissions missing from B7 (`org.settings.view`, `user.view`, `user.update`, `role.view`,
   `workspace.view`, `template.manage`, `file.delete.any`, `apitoken.create`, `org.billing.manage`,
   `report.view.own`) are assigned in the supplemental rows of `roles.data.ts`, following B5/B6 descriptions.
3. CR approval limits follow the B22 proposal (AM ≤ ₹5,00,000, PG and FN ≤ ₹10,00,000, EX above
   ₹10,00,000), configurable per organization.
4. Projects always belong to a workspace; service projects also belong to exactly one client.
5. Change requests are `ChangeRequest` records, not work items, because they need their own approval flow.
6. Workspace PM bindings are not possible (PM is a project-tier role), so projects are created by SA/OA/PG/AM;
   the named project manager receives the PM binding automatically.
7. Moving to Done requires a reviewer (full `task.update`), all sub-items done and acceptance criteria
   ticked (both org-configurable). Cancelling requires `task.delete`.
8. Budget alerts use approved + submitted hours (early warning) against budget hours and value; thresholds
   default to 50/80/100 % and fire once each until the budget changes.
9. Clients see CR cost (they approve it); they do not see contract value, budget or rates.
10. Rate cards resolve per person first, then per designation; one currency per project.
11. Emails are globally unique (no tenant selector at login).

## Main endpoints (all under `/api/v1`)

| Area | Endpoints |
| --- | --- |
| Auth | `/auth/login`, `/auth/mfa/*`, `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/accept-invitation`, `/auth/me` |
| Admin / RBAC | `/admin/roles`, `/admin/role-bindings`, `/admin/permissions`, `/admin/field-policies`, `/admin/sod-rules`, `/admin/explain-access` |
| Org & people | `/organizations/current`, `/users`, `/users/invite`, `/users/invite/bulk`, `/teams`, `/workspaces`, `/clients` |
| Projects | `/projects`, `/projects/:id/members`, `/projects/:id/archive`, `/projects/:id/clone`, `/projects/:id/change-type`, `/templates` |
| Work | `/projects/:id/work-items` (+ `/bulk`, `/import`), `/work-items/:id` (+ history, activity, dependencies, move, duplicate, convert), `/work-items/my-work` |
| Planning | `/projects/:id/milestones`, `/projects/:id/sprints`, `/sprints/:id/{start,close,board,burndown}`, `/projects/:id/releases`, `/releases/:id/readiness` |
| Collaboration | `/work-items/:id/comments`, `/attachments`, `/notifications` |
| Time & finance | `/time-logs`, `/timesheets`, `/timesheets/approval-queue`, `/rate-cards`, `/projects/:id/budget`, `/finance/utilization`, `/finance/invoice-export` |
| Service governance | `/deliverables/:id/{submit,decision}`, `/projects/:id/change-requests`, `/change-requests/:id/{assess,internal-decision,client-decision}`, `/projects/:id/risks`, `/projects/:id/issues` |
| Reports | `/reports/dashboard`, `/reports/portfolio`, `/reports/workload`, `/reports/projects/:id/{summary,timeline,calendar,cumulative-flow}`, CSV exports, `/projects/:id/status-reports`, `/search` |
| Audit | `/audit-events`, `/audit-events/export` |

## Attachments

Files are stored by `multer` under `UPLOAD_DIR` with random names; the storage key is never returned.
Allowed extensions are listed in `attachment.service.ts`; max 100 MB. Downloads stream through the API after
an authorization check. For production object storage (S3 / Azure Blob), replace the disk storage in
`attachment.service.ts` with the provider SDK and keep the same authorization flow.

## Scheduled jobs

`modules/jobs/jobs.service.ts` runs once a day in-process: expire bindings, warn PMs 14 days before
contractor/client/guest access ends, suspend dormant accounts (60 days internal / 30 external), re-check
budgets, PM daily digest, and Friday timesheet reminders. Run with `JOBS_ENABLED=false` on all but one
instance if you scale horizontally.

## Not implemented / outstanding

- SCIM (P2), Slack/Teams, Git, calendar and accounting
  integrations (P1), public API tokens and webhooks (P1), groups/IdP group sync.
- Object-storage adapter for attachments.
- PDF output for status reports (JSON only), Excel import (CSV only), expenses (P2), automation rules (P2),
  AI task drafting (P2), project wiki (P1), saved views, custom per-project-type workflows (AD-3; the default
  A7.4 workflow is enforced), recurring tasks (TK-7).
- JIT temporary elevation and quarterly access-review campaigns (RB-10, P1); break-glass sessions.
- Audit log hash-chaining / WORM storage and the 2-year retention policy (records are append-only in the API
  and model hooks, but MongoDB itself does not prevent direct database edits).
- Redis-backed rate limiting and authorization caching for multi-instance deployments (in-memory today).
