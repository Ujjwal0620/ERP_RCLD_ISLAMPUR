# PROJECT CONTEXT — RCLD Islampur ERP

> **Purpose:** This file is the single source of truth for any coding agent continuing work on this repository. It describes the ACTUAL current state of the codebase (not the potentially stale `docs/` folder). Read this first before making any changes.

---

## 1. Overview

**RCLD Islampur ERP** is the internal operations system for a single computer-training institute in Islampur, West Bengal. It handles student records, courses, batches/timetable, employees/operations, fee collection, ID card generation/issuance, bulk import from Excel, photo management, dashboard analytics, and management reporting.

**Deployment target:** Hostinger (see `docs/HOSTINGER_DEPLOYMENT.md`).

**Working branch:** `main` (latest commit `ccdd448a88f70805f00b76ec2c82720698fad670`).

**Repository URL:** `https://github.com/Ujjwal0620/ERP_RCLD_ISLAMPUR.git`

---

## 2. Critical: Codebase Is TypeScript (Docs Are Stale)

The `docs/` folder (ARCHITECTURE.md, DATA_MODEL.md, etc.) describes a **JavaScript** codebase and says "Keep JavaScript; do not introduce TypeScript." **This is outdated.** The actual repository is **TypeScript**:

- All source files use `.ts` / `.tsx` extensions.
- `package.json`, `next.config.ts`, `tsconfig.json`, `jsconfig.json` confirm TypeScript + Next.js.
- The `src/models/` directory contains `.ts` Mongoose models (not `.js`).
- Route handlers are `.ts` under `src/app/api/**/route.ts`.

**Do not follow the stale "keep JavaScript" instruction.** Continue in TypeScript. When you update docs, correct them to reflect TypeScript.

---

## 3. Technology Stack (actual, verified)

| Area | Implementation |
|------|----------------|
| Web framework | Next.js 16 App Router |
| Language | TypeScript (React 19) |
| Server endpoints | Next.js Route Handlers under `src/app/api/**/route.ts` |
| Database | MongoDB (Mongoose 8) |
| Session | `jose`, signed JWT in HTTP-only cookie (`rcld_session`) |
| Password hashing | `bcryptjs` |
| File storage | Cloudinary (configured via env) |
| Validation | `zod` |
| Icons | `lucide-react` |
| Date/time (IST) | `Intl.DateTimeFormat` with `Asia/Kolkata`; helpers in `src/lib/ist-date.ts` |
| Excel import/export | `xlsx` (import), `exceljs` (styled export) |
| Styling | Tailwind-like utility classes (inline `className`) |

**Exact dependency versions:** see `package.json`.

---

## 4. Directory Layout (actual)

