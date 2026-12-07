# Agent Instructions — RCLD Islampur ERP

This file is for any coding agent (OpenCode, Codex, Claude Code, Cursor, etc.)
working on this repository. Read it before changing code.

## 1. Read the context first

1. Read `PROJECT_CONTEXT.md` — it is the single source of truth for the current
   stack, routes, models, business rules and known gaps.
2. The `docs/` folder is historical and partly stale (it still describes an
   older JavaScript version). Prefer the actual source code and
   `PROJECT_CONTEXT.md` when they disagree.
3. The bigger inventory inside `PROJECT_CONTEXT.md` is auto-generated. Do not
   edit that generated block by hand.

## 2. Keep the context automatic

```bash
npm run context:update   # refresh the generated inventory in PROJECT_CONTEXT.md
npm run context:check    # exit 1 when the generated inventory is stale
npm run hooks:install    # optional: refresh + stage context before each commit
```

`npm run dev` and `npm run build` refresh the inventory automatically through
their `pre*` scripts. The Git hook is opt-in so it never overwrites an existing
`core.hooksPath` configuration.

When you add/remove/rename any of these, run `npm run context:update`:

- API route handlers under `src/app/api/**/route.ts`
- pages, layouts or loading files under `src/app/`
- Mongoose models under `src/models/`
- reusable modules under `src/lib/` or `src/features/`
- components under `src/components/`
- scripts under `scripts/`
- environment variables referenced with `process.env.*`
- npm scripts in `package.json`

## 3. Data-safety rules (critical)

The institute's data is more important than any refactor. Never perform an
action that can remove, replace, overwrite or corrupt existing records unless
the user explicitly asks for it and a verified backup exists.

Do not, from an automated agent:

- run `node scripts/repair-ist-dates.cjs --apply` or any other `--apply`
  migration script;
- call `/api/students/bulk-delete`, `/api/admin/fees/bulk-delete`,
  `DELETE /api/admin/fees/[id]`, or any route that calls `deleteMany`,
  `deleteOne`, `findOneAndDelete`, `dropCollection`, `dropDatabase` or
  `replaceOne` against a real database;
- run ad-hoc Mongo shell commands that delete, drop, rename or bulk-update
  collections/documents;
- change collection names, `mongoose.model(...)` names, or existing field
  names/types in a way that loses or reinterprets historical data;
- add a migration that rewrites existing values as a side effect of a page
  load or a normal request;
- delete `.env`, `backups/`, uploads, ID-card templates, or historical import
  files;
- discard uncommitted user changes with `git reset --hard`, `git checkout --`,
  or similar commands.

Safe defaults:

- Prefer additive schema changes (new optional fields/indexes) over destructive
  ones. MongoDB is schemaless, but old documents still matter.
- Keep old field names readable through fallbacks/normalizers.
- Make any data-fix script dry-run by default, write a timestamped JSON backup
  under `backups/` before writing, and require an explicit `--apply` flag.
- If a destructive operation is genuinely required, stop and ask the user for
  approval first, then back up the affected documents.
- The existing delete routes already call `writeDeletionBackup()` from
  `src/lib/data-safety.ts` before removing anything. Keep that call (and its
  fail-closed behavior) in any new delete path. Never set
  `BACKUP_BEFORE_DELETE=off` just to make a deletion succeed.
- Never point tests at production data. Use a separate database or read-only
  queries.

The app already has delete-capable routes. Their existence is not permission to
use them. `npm run context:update` also lists these routes in
`PROJECT_CONTEXT.md` under "Destructive / record-deleting API routes" so they
stay visible.

## 4. Stack and code conventions

- **Framework:** Next.js 15 App Router (`src/app`), React 19, TypeScript.
- **Server:** route handlers in `src/app/api/**/route.ts`; use
  `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`.
- **Database:** MongoDB via Mongoose 8. Use `connectToDatabase()` from
  `src/lib/db.ts`; models live in `src/models/`.
- **Auth:** `requirePermission("<permission>")` from `src/lib/auth.ts`.
  Translate `UNAUTHENTICATED` to 401 and `FORBIDDEN` to 403.
- **Validation:** `zod` for request bodies/query parameters.
- **Dates:** store UTC `Date` objects, interpret them in `Asia/Kolkata` with
  helpers from `src/lib/ist-date.ts`. Never hand-roll timezone math.
- **Errors:** log with `console.error("[area]", { stage, message })` and return
  `NextResponse.json({ ok: false, error, code }, { status })`.
- **Models:** keep the
  `(mongoose.models.X as Model<T>) || mongoose.model("X", schema)` pattern and
  one model per collection.
- **Styling:** existing utility classes / `src/app/globals.css`. Match the
  current visual language; do not introduce a second UI framework.

## 5. Performance rules

This app is used interactively; keep page loads and mutations fast.

- Use `.lean()` for read-only Mongoose queries.
- Avoid per-row queries (N+1). Batch with `$in`, `Promise.all`, or aggregation.
- Make sure every new frequent query has a supporting index. Add the index to
  the model or `src/lib/ensure-indexes.ts`; never rely on full collection scans
  for lists/search.
- Prefer `countDocuments`/`distinct` over loading full documents when only a
  count or option list is needed.
- Keep server components server-side; do not ship Mongoose models or heavy
  server-only libraries into client components.
- Use `next/link` and the existing loading boundaries. Dev mode uses
  Turbopack (`npm run dev`); if Turbopack fails on this machine, use
  `npm run dev:webpack` and report the error instead of silently switching
  everyone back.
- Keep payloads small for pages that render only a few rows; do not serialize
  thousands of documents into props.

## 6. Verification before finishing

Run what is available in the environment:

```bash
npm run typecheck
npm run lint
npm run context:check
```

Also run the focused tests when relevant:

```bash
npm run test:fee-ledger
npm run test:timetable
npm run test:student-import
npm run test:canonical-import
```

If `node_modules` or `.env` is missing, do not fake success. Say which checks
could not be run and why.

## 7. Environment

Required for the app: `MONGODB_URI`, `AUTH_SECRET` (32+ chars). Optional:
`MONGODB_DNS_SERVERS`, `CLOUDINARY_*`, `GROQ_API_KEY`, `APP_BASE_URL`.

Bootstrap-only variables (remove immediately after use):
`SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_NAME`, `SUPER_ADMIN_PASSWORD`,
`SUPER_ADMIN_BOOTSTRAP_TOKEN`.

Never commit `.env` or copy production secrets into logs, tests, screenshots or
chat messages.

## 8. Definition of done

- The requested behavior works and existing business rules are preserved.
- No data is deleted, replaced or silently normalized as a side effect.
- `npm run context:update` has been run if the inventory changed.
- `npm run typecheck` and `npm run lint` pass (or the limitation is reported).
- The final summary names the files changed and any manual follow-up needed.
