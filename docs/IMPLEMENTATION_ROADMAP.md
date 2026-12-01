# Implementation roadmap

## Owner decisions
Next.js App Router + strict TypeScript; MongoDB/Mongoose; Cloudinary; Vercel testing then Hostinger Node.js Web Hosting; only `main`; staff Super Admin/Employee sign-in initially; student/guardian portal disabled; JPG-only ID cards. The legacy ZIP is the requirements reference. Logo and card templates will be supplied in `public/assets/`.

## Requested navigation
Dashboard, AI Copilot, Students, Pending Admissions, I-Cards, ID Card Issue, Employees, Batches & Timetable, Courses, Course Content, Subjects, Attendance, Marketing CRM, Referrals, Task Assignment, Dropouts & Movement, Reports & Analytics, Settings.

## Delivered foundation
- Next.js/TypeScript application, MongoDB connection and environment validation.
- Staff sign-in/logout and Super Admin bootstrap.
- Distinct sign-in diagnostics: missing environment configuration, database connection, invalid credentials/rate limit, and session creation.
- `/api/health/ready` checks required environment and attempts a database connection.
- BrandLogo loads `/assets/logo.png`, with fallback until owner uploads it.
- Student directory, manual student registration API/form and Student 360 read-only profile showing personal details, identifiers, enrolments and recorded fee entries.
- Course catalogue API and page; timetable grid generator and assertions.
- All requested sidebar routes exist; some are still module workspaces and are not fully operational CRUD workflows.

## Immediate deployment checklist
- [ ] Configure `MONGODB_URI` and `AUTH_SECRET` (32+ characters) in the active Vercel environment and redeploy.
- [ ] Confirm MongoDB Atlas network access permits the Vercel deployment and database user has appropriate permissions.
- [ ] Open `/api/health/ready`; require HTTP 200 and `status: ready`.
- [ ] Confirm a Super Admin account exists. If not, run one-time `npm run bootstrap:admin` with private bootstrap environment variables and remove those variables after.
- [ ] Test login with that account.

## Remaining implementation
- [ ] Staged Excel workbook import: column mapping, preview, duplicate detection, row issues, idempotent commit, payment reconciliation, resumability and rollback.
- [ ] Student profile edit, documents/photo, contact history, lifecycle and movement.
- [ ] Pending admissions workflow and I-card generation/issue/template studio.
- [ ] Employee CRUD, roles and permissions; batch CRUD, series, roster and conflict-safe scheduling.
- [ ] Subjects, chapters, content tracking, student/employee attendance and leave.
- [ ] Marketing CRM, referrals, task assignment, dropout/rejoining.
- [ ] Fee plans, receipts, discounts, reversals/refunds, expenses and day-close.
- [ ] Permission-scoped reports/exports and AI Copilot with citations and confirmed writes.
- [ ] MFA, opaque revocable sessions, audit platform, integration tests and production deployment rehearsal.

Do not use the ERP for live operations until the remaining workflows and security gates are implemented and tested. Never insert fabricated student/payment records or commit student data and secrets.