```
D:\RCLD PROJECT\ERP_ISlampur\
├── package.json
├── next.config.ts
├── tsconfig.json
├── jsconfig.json
├── next-env.d.ts
├── eslint.config.mjs
├── .env                      (MONGODB_URI, AUTH_SECRET, Cloudinary, SUPER_ADMIN_*)
├── .gitignore
├── README.md
├── PROJECT_CONTEXT.md        (this file — create/update as project evolves)
├── docs/                     (stale — describes JS; verify against actual code)
│   ├── ARCHITECTURE.md
│   ├── DEVELOPER_GUIDE.md
│   ├── DATA_MODEL.md
│   ├── ACCESS_CONTROL.md
│   ├── ERP_COMPLETENESS_AUDIT.md
│   ├── OPERATIONS_RUNBOOK.md
│   ├── SDLC.md
│   ├── UI_UX_GUIDE.md
│   ├── BUILD_LOG.md
│   ├── COMMAND_CATALOG.md
│   ├── DATA_IMPORT_SPEC.md
│   ├── DECISIONS.md
│   ├── HOSTINGER_DEPLOYMENT.md
│   ├── IMPLEMENTATION_ROADMAP.md
│   ├── MULTI_SEMESTER_IMPORT_DESIGN.md
│   ├── RESTORE_POINTS.md
│   ├── SECURITY_BASELINE.md
│   └── ZIP_PAGE_INVENTORY.md
├── src/
│   ├── middleware.ts
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   ├── dashboard/
│   │   │   ├── layout.tsx      (sidebar shell, nav groups, auth redirect)
│   │   │   ├── page.tsx        (dashboard command center)
│   │   │   ├── logout-button.tsx
│   │   │   └── ...
│   │   └── api/
│   │       ├── auth/
│   │       │   ├── login/route.ts
│   │       │   ├── me/route.ts
│   │       │   └── bootstrap/route.ts   (SUPER_ADMIN setup, bearer-token protected)
│   │       ├── students/route.ts        (GET list, POST create)
│   │       ├── admin/fees/route.ts      (POST record fee payment)
│   │       ├── dashboard/route.ts       (GET KPIs + recent admissions)
│   │       ├── health/route.ts          (GET DB connectivity)
│   │       └── health/ready/route.ts    (GET env + DB readiness)
│   ├── lib/
│   │   ├── auth.ts             (getCurrentUser, requirePermission, createSession, session helpers)
│   │   ├── db.ts               (connectToDatabase, Mongoose connection)
│   │   ├── env.ts              (getEnv — validates MONGODB_URI + AUTH_SECRET)
│   │   ├── format.ts           (formatINR, formatNumber)
│   │   ├── ist-date.ts         (IST date keys, start/end of day/month/year, financial year)
│   │   ├── student-date.ts     (parse/format student dates, DMY)
│   │   ├── student-write-data.ts (pickStudentWriteData — field normalization for student create)
│   │   ├── student-photo.ts    (studentPhotoUrl)
│   │   ├── student-sort.ts     (studentIdCardSortPipeline)
│   │   ├── student-upload.ts   (photo upload helpers)
│   │   ├── timetable.ts        (generateWeeklyGrid — 7 days × 10 hours, A/B/S theory/lab slots)
│   │   ├── id-card-engine.ts   (renderIdCard — canvas drawing, templates, accents)
│   │   ├── id-card-data.ts     (normalizeStudentRecord, toIdCardStudent, search filters, STUDENT_LIST_FIELDS)
│   │   ├── id-card-issue-query.ts (queryIdCardIssues — issued/pending pagination + counts)
│   │   ├── ensure-indexes.ts   (ensureCanonicalIndexes)
│   │   ├── fees/
│   │   │   ├── fee-ledger.ts   (buildFeePaymentFields, calculateLateFine, normalizeFeePayment, normalizePaymentMode, sumOtherFees)
│   │   │   ├── institute-fees.ts
│   │   │   ├── student-fee-ledger.ts
│   │   │   └── student-fee-summary.ts
│   │   ├── import/
│   │   │   ├── canonical.ts       (normalizeStCode, parseSafeDate)
│   │   │   ├── canonical-rows.ts  (normalizeMrNo)
│   │   │   ├── fee-aggregate.ts   (recalculateStudentFees)
│   │   │   ├── import-field-guard.ts
│   │   │   ├── photo-name.ts
│   │   │   ├── student-import.ts
│   │   │   └── workbook.ts
│   │   ├── export/
│   │   │   ├── dashboard-export.ts
│   │   │   └── export-labels.ts
│   │   └── student-import/
│   │       ├── course-fee-rules.ts
│   │       └── fee-allocation.ts
│   ├── models/                 (Mongoose models — all .ts)
│   │   ├── Student.ts
│   │   ├── User.ts
│   │   ├── Course.ts
│   │   ├── Batch.ts
│   │   ├── FeePayment.ts
│   │   ├── FeeLedgerEntry.ts
│   │   ├── CourseContent.ts
│   │   ├── Enrollment.ts
│   │   ├── FeeCharge.ts
│   │   ├── FeeSettings.ts
│   │   ├── FeeWaiver.ts
│   │   ├── IdCardCounter.ts
│   │   ├── IdCardIssue.ts
│   │   ├── IdCardTemplate.ts
│   │   ├── ImportConflict.ts
│   │   ├── ImportJob.ts
│   │   ├── ImportLog.ts
│   │   ├── ImportRow.ts
│   │   ├── ImportSession.ts
│   │   ├── LoginAttempt.ts
│   │   ├── StudentEnrollment.ts
│   │   ├── StudentFee.ts
│   │   ├── StudentFeePayment.ts
│   │   ├── StudentIdentifier.ts
│   │   ├── StudentImportStaging.ts
│   │   ├── StudentMaster.ts
│   │   ├── Subject.ts
│   │   └── User.ts
│   └── components/
│       ├── BrandLogo.tsx
│       ├── GlobalQuickSearch.tsx
│       ├── ModuleWorkspace.tsx
│       ├── PrintButton.tsx
│       ├── RCLDLogo.tsx
│       ├── SidebarBackdrop.tsx
│       └── SidebarToggle.tsx
│       ├── courses/            (CourseCatalogManager, CourseContentManager, SeedCatalogButton, SubjectManager)
│       ├── dashboard/          (DashboardAuditClient, DashboardExportPanel, DashboardPeriodPicker, DashboardRangePanel, RecentAdmissionsCard)
│       ├── id-card/            (IdCardIssueClient, IdCardModalButton, StudentICardsClient)
│       ├── import/             (ImportCenterClient, PhotoManagerClient)
│       ├── students/           (BulkStudentImportClient, BulkStudentPhotoUpload, FeeLedgerClient, FeeReceiptSheet, FeeReceiptWorkspace, RegistrationPrintButton, StudentEditForm, StudentFeeLedgerPanel, StudentFeePlanEditor, StudentFeeSummaryPanel, StudentPhotoUploader, StudentRegistrationFormPrint, profile/*.tsx, edit-fields/*.tsx)
├── scripts/
│   ├── repair-ist-dates.cjs   (repairs -1 day IST date drift from Excel imports; benchmarks 2026-11-29/30)
│   └── test-fee-ledger.ts     (unit tests for fee-ledger functions)
└── backups/                    (created by repair-ist-dates.cjs on --apply)
```



