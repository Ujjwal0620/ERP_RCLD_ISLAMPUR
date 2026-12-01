# ZIP page and workflow inventory

Source reviewed: uploaded `RCLD_ISLAMPUR-main.zip` (27 November 2026). The ZIP is treated as a requirements and workflow reference, not copied wholesale into the TypeScript application.

## Required dashboard routes

| Route | Legacy source page | Main work areas found |
|---|---|---|
| `/dashboard` | `app/dashboard/page.js` | Institute overview, operational summaries, activity |
| `/dashboard/ai` | `app/dashboard/ai/page.js` | RCLD ERP Copilot |
| `/dashboard/students` | `app/dashboard/students/page.js` | Student register and search |
| `/dashboard/students/pending` | `app/dashboard/students/pending/page.js` | Incomplete registrations and review |
| `/dashboard/students/icards` | `app/dashboard/students/icards/page.js` | Eligible student card directory |
| `/dashboard/id-card-issue` | `app/dashboard/id-card-issue/page.js` | Issued card register and search |
| `/dashboard/employees` | `app/dashboard/employees/page.js` | Employee directory, filters, create/detail |
| `/dashboard/batches` | `app/dashboard/batches/page.js` | Batch creation, weekly series, faculty and roster |
| `/dashboard/courses` | `app/dashboard/courses/page.js` | Course catalogue and course detail |
| `/dashboard/course-content` | `app/dashboard/course-content/page.js` | Syllabus/content builder and progress |
| `/dashboard/subjects` | `app/dashboard/subjects/page.js` | Subject register, chapters and skills |
| `/dashboard/attendance` | `app/dashboard/attendance/page.js` | Student and employee attendance, in/out, history |
| `/dashboard/marketing` | `app/dashboard/marketing/page.js` | Marketing relationship center and pipeline |
| `/dashboard/referrals` | `app/dashboard/referrals/page.js` | Referral directory and search |
| `/dashboard/back-office` | `app/dashboard/back-office/page.js` | Task manager, assignments, employee availability |
| `/dashboard/dropouts` | `app/dashboard/dropouts/page.js` | Dropout register and rejoining |
| `/dashboard/reports` | `app/dashboard/reports/page.js` | Report center, trends, distribution and detailed records |

## Additional legacy workflows/components discovered
- Student detail/profile: personal, academic, qualification, contact, identity, movement, attendance, fees, semester, transition and edit panels.
- Student import: workbook analysis, preview, staging, commit, status, unified import, bulk actions and photo upload.
- Batch detail: students, roster, transfer history, attendance, content progress and notes.
- Employee detail/create, bulk deletion and employee attendance.
- Course detail and course CRUD.
- ID-card templates, photo upload, issue counters and bulk card generation.
- Back-office task assignment and employee availability.
- AI chat, knowledge and conversation models.
- Reports: overview and batch reports.

## Migration rule
Do not port old JavaScript route handlers blindly. Reimplement business rules against current TypeScript/Mongoose models, permission helpers, validation, audit requirements and deployment constraints. Do not migrate legacy secrets, credentials, live data or unsafe development endpoints.

## Current batch status
The route pages and navigation are present in the TypeScript app. The new route workspaces document ZIP-derived workflows and explicitly identify integrations not yet migrated. They are not yet evidence that all CRUD, data, AI, import, finance, attendance or reporting workflows are operational.
