/**
 * The single "Student Code / Reg No." used on fee registers and batch sheets.
 *
 * Priority is fixed so the printed sheet always matches the institute's fee
 * sheet: normalized code → ST code → registration number → enrollment number →
 * form number. An empty string is never used as a code.
 *
 * Pure helper: no database access, safe on the server and the client.
 */

export type StudentCodeLike = {
  normalizedStCode?: unknown;
  stCode?: unknown;
  regnNo?: unknown;
  enrollmentNo?: unknown;
  formNo?: unknown;
  studentNumber?: unknown;
  studentCode?: unknown;
};

export function resolveStudentCode(student: StudentCodeLike): string {
  for (const value of [
    student.normalizedStCode,
    student.stCode,
    student.regnNo,
    student.enrollmentNo,
    student.formNo,
  ]) {
    const code = String(value ?? "").trim();
    if (code) return code;
  }
  return "";
}

/** Student code with a safe display fallback for tables/sheets. */
export function displayStudentCode(student: StudentCodeLike): string {
  return resolveStudentCode(student) || "—";
}