## 5. Payment Mode Standardization

- **Strictly 2 modes:** `CASH` and `ONLINE` only.
- `normalizePaymentMode()` in `src/lib/fees/fee-ledger.ts` returns `"CASH"` for cash-like input, `"ONLINE"` for everything else (including empty, BANK, UPI, Card, etc.).
- All API save paths (`/api/admin/fees`, `/api/students/[id]/fees`) normalize `paymentMode` before writing to MongoDB.
- Historical records with non-cash modes (BANK, UPI, etc.) are normalized to `ONLINE` during report aggregation and Excel export.
- UI dropdowns (FeeReceiptWorkspace, FeeLedgerClient) only offer CASH/ONLINE.

## 6. Registration Fee Support

- `registrationFee` is one of the 7 "Others" fee heads in `OTHER_FEE_HEADS` (fee-ledger.ts).
- Supported in: Fee Payment form, backend schema (`FeePayment.otherFees.registrationFee`), API payload, total calculation, receipt PDF, and Excel export.
- The 7 Others heads are: Registration Fee, Lab Charge, Late Fine, ID Card, Exam / Re Exam, Kits, Certificates.
- `Total` = `Admission Fees + Installment + Sum of all 7 Others fields`.

## 7. Key Business Rules & Domain Logic

### Authentication / Authorization
- **Login:** `POST /api/auth/login` — identifier (email or employeeCode) + password, bcrypt compare, rate limiting via `LoginAttempt` model (8 failures / 15 min window), JWT session via `createSession`, HTTP-only cookie.
- **Bootstrap:** `POST /api/auth/bootstrap` — bearer-token protected (`SUPER_ADMIN_BOOTSTRAP_TOKEN`), creates/repairs the Super Admin account. Remove `SUPER_ADMIN_*` env vars after use.
- **Session check:** `GET /api/auth/me` returns current user or 401.
- **Route protection:** Route handlers call `requirePermission("<permission>")` etc. from `src/lib/auth.ts`. Throws `UNAUTHENTICATED` / `FORBIDDEN`.
- **Dashboard layout:** `src/app/dashboard/layout.tsx` redirects to `/login` if no user; renders sidebar with nav groups (MAIN, ID CARDS, ACADEMICS, MARKETING, OPERATIONS) and topbar.

