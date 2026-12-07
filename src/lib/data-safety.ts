import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Delete-capable routes are permanent in MongoDB. Before anything is removed,
 * the exact documents are written to a timestamped JSON file under `backups/`
 * so an accidental click can always be restored.
 *
 * The backup is mandatory by default. Setting `BACKUP_BEFORE_DELETE=off` is an
 * explicit opt-out for environments where the filesystem is read-only; doing so
 * gives up the recovery guarantee, so leave it unset in normal deployments.
 */
const DEFAULT_BACKUP_DIR = path.join(process.cwd(), "backups");

export function deletionBackupsDisabled(): boolean {
  return process.env.BACKUP_BEFORE_DELETE?.trim().toLowerCase() === "off";
}

export type DeletionBackupInput = {
  area: string;
  requestedBy?: string;
  filters?: Record<string, unknown>;
  documents: Record<string, unknown[]>;
};

export async function writeDeletionBackup(
  input: DeletionBackupInput,
): Promise<string | null> {
  if (deletionBackupsDisabled()) return null;

  const dir = process.env.DATA_BACKUP_DIR?.trim() || DEFAULT_BACKUP_DIR;
  await fs.mkdir(dir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const area = input.area.replace(/[^a-z0-9_-]+/gi, "-");
  const file = path.join(dir, `delete-${area}-${stamp}.json`);
  const counts = Object.fromEntries(
    Object.entries(input.documents).map(([key, value]) => [key, value.length]),
  );

  const body = JSON.stringify(
    { createdAt: new Date().toISOString(), ...input, counts },
    null,
    2,
  );
  await fs.writeFile(file, body, "utf8");
  return file;
}
