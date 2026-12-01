# Architecture decisions

## Confirmed owner decisions
| Concern | Decision |
|---|---|
| Framework | Next.js App Router |
| Language | TypeScript strict |
| Database | MongoDB + Mongoose |
| Files | Cloudinary |
| Initial test deployment | Vercel |
| Later deployment | Hostinger Node.js Web Hosting, not VPS |
| Git workflow | Single `main` branch |
| Initial users | Super Admin and Employee |
| Student/Guardian portal | Disabled until Super Admin enables it |
| Root route | Redirect to ERP login |
| ID-card output | JPG only |
| Reference ZIP | Study workflows/assets; do not copy the old app wholesale |

## Architecture deviation
The supplied master prompt proposed PostgreSQL/Drizzle, Redis/BullMQ and Docker. Subsequent explicit owner decisions select MongoDB/Mongoose and Hostinger Node.js Web Hosting. These later decisions supersede the draft. MongoDB does not provide PostgreSQL-style foreign keys or exclusion constraints; critical invariants need transactions, unique indexes, idempotency and reconciliation. A replica-set-capable MongoDB deployment is required before financial writes.

## Data ownership
Student is the canonical person; StudentIdentifier holds multiple codes; Enrollment represents course/term participation; FeeLedgerEntry represents an immutable financial event; Course is the course master; batches/series/schedules own timetable and roster data.

## Integrity
No invented historical values. DCPP fee remains unset. Legacy MR_No is not unique. No fuzzy-only student merges. Money is integer paise. Student/guardian portal remains disabled by default. Student documents must not be public.

## Import
Preserve raw source rows and provenance. Exact identifiers first; ambiguous/unmatched records require human review. Never fabricate course, payment mode, installment or collector.

## Hosting
Hostinger Node.js Web Hosting is not a VPS. Do not assume root, Docker, persistent local disk or arbitrary background workers. Verify runtime and Next.js support in hPanel.