### Students
- **Model:** `src/models/Student.ts`. Key fields: `stCode`, `cleanName`, `fullName`, `course`, `admissionDate`, `dateOfAdmission`, `totalFee`, `totalFeesPaid`, `totalPaid`, `dueAmount`, `feeStatus`, `feePaymentsCount`, `isProfileComplete`, `hasFeesMapped`, `hasPhoto`, `dataIssues`, `missingFields`, `source`, `createdBy`, `updatedBy`.
- **Identifiers:** `StudentIdentifier` model — `studentId`, `code`, `normalizedCode` (unique), `type` (LEGACY_STUDENT/REGISTRATION/FORM/ADMISSION/OTHER), `source`, `isPrimary`.
- **Enrollment:** `Enrollment` model — links Student → Course, `courseNameSnapshot`, `registrationCode`, `batchId`, `batchNameSnapshot`, `admissionDate`, `status` (ACTIVE/COMPLETED/WITHDRAWN/ON_HOLD), `source`.
- **StudentMaster:** denormalized master record with `primaryStCode`, `currentStCode`, `previousCodes`, `allRegistrationCodes`, `enrollments` array.
- **List API:** `GET /api/students` — supports `q`, `status`, `course`, `downloaded`, `page`, `limit`. Uses `studentSearchFilter`, `studentDownloadedFilter`, `StudentIdentifier` cross-reference, `studentIdCardSortPipeline`. Returns `items`, `courseOptions`, `pagination`.
- **Create API:** `POST /api/students` — uses `pickStudentWriteData` (normalizes 40+ string fields, date fields, boolean fields, qualifications, enclosures), `StudentIdentifier.create`, `Student.create`. Source = "MANUAL".

### Fees
- **Model:** `FeePayment` — `stCode`, `normalizedStCode`, `studentId`, `studentNameClean`, `rawStudentName`, `course`, `amountPaid`, `mrNo`, `normalizedMrNo`, `normalizedPaymentKey` (`${stCode}|${mrNo}|${financialYear}`), `financialYear`, `paymentDate`, `paymentDateKey`, `isMappedToStudent`, `source`, `feeBucket`, `admissionFee`, `installmentFee`, `mainFeeTotal`, `otherFees`, `otherFeesTotal`, `lateFinePaid`, `amtPaid`, `totalAmount`, `items`, `breakup`, `installmentMonth`, `paymentMode`, `referenceNumber`, `note`.
- **Record payment:** `POST /api/admin/fees` — validates stCode, mrNo, amountPaid > 0, paymentDate; upserts by `normalizedPaymentKey`; calls `recalculateStudentFees(student._id)`.
- **Fee ledger lib:** `src/lib/fees/fee-ledger.ts` — `buildFeePaymentFields`, `calculateLateFine` (monthly late fine with cutoff day, waivers), `normalizeFeePayment`, `normalizePaymentMode`, `sumOtherFees`. Tested by `scripts/test-fee-ledger.ts`.
- **StudentFee:** per-student fee snapshot model (`courseFeeTotal`, `discount`, `admissionFee`, `registrationFee`, `idCardFee`, `installmentCount`, `installmentAmount`, `feeStatus`, `payments[]`).

### ID Cards
- **Templates:** `src/lib/id-card-engine.ts` `TEMPLATES` — Diploma + Coding for Kids sem 1-6 + Robotics 1-3 + School Course. Each has filename, dimensions, category, accent color.
- **Card number:** Diploma → `ISL-001/NNNN`; CFK → raw value or "Not Issued Yet".
- **Render:** `renderIdCard(canvas, student, template)` — draws background template image + photo + text on canvas (2× resolution), JPEG 0.96 quality. `openPrintView` opens print dialog at 54×85.6mm.
- **Issue query:** `queryIdCardIssues` in `id-card-issue-query.ts` — issued/pending tab, category filter (Diploma/Coding for Kids/All), search, pagination (25/50/100/500), counts.
- **Data normalization:** `normalizeStudentRecord` in `id-card-data.ts` — maps 100+ raw field aliases to a `NormalizedStudent` shape. `STUDENT_LIST_FIELDS` defines the projection string.

### Timetable
- `src/lib/timetable.ts` `generateWeeklyGrid()` — 7 days × 10 hours (9 AM–7 PM). Slots: T1, T2, L1/L2, L3/L4. A/B theory/lab pairs Mon–Sat, S-series on Sunday. Returns `TimetableCell[]`.

### Bulk Import (Excel)
- Reads `.xlsx` via `xlsx`. Maps `St_Code` → `regnNo`/`stCode`, names, DOB, admission date, course, phone, address, etc.
- Duplicate registration codes are **reported, not treated as unique**. Existing fee records not overwritten.
- Re-import matching key: registration code + form number + normalized name + admission date + source course.

