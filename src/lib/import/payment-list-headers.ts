/**
 * Header detection + column mapping for the "STUDENT PAYMENT LIST" workbook
 * and the legacy 2-sheet template.
 *
 * Excel files in the wild do not always start the table on row 1 (the daily
 * payment list carries a merged title on row 1 and headers on row 2). This
 * module scans the first 10 rows for a usable header row and maps the known
 * aliases onto the canonical field keys used by `normalizeFeeRow`.
 *
 * The browser worker (`public/import-worker.js`) mirrors these aliases and the
 * detection rules because workers cannot import TypeScript modules.
 */

export type SheetRow = Record<string, unknown> & { __row: number; __sheet: string };

export const HEADER_ALIASES: Record<string, string[]> = {
  St_Code: [
    "st code",
    "stcode",
    "student code",
    "student code no",
    "student id",
    "registration no",
    "registration number",
    "registration code",
    "regn no",
    "reg no",
    "code",
  ],
  St_Name: ["st name", "stname", "student name", "name", "applicant name", "full name"],
  D_O_B: ["d o b", "dob", "date of birth", "birth date"],
  Sex: ["sex", "gender"],
  St_Father: ["st father", "father name", "father", "guardian name", "father guardian"],
  Address: ["address", "present address", "full address"],
  Ph_no: ["ph no", "phno", "phone", "phone no", "mobile", "mobile no", "mobile number", "contact no", "contact number"],
  Qualification: ["qualification", "education"],
  Form_no: ["form no", "formno", "form number"],
  D_O_A: ["d o a", "doa", "date of admission", "admission date"],
  Course: ["course", "course name", "program"],
  St_Name_cr: ["st name cr", "student name cr", "name cr"],
  Amt_Paid: ["amt paid", "amtpaid", "amount paid", "paid amount"],
  MR_No: ["mr no", "mrno", "mr", "receipt no", "receipt number", "mr number", "receipt"],
  D_O_P: ["d o p", "dop", "date of payment", "payment date", "paid date", "date of receipt"],
  Mode_Of_Payment: ["mode of payment", "mode", "payment mode", "payment mode txn id", "mode of payment txn id", "payment type", "mode of pay"],
  Txn_ID: ["txn id", "txnid", "txn", "utr", "utr no", "transaction id", "transaction no", "reference no", "reference number"],
  Admission_Fees: ["admission fees", "admission fee", "admission", "adm fees", "adm fee"],
  Installment_Fee: ["installment", "installment fee", "installment fees", "installment amount", "inst", "inst fee"],
  Others_Fees: ["others", "other fees", "other fee", "other", "others fees", "oth", "misc", "misc fees", "other charges", "other amount"],
  Total_Fees: ["total", "total fees", "total fee", "total amount", "total paid", "total received", "grand total", "amount"],
  Sl_No: ["sl no", "slno", "sl", "s no", "sno", "sr no", "serial no", "serial number"],
};

export function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    // Drop units/format hints such as "(DD-MM-YYYY)" or "(₹)".
    .replace(/\([^)]*\)/g, " ")
    .replace(/[._\-/]+/g, " ")
    .replace(/[^a-z0-9 ]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildHeaderIndex(headers: unknown[]): Record<string, number> {
  const normalized = (headers ?? []).map(normalizeHeader);
  const index: Record<string, number> = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const position = normalized.findIndex((header) => aliases.includes(header));
    if (position >= 0) index[field] = position;
  }
  return index;
}

function has(index: Record<string, number>, field: string): boolean {
  return index[field] !== undefined && index[field] >= 0;
}

/** Index of the first row (0-based) that looks like a payment-list header. */
export function detectPaymentHeaderRow(matrix: unknown[][]): number {
  const limit = Math.min(matrix.length, 10);
  for (let rowIndex = 0; rowIndex < limit; rowIndex += 1) {
    const index = buildHeaderIndex(matrix[rowIndex] ?? []);
    const hasAmount = has(index, "Total_Fees") || has(index, "Amt_Paid") || has(index, "Installment_Fee") || has(index, "Admission_Fees");
    if (has(index, "St_Code") && has(index, "MR_No") && has(index, "D_O_P") && hasAmount) return rowIndex;
  }
  return -1;
}

/** Index of the first row (0-based) that looks like a student-master header. */
export function detectStudentHeaderRow(matrix: unknown[][]): number {
  const limit = Math.min(matrix.length, 10);
  for (let rowIndex = 0; rowIndex < limit; rowIndex += 1) {
    const index = buildHeaderIndex(matrix[rowIndex] ?? []);
    if (has(index, "St_Code") && (has(index, "D_O_A") || has(index, "D_O_B"))) return rowIndex;
  }
  return -1;
}

/**
 * Maps every data row under `headerRow` onto canonical field keys. Footer rows
 * ("TOTAL -"), blank rows and rows without a code/name are dropped. The real
 * Excel row number is preserved in `__row` so conflicts point at the file.
 */
export function mapHeaderRows(matrix: unknown[][], headerRow: number, sheetName: string): SheetRow[] {
  const index = buildHeaderIndex(matrix[headerRow] ?? []);
  const fields = Object.entries(index);
  const rows: SheetRow[] = [];
  for (let rowIndex = headerRow + 1; rowIndex < matrix.length; rowIndex += 1) {
    const cells = matrix[rowIndex] ?? [];
    if (!cells.some((cell) => String(cell ?? "").trim() !== "")) continue;
    const first = String(cells[0] ?? "").trim().toUpperCase();
    if (first.startsWith("TOTAL")) continue;

    const row = { __row: rowIndex + 1, __sheet: sheetName } as SheetRow;
    let populated = false;
    for (const [field, column] of fields) {
      const cell = cells[column] ?? "";
      row[field] = cell;
      if (String(cell).trim() !== "") populated = true;
    }
    if (!populated) continue;
    if (!String(row.Sl_No ?? "").trim() && !String(row.St_Code ?? "").trim() && !String(row.St_Name ?? "").trim()) continue;
    if (!String(row.St_Code ?? "").trim() && !String(row.St_Name ?? "").trim()) continue;
    rows.push(row);
  }
  return rows;
}
