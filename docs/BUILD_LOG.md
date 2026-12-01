# Build log

## 2026-11-28 — Sign-in diagnosis, assets and student records
- Sign-in API now validates required environment configuration and returns distinct safe error codes for missing configuration, database availability, invalid credentials/rate limiting and session creation.
- Added `/api/health/ready`; it attempts the MongoDB connection and reports only configuration presence/validity, never secret values.
- Added shared `BrandLogo` component loading `/assets/logo.png` with a fallback icon.
- Created `public/assets/` with README instructions for logo and future ID-card template assets.
- Added manual student registration UI/API, unique registration-code validation, student directory links and Student 360 profile with identifiers, enrolments and available fee-ledger history.
- No student workbook or private student data was committed.
- Remaining modules and staged Excel import are still open; route presence alone is not considered completion.

## 2026-11-28 — Protected online first-admin bootstrap
- Added `POST /api/auth/bootstrap` so the owner can create the first Super Admin without a local checkout or shell access.
- Reads initial account details and a separate bearer token from temporary server environment variables; never accepts a password in the request body.
- Refuses unauthenticated requests and refuses creation once any Super Admin exists; password is hashed with bcrypt.
- CLI bootstrap minimum password length aligned to 8 characters for temporary initial credentials.
- Remove all four `SUPER_ADMIN_*` variables and redeploy immediately after successful bootstrap. No account reset or overwrite is possible.

## 2026-11-28 — Repairable protected Super Admin bootstrap and diagnostics
- Updated the protected bootstrap route to expose a bearer-token-protected, non-secret account diagnostic (database connection, configured account existence, role, status and Super Admin count).
- Bootstrap now creates the configured account or repairs that exact configured email by refreshing its bcrypt hash, promoting it to SUPER_ADMIN and reactivating it.
- It refuses to overwrite a different existing Super Admin. This permits recovery from an earlier setup attempt without granting an unrestricted account-reset endpoint.
- Requires deployment redeploy after code/environment changes; remove all temporary bootstrap variables immediately after successful setup.