### Date Handling (IST)
- All dates stored as UTC Date in MongoDB but interpreted as `Asia/Kolkata`.
- `istDateKey(value)` → `YYYY-MM-DD` key; accepts ISO, DD/MM/YYYY, Excel serial numbers.
- `startOfIstDay`, `endOfIstDayExclusive`, `startOfIstMonth`, `endOfIstMonthExclusive`, `startOfIstYear`, `endOfIstYearExclusive`, `financialYearForIstDate` (April–March FY).
- **Known issue:** Excel import admission/payment dates were off by -1 day. Repair script: `scripts/repair-ist-dates.cjs` (dry-run by default, `--apply` to write, backs up to `backups/repair-ist-dates-<timestamp>/`). Benchmarks: 2026-11-29 (7 students, 18 fees/₹14000), 2026-11-30 (2 students, 9 fees/₹8250), range 18–30 Nov 2026 (67 students, 223 fees).

---

## 6. API Route Conventions

- All route handlers: `export const runtime = "nodejs"; export const dynamic = "force-dynamic";`
- Auth: `await requirePermission("<permission>")` at the top; catch `UNAUTHENTICATED` → 401, `FORBIDDEN` → 403.
- DB: `await connectToDatabase()` from `@/lib/db`.
- Responses: `NextResponse.json({ ok: true/false, ... })` with appropriate HTTP status.
- Validation: `zod` schemas (`z.object({...})`).
- Error handling: try/catch with `console.error("[route-name]", ...)` and staged error messages.
- CORS/middleware: `src/middleware.ts` handles session cookie verification.

## 7. Environment Variables (`.env`)

| Variable | Purpose |
|----------|---------|
| `MONGODB_URI` | MongoDB connection string |
| `AUTH_SECRET` | JWT signing secret (32+ chars) |
| `NEXT_PUBLIC_*` | Public client-side config |
| `CLOUDINARY_URL` or `CLOUDINARY_CLOUD_NAME`/`API_KEY`/`API_SECRET` | File storage |
| `SUPER_ADMIN_EMAIL` | Bootstrap admin email |
| `SUPER_ADMIN_NAME` | Bootstrap admin name |
| `SUPER_ADMIN_PASSWORD` | Bootstrap admin password (8+ chars) |
| `SUPER_ADMIN_BOOTSTRAP_TOKEN` | Bearer token for bootstrap endpoint |
| `MONGODB_DNS_SERVERS` | Optional DNS override (used by repair script) |

**Security:** Remove `SUPER_ADMIN_*` variables immediately after bootstrap. `AUTH_SECRET` must be ≥32 chars (validated by `/api/health/ready`).

## 8. Scripts

| Script | Purpose |
|--------|---------|
| `scripts/repair-ist-dates.cjs` | Fixes -1 day IST date drift in `students.admissionDate` and `student_fee_payments.paymentDate` for `EXCEL_IMPORT` source records. Dry-run default; `--apply` writes + backs up. Benchmarks specific dates (2026-11-29/30). |
| `scripts/test-fee-ledger.ts` | Unit tests for fee-ledger functions (run with `npx tsx` or similar). |

## 9. Stale Documentation Warnings

The `docs/` folder was written when the project was JavaScript. **Do not trust it blindly.** Specific discrepancies:

1. **ARCHITECTURE.md** says "UI: React 19, JavaScript" and "Keep JavaScript; do not introduce TypeScript." → Actual: TypeScript throughout.
2. **ARCHITECTURE.md** references `lib/access-control.js`, `lib/cloudinary.js`, `data/batchSchedule.js`, `app/api/students/[id]/fees/route.js` → Actual: `lib/auth.ts`, route handlers under `src/app/api/`, `src/lib/timetable.ts`.
3. **DATA_MODEL.md** says "does not contain a standalone models/Student.js file" and lists only ~12 models → Actual: `models/Student.ts` exists + 20+ model files.
4. **DATA_MODEL.md** says fee schemas are in `app/api/students/[id]/fees/route.js` → Actual: fee logic in `src/lib/fees/fee-ledger.ts` and `src/app/api/admin/fees/route.ts`.

**When making changes, update `docs/` to match the TypeScript reality.** Prefer reading the actual source files over the docs.

## 10. Conventions for New Code

