const PROTECTED_IMPORT_FIELDS = [
  "photoUrl",
  "hasPhoto",
  "idCardNo",
  "idCardNumber",
  "isIdDownloaded",
  "isDownloaded",
  "idIssuedAt",
  "lastDownloadedAt"
] as const;

function hasProtectedValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "boolean") return value === true;
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value as Record<string, unknown>).length > 0;
  return true;
}

/**
 * Excel imports must never overwrite identity-card/photo state that already
 * exists in the database. These fields are owned by the photo and ID-card flows.
 */
export function guardStudentImportUpdate(
  update: Record<string, unknown>,
  existing?: Record<string, unknown> | null
): Record<string, unknown> {
  const guarded = { ...update };
  if (!existing) return guarded;
  for (const field of PROTECTED_IMPORT_FIELDS) {
    if (hasProtectedValue(existing[field])) delete guarded[field];
  }
  return guarded;
}
