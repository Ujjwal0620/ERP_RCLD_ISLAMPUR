#!/usr/bin/env node
/**
 * Strictly additive index creation for hot query paths.
 * NEVER drops indexes, NEVER uses syncIndexes(), NEVER rewrites documents.
 *
 * Usage:
 *   node --import tsx scripts/ensure-db-indexes.mjs
 *   npm run db:indexes
 */
import "dotenv/config";

async function main() {
  if (!process.env.MONGODB_URI) {
    console.error("[db:indexes] MONGODB_URI is required.");
    process.exit(1);
  }
  const { ensureDbIndexes } = await import("../src/lib/db-indexes.ts");
  const { default: mongoose } = await import("mongoose");
  try {
    const result = await ensureDbIndexes();
    console.log("[db:indexes] additive index ensure complete", result);
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

main().catch((error) => {
  console.error("[db:indexes] failed", { message: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
