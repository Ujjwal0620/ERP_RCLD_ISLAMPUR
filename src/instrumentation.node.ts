/**
 * Node-only startup warmup. This module must never be imported from the Edge
 * bundle: `@/lib/db` imports `node:dns`.
 *
 * IMPORTANT (Vercel serverless): do NOT run heavy index scans here on Vercel.
 * Cold-start budget is limited and index work can slow every fresh function.
 * We only pre-warm the DB connection on Vercel. In local dev we also run the
 * additive index-definition ensure once (non-blocking).
 */
import { setDefaultResultOrder } from "node:dns";

let warmed = false;

export async function warmUp() {
  if (warmed) return;
  warmed = true;
  if (!process.env.MONGODB_URI) return;

  if (process.env.NEXT_RUNTIME !== "edge") {
    try {
      setDefaultResultOrder("ipv4first");
    } catch {
      // ignore
    }
  }

  const onVercel = Boolean(process.env.VERCEL);

  try {
    const { connectToDatabase } = await import("@/lib/db");
    await connectToDatabase();

    // On Vercel we skip index scans during cold start. Indexes are additive and
    // can be created via `npm run db:indexes` or the dev warmup below.
    if (onVercel) return;

    const { ensureCanonicalIndexDefinitions } = await import("@/lib/db-indexes");
    const [
      Student,
      StudentIdentifier,
      Enrollment,
      FeePayment,
      FeeLedgerEntry,
      StudentFee,
      FeeCharge,
      FeeWaiver,
      Course,
      Batch,
      ImportConflict,
    ] = await Promise.all([
      import("@/models/Student").then((mod) => mod.default),
      import("@/models/StudentIdentifier").then((mod) => mod.default),
      import("@/models/Enrollment").then((mod) => mod.default),
      import("@/models/FeePayment").then((mod) => mod.default),
      import("@/models/FeeLedgerEntry").then((mod) => mod.default),
      import("@/models/StudentFee").then((mod) => mod.default),
      import("@/models/FeeCharge").then((mod) => mod.default),
      import("@/models/FeeWaiver").then((mod) => mod.default),
      import("@/models/Course").then((mod) => mod.default),
      import("@/models/Batch").then((mod) => mod.default),
      import("@/models/ImportConflict").then((mod) => mod.default),
    ]);

    // allSettled: a pre-existing duplicate value that blocks one unique index
    // must not stop the other indexes from being created.
    await Promise.allSettled(
      [
        Student,
        StudentIdentifier,
        Enrollment,
        FeePayment,
        FeeLedgerEntry,
        StudentFee,
        FeeCharge,
        FeeWaiver,
        Course,
        Batch,
        ImportConflict,
      ].map((model) => model.init()),
    );
    await ensureCanonicalIndexDefinitions();
  } catch (error) {
    console.error("[startup] database/index pre-warm failed", {
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
