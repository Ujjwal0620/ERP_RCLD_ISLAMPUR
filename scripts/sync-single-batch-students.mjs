/**
 * Trim multi-batch leftovers to a single batch per student.
 *
 * Safety first:
 *  - Dry-run by default. Nothing is written unless `--apply` is passed.
 *  - Only `batchIds` and `batchCodes` are ever modified. `batch`, `batchCode`,
 *    `batchId`, fees, payments, attendance, enrollments and history are left
 *    exactly as they are.
 *  - `--apply` writes a timestamped JSON backup under `backups/` before any
 *    write. If the backup cannot be written the run aborts.
 *  - Students whose canonical batch cannot be resolved to a live batch are
 *    skipped, never guessed.
 *
 * Usage:
 *   node scripts/sync-single-batch-students.mjs            # dry run
 *   node scripts/sync-single-batch-students.mjs --dry-run  # same
 *   node scripts/sync-single-batch-students.mjs --apply    # write + backup
 */

const fs = await import("node:fs");
const path = await import("node:path");
const mongoose = (await import("mongoose")).default;
const dotenv = (await import("dotenv")).default;
const { fileURLToPath } = await import("node:url");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "..", ".env") });

const REPO_ROOT = path.resolve(__dirname, "..");
const BACKUP_DIR = path.join(REPO_ROOT, "backups");

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const unknown = args.filter((arg) => !["--apply", "--dry-run"].includes(arg));
if (unknown.length) {
  console.error(`Unknown argument(s): ${unknown.join(" ")}`);
  process.exit(2);
}

const normalizeCode = (value) => String(value ?? "").trim().toUpperCase();
const unique = (values) => [...new Set(values.map(normalizeCode).filter(Boolean))];
const validId = (value) => mongoose.isValidObjectId(value);

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("MONGODB_URI is not set. Add it to .env before running this script.");
    process.exit(1);
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db;
  const students = db.collection("students");
  const batches = db.collection("batches");

  const filter = {
    $or: [
      { "batchIds.1": { $exists: true } },
      { "batchCodes.1": { $exists: true } },
    ],
  };

  const cursor = students.find(filter, {
    projection: {
      _id: 1,
      fullName: 1,
      studentName: 1,
      stCode: 1,
      studentNumber: 1,
      batch: 1,
      batchCode: 1,
      batchId: 1,
      batchIds: 1,
      batchCodes: 1,
    },
  });

  const changes = [];
  const skipped = [];
  let scanned = 0;

  while (await cursor.hasNext()) {
    const student = await cursor.next();
    scanned += 1;

    const ids = unique(Array.isArray(student.batchIds) ? student.batchIds.map(String) : []);
    const codes = unique(Array.isArray(student.batchCodes) ? student.batchCodes : []);

    // The authoritative pointer is `batchId`, then the first `batchIds` entry,
    // then the exact stored `batchCode`. Names are never used.
    let canonicalId = validId(student.batchId) ? String(student.batchId) : "";
    if (!canonicalId) canonicalId = ids.find(validId) || "";
    let batch = canonicalId ? await batches.findOne({ _id: new mongoose.Types.ObjectId(canonicalId) }, { projection: { _id: 1, code: 1, batchCode: 1 } }) : null;

    if (!batch) {
      const codeHint = normalizeCode(student.batchCode) || codes.find(Boolean) || "";
      if (codeHint) {
        batch = await batches.findOne(
          { $or: [{ code: codeHint }, { batchCode: codeHint }] },
          { projection: { _id: 1, code: 1, batchCode: 1 } },
        );
      }
    }

    if (!batch) {
      skipped.push({
        id: String(student._id),
        name: String(student.fullName || student.studentName || ""),
        stCode: String(student.stCode || student.studentNumber || ""),
        reason: "No live batch could be resolved from batchId/batchIds/batchCode",
        batchIds: ids,
        batchCodes: codes,
      });
      continue;
    }

    const canonical = {
      id: String(batch._id),
      code: normalizeCode(batch.code || batch.batchCode),
    };

    const nextIds = [canonical.id];
    const nextCodes = canonical.code ? [canonical.code] : [];
    const idsAlreadyClean = ids.length === nextIds.length && ids.every((id, index) => id === nextIds[index]);
    const codesAlreadyClean = codes.length === nextCodes.length && codes.every((code, index) => code === nextCodes[index]);

    if (idsAlreadyClean && codesAlreadyClean) continue;

    changes.push({
      id: String(student._id),
      name: String(student.fullName || student.studentName || ""),
      stCode: String(student.stCode || student.studentNumber || ""),
      before: { batchIds: ids, batchCodes: codes, batchCode: String(student.batchCode || ""), batch: String(student.batch || "") },
      after: { batchIds: nextIds, batchCodes: nextCodes },
      canonicalBatchId: canonical.id,
      canonicalBatchCode: canonical.code,
    });
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  console.log(`Mode: ${apply ? "APPLY" : "DRY RUN"}`);
  console.log(`Scanned ${scanned} student(s) with surplus batch arrays.`);
  console.log(`Would trim: ${changes.length}`);
  console.log(`Skipped (unresolved batch): ${skipped.length}`);

  for (const change of changes.slice(0, 20)) {
    console.log(
      `  ${change.stCode || change.id} ${change.name}: ` +
      `[${change.before.batchIds.join(", ")}] / [${change.before.batchCodes.join(", ")}] ` +
      `→ [${change.after.batchIds.join(", ")}] / [${change.after.batchCodes.join(", ")}]`,
    );
  }
  if (changes.length > 20) console.log(`  …and ${changes.length - 20} more.`);

  for (const item of skipped.slice(0, 10)) {
    console.log(`  SKIP ${item.stCode || item.id} ${item.name}: ${item.reason}`);
  }
  if (skipped.length > 10) console.log(`  …and ${skipped.length - 10} more skipped.`);

  if (!apply) {
    console.log("Dry run complete. Re-run with --apply to write the trimmed membership arrays.");
    return;
  }

  if (!changes.length) {
    console.log("Nothing to write.");
    return;
  }

  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const backupPath = path.join(BACKUP_DIR, `single-batch-sync-${stamp}.json`);
  fs.writeFileSync(
    backupPath,
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        description:
          "Backup before trimming surplus Student.batchIds/batchCodes to the canonical single batch.",
        changes,
        skipped,
      },
      null,
      2,
    ),
    "utf8",
  );
  console.log(`Backup written: ${backupPath}`);

  const operations = changes.map((change) => ({
    updateOne: {
      filter: { _id: new mongoose.Types.ObjectId(change.id) },
      update: { $set: { batchIds: change.after.batchIds.map((id) => new mongoose.Types.ObjectId(id)), batchCodes: change.after.batchCodes } },
    },
  }));

  const result = await students.bulkWrite(operations, { ordered: false });
  console.log(`Updated ${result.modifiedCount ?? 0} student(s).`);
}

main()
  .catch((error) => {
    console.error("[sync-single-batch-students]", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => null);
  });
