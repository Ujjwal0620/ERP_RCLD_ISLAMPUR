import mongoose from "mongoose";
import Batch from "@/models/Batch";
import Course from "@/models/Course";
import { batchCodesOf } from "@/lib/academics/student-batches";

/**
 * Additive multi-batch membership helpers.
 *
 * A student may belong to several active batches at once. `batchIds` and
 * `batchCodes` are authoritative; the legacy `batchId`, `batchCode` and `batch`
 * columns mirror the primary active batch (`batchIds[0]`). Existing single-batch
 * documents remain valid without any migration.
 *
 * No function here deletes or rewrites fees, payments, attendance or history.
 */

export const ACTIVE_STUDENT_FILTER: Record<string, unknown> = {
  status: { $nin: ["ARCHIVED", "DROPPED_OUT"] },
  archived: { $ne: true },
};

export const LIVE_BATCH_FILTER: Record<string, unknown> = {
  active: { $ne: false },
  status: { $nin: ["COMPLETED", "CANCELLED"] },
};

export type StudentMembershipLike = {
  batch?: unknown;
  batchId?: unknown;
  batchIds?: unknown;
  batchCode?: unknown;
  batchCodes?: unknown;
};

export type BatchCategory = "DIPLOMA" | "CODING" | "SCHOOL";

export const WEEKDAY_NAMES = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
] as const;