1. **TypeScript only** — `.ts` for logic, `.tsx` for React components.
2. **Route handlers** under `src/app/api/<area>/<action>/route.ts` with `runtime="nodejs"`, `dynamic="force-dynamic"`.
3. **Auth** — `requirePermission("<perm>")` from `@/lib/auth`; handle `UNAUTHENTICATED`/`FORBIDDEN`.
4. **Validation** — `zod` schemas for query params and body.
5. **DB** — `connectToDatabase()` from `@/lib/db`; Mongoose models from `@/models/*`.
6. **Dates** — use `src/lib/ist-date.ts` helpers for IST-aware range queries; store as UTC Date.
7. **Errors** — staged `console.error("[area]", {stage, message})`; return `NextResponse.json({error, code})` with status.
8. **Models** — single model per collection; use `(mongoose.models.X as Model<T>) || mongoose.model("X", schema)` pattern; avoid duplicate models for same collection.
9. **Indexes** — define in schema; call `ensureCanonicalIndexes()` where needed.
10. **Backups** — before bulk writes, back up affected documents (pattern from `repair-ist-dates.cjs`).

## 11. Known Gaps / TODOs (from docs & code review)

- Complete RBAC: permission catalog exists but not all routes enforce it systematically.
- Missing formal models: enrollment (exists as `Enrollment.ts`), installment plans, discount approvals, examinations, results, certificates, audit events.
- Some route-local schema declarations may still exist instead of shared models.
- `docs/` folder needs to be rewritten to reflect TypeScript.

## 12. How to Run / Test

```powershell
# Install dependencies
npm install

# Run dev server
npm run dev

# Run fee-ledger unit tests
npx tsx scripts/test-fee-ledger.ts

# Dry-run the IST date repair (no DB writes)
node scripts/repair-ist-dates.cjs --dry-run

# Apply the IST date repair (writes DB + creates backups)
node scripts/repair-ist-dates.cjs --apply

# Health check
curl <host>/api/health
curl <host>/api/health/ready
```

**Required env:** `MONGODB_URI`, `AUTH_SECRET` (32+ chars). For bootstrap: `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_NAME`, `SUPER_ADMIN_PASSWORD`, `SUPER_ADMIN_BOOTSTRAP_TOKEN`.

## 8. Styled Excel Export — "Student Payment List"

- **Library:** `exceljs` (already installed).
- **API route:** `src/app/api/exports/payment-list/route.ts` — accepts `from`, `to`, `course`, `mode`, `q` query params. Returns `.xlsx` with `Content-Disposition: attachment`.
- **Excel builder:** `src/lib/export/payment-list-export.ts` — `buildPaymentListWorkbook()` builds the exact layout below.
- **Entry points:**
  1. **Dashboard:** `DashboardExportPanel.tsx` — "Export Payments (.xlsx)" calls the new route for the selected date/range, defaulting to today.
  2. **Fee Payment page:** `FeeReceiptWorkspace.tsx` — "Export Excel" button exports payments for the selected student/date/course/mode.
- **File naming:** `Student_Payment_List_DD-MM-YYYY.xlsx` or `Student_Payment_List_DD-MM-YYYY_to_DD-MM-YYYY.xlsx`.
- **Worksheet:** Single sheet named `Payment List`.
- **Layout:**
  - Row 1: Title banner merged A1:K1 (`STUDENT PAYMENT LIST (DD/MM/YYYY)`), bold 14pt, center, grey fill #BFBFBF, thin border.
  - Row 2: Headers A2:K2 (Sl No, St_Code, Student Name, Course, MR No., Date of Payment, Mode of payment, Admission Fees, Installment, Others, Total), bold 11pt, center, light grey fill #E7E6E6, thin border.
  - Rows 3-N: Data with conditional "Others" display (zero-value fields hidden, non-zero fields shown as `LABEL:- AMOUNT`, up to 2 per line with `\n` breaks, wrapText, dynamic row height).
  - Row N+1: Total footer (`Total-` in J, `=SUM(K3:K{N})` in K).
  - Row N+2: blank spacer.
  - SYNOPSIS section columns C-F: title, header (Sl No, Particulars of fees, Cash, Online), 9 fixed data rows (Registration fees, Admission, Installment, Lab Charge, Late Fine, ID Card, Exam / Re Exam, Certificates, Kits), Total row, Grand Total row (merged E:F).
- **Print setup:** Landscape, fit to 1 page wide.
- **Reconciliation:** Synopsis Grand Total (Cash + Online) = Main Table Total (SUM(K3:K{N})).

**Required env:** `MONGODB_URI`, `AUTH_SECRET` (32+ chars). For bootstrap: `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_NAME`, `SUPER_ADMIN_PASSWORD`, `SUPER_ADMIN_BOOTSTRAP_TOKEN`.

---

*End of PROJECT_CONTEXT.md. Update this file whenever the stack, models, routes, or business rules change.*
