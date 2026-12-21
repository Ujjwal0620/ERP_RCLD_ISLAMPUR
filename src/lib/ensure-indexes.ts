export { ensureCanonicalIndexDefinitions, ensureDbIndexes } from "@/lib/db-indexes";

/**
 * Full canonical setup used by import/maintenance paths.
 * Delegates to the additive index ensure (no drops, no syncIndexes).
 */
export async function ensureCanonicalIndexes(): Promise<void> {
  const { ensureCanonicalIndexDefinitions } = await import("@/lib/db-indexes");
  const { connectToDatabase } = await import("@/lib/db");
  await connectToDatabase();
  await ensureCanonicalIndexDefinitions();
}
