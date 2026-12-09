/**
 * Node-only startup warmup. This module must never be imported from the Edge
 * bundle: `@/lib/db` imports `node:dns`.
 *
 * This is strictly read/index work: `Model.init()` only creates the indexes
 * declared in each schema. It never drops indexes and never rewrites documents.
 */
let warmed = false;

export async function warmUp() {
  if (warmed) return;
  warmed = true;
  if (!process.env.MONGODB_URI) return;

  try {
    const { connectToDatabase } = await import("@/lib/db");
    const { ensureCanonicalIndexDefinitions } = await import("@/lib/ensure-indexes");
    await connectToDatabase();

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
    // Extra partial/compound indexes that are not declared on the schemas.
    await ensureCanonicalIndexDefinitions();
  } catch (error) {
    console.error("[startup] database/index pre-warm failed", {
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