export function weekdayNameOfIstDate(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return "";
  const [y, m, d] = dateKey.split("-").map(Number);
  return WEEKDAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export function toObjectId(value: unknown): mongoose.Types.ObjectId | null {
  const text = String(value ?? "").trim();
  return mongoose.isValidObjectId(text) ? new mongoose.Types.ObjectId(text) : null;
}

export function studentBatchIdStrings(student: StudentMembershipLike): string[] {
  const ids = Array.isArray(student.batchIds)
    ? (student.batchIds as unknown[]).map((v) => String(v ?? "").trim())
    : [];
  const direct = String(student.batchId ?? "").trim();
  return [...new Set([...ids, direct].filter((v) => mongoose.isValidObjectId(v)))];
}

export function studentBatchCodeStrings(student: StudentMembershipLike): string[] {
  const codes = Array.isArray(student.batchCodes)
    ? (student.batchCodes as unknown[]).map((v) => String(v ?? "").trim().toUpperCase())
    : [];
  const direct = String(student.batchCode ?? "").trim().toUpperCase();
  return [...new Set([direct, ...codes].filter(Boolean))];
}

/** Resolve all known batch ids to their current code/name/series/category. */
export async function resolveBatchMap(ids: string[]): Promise<Map<string, {
  _id: string;
  code: string;
  name: string;
  series: string[];
  category: BatchCategory;
  courseCode: string;
  courseName: string;
  facultyName: string;
}>> {
  const valid = [...new Set(ids.filter((id) => mongoose.isValidObjectId(id)))];
  const out = new Map<string, {
    _id: string; code: string; name: string; series: string[];
    category: BatchCategory; courseCode: string; courseName: string; facultyName: string;
  }>();
  if (!valid.length) return out;
  const rows = await Batch.find({ _id: { $in: valid.map((id) => new mongoose.Types.ObjectId(id)) } })
    .select("_id code batchCode name series schedule courseCode courseName facultyName")
    .lean();
  const courses = await Course.find({}).select("name code category courseCategory type stream").lean().catch(() => []);
  const courseCategory = new Map<string, BatchCategory>();
  for (const c of courses as Array<Record<string, unknown>>) {
    const cat = classifyCourseCategory(c);
    for (const key of [c.code, c.name].map((v) => String(v ?? "").trim().toLowerCase()).filter(Boolean)) {
      courseCategory.set(key, cat);
    }
  }
  for (const row of rows as Array<Record<string, unknown>>) {
    const id = String(row._id);
    const schedule = Array.isArray(row.schedule) ? (row.schedule as Array<Record<string, unknown>>) : [];
    const series = [...new Set([
      ...(Array.isArray(row.series) ? row.series : []),
      ...schedule.map((s) => String(s.series ?? "").trim().toUpperCase()),
    ].map(String).map((s) => s.trim().toUpperCase()).filter(Boolean))];
    out.set(id, {
      _id: id,
      code: String(row.code || row.batchCode || "").trim().toUpperCase(),
      name: String(row.name || "").trim(),
      series,
      category: classifyBatchCategory({ series, courseCode: row.courseCode, courseName: row.courseName }, courseCategory),
      courseCode: String(row.courseCode || "").trim().toUpperCase(),
      courseName: String(row.courseName || "").trim(),
      facultyName: String(row.facultyName || "").trim(),
    });
  }
  return out;
}

/** Strict series-prefix rule: A/B -> DIPLOMA, C -> CODING, S -> SCHOOL. */
function looksCoding(text: string): boolean {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return false;
  // Explicit coding courses requested by operations.
  if (/\bsm\s*[- ]?[ivx]+\b/.test(t) || /\bsm\s*[1-6]\b/.test(t) || /\bsm[1-6]\b/.test(t)) return true;
  if (/robotic/.test(t)) return true;
  if (/coding|python|web\s*dev|web\s*design|full\s*stack|mern|java\b|c\+\+|c\s*lang|javascript|html|scratch|app\s*dev/.test(t)) return true;
  return false;
}

function looksSchool(text: string): boolean {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return false;
  if (/school|cbse|icse|wbbse/.test(t)) return true;
  if (/\bclass\s*(v|vi|vii|viii|ix|x|xi|xii|[5-9]|1[0-2])\b/.test(t)) return true;
  return false;
}

export function classifyBatchCategory(
  input: { series?: unknown; code?: unknown; batchCode?: unknown; courseCode?: unknown; courseName?: unknown },
  courseCategoryMap?: Map<string, BatchCategory>,
): BatchCategory {
  const codes: string[] = Array.isArray(input.series)
    ? (input.series as unknown[]).map((v) => String(v ?? "").trim().toUpperCase())
    : typeof input.series === "string"
      ? [input.series.trim().toUpperCase()]
      : [];
  const scheduleSeries = codes.filter(Boolean);
  const code = String(input.code || input.batchCode || "").trim().toUpperCase();
  const courseCode = String(input.courseCode ?? "").trim();
  const courseName = String(input.courseName ?? "").trim();
  const mapped = courseCategoryMap?.get(courseCode.toLowerCase()) || courseCategoryMap?.get(courseName.toLowerCase());

  // 1) Explicit Coding (incl. Robotics R-series) first.
  if (scheduleSeries.some((s) => /^[CR]\d+/i.test(s)) || /^[CR]\d+/i.test(code)) return "CODING";
  if (looksCoding(courseCode) || looksCoding(courseName) || looksCoding(code) || mapped === "CODING") return "CODING";

  // 2) Explicit School.
  if (scheduleSeries.some((s) => /^S\d+/i.test(s)) || /^S\d+/i.test(code)) return "SCHOOL";
  if (looksSchool(courseCode) || looksSchool(courseName) || looksSchool(code) || mapped === "SCHOOL") return "SCHOOL";

  // 3) Diploma A/B / default.
  if (scheduleSeries.some((s) => /^[AB]\d*/i.test(s)) || /^[AB]\d*/i.test(code)) return "DIPLOMA";

  const fallbackCourse = classifyCourseCategory({
    code: courseCode,
    name: courseName,
    category: mapped,
  });
  return fallbackCourse || "DIPLOMA";
}

export function classifyCourseCategory(course: Record<string, unknown>): BatchCategory {
  const haystack = [
    course.category, course.courseCategory, course.type, course.stream,
    course.code, course.name,
  ].map((v) => String(v ?? "").trim().toLowerCase()).join(" ");
  if (looksCoding(haystack)) return "CODING";
  if (looksSchool(haystack) || /\bkids\b/.test(haystack)) return "SCHOOL";
  if (/diploma|dom|dca|adca|pgdca|tally|dtp|dfa/.test(haystack)) return "DIPLOMA";
  return "DIPLOMA";
}

/** Produce the canonical additive `$set` payload for student batch membership. */
export function buildMembershipSet(input: {
  ids: string[];
  codes?: string[];
  batchMap?: Map<string, { code: string; name: string }>;
  legacyName?: string;
  status?: string;
  archived?: boolean;
  actorId?: string | mongoose.Types.ObjectId | null;
}) {
  const ids = [...new Set(input.ids.filter((id) => mongoose.isValidObjectId(id)))];
  const map = input.batchMap;
  const derivedCodes = input.codes && input.codes.length
    ? input.codes
    : ids.map((id) => map?.get(id)?.code || "").filter(Boolean);
  const codes = [...new Set(derivedCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean))];
  // Align codes positionally with ids where known so primary code matches primary id.
  const alignedCodes = ids.map((id, index) => map?.get(id)?.code || codes[index] || codes[0] || "");
  const finalCodes = [...new Set(alignedCodes.filter(Boolean))];
  if (!finalCodes.length && codes.length) finalCodes.push(...codes);

  const primaryId = ids[0] || "";
  const primaryCode = finalCodes[0] || "";
  const primaryName = map?.get(primaryId)?.name || (primaryId ? "" : String(input.legacyName || ""));

  const set: Record<string, unknown> = {
    batchIds: ids.map((id) => new mongoose.Types.ObjectId(id)),
    batchCodes: finalCodes,
    batchId: primaryId ? new mongoose.Types.ObjectId(primaryId) : null,
    batchCode: primaryCode,
    batch: primaryName,
  };
  if (input.status) set.status = input.status;
  if (typeof input.archived === "boolean") set.archived = input.archived;
  if (input.actorId && mongoose.isValidObjectId(String(input.actorId))) {
    set.updatedBy = new mongoose.Types.ObjectId(String(input.actorId));
  }
  return set;
}

/** Helper for existing callers that still want code list from a batch-like object. */
export { batchCodesOf };
