/* eslint-disable no-undef */
self.importScripts("/vendor/xlsx.full.min.js");

const norm = (value) => String(value == null ? "" : value)
  .toLowerCase()
  .replace(/\([^)]*\)/g, " ")
  .replace(/[._-]+/g, " ")
  .replace(/[^a-z0-9 ]+/g, "")
  .replace(/\s+/g, " ")
  .trim();

const ALIASES = {
  St_Code: ["st code", "stcode", "student code", "student code no", "student id", "registration no", "registration number", "registration code", "regn no", "reg no", "code"],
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
  Sl_No: ["sl no", "slno", "sl", "s no", "sno", "sr no", "serial no", "serial number"]
};

function buildHeaderIndex(headers) {
  const normalized = (headers || []).map(norm);
  const index = {};
  for (const [field, aliases] of Object.entries(ALIASES)) {
    const position = normalized.findIndex((header) => aliases.includes(header));
    if (position >= 0) index[field] = position;
  }
  return index;
}

function has(index, field) {
  return index[field] !== undefined && index[field] >= 0;
}

function hasAmount(index) {
  return has(index, "Total_Fees") || has(index, "Amt_Paid") || has(index, "Installment_Fee") || has(index, "Admission_Fees");
}

function detectStudentHeaderRow(matrix) {
  const limit = Math.min(matrix.length, 10);
  for (let rowIndex = 0; rowIndex < limit; rowIndex += 1) {
    const index = buildHeaderIndex(matrix[rowIndex] || []);
    if (has(index, "St_Code") && (has(index, "D_O_A") || has(index, "D_O_B"))) return rowIndex;
  }
  return -1;
}

function detectPaymentHeaderRow(matrix) {
  const limit = Math.min(matrix.length, 10);
  for (let rowIndex = 0; rowIndex < limit; rowIndex += 1) {
    const index = buildHeaderIndex(matrix[rowIndex] || []);
    if (has(index, "St_Code") && has(index, "MR_No") && has(index, "D_O_P") && hasAmount(index)) return rowIndex;
  }
  return -1;
}

function mapRows(matrix, headerRow, sheetName) {
  const index = buildHeaderIndex(matrix[headerRow] || []);
  const entries = Object.entries(index);
  const rows = [];
  for (let rowIndex = headerRow + 1; rowIndex < matrix.length; rowIndex += 1) {
    const cells = matrix[rowIndex] || [];
    if (!cells.some((cell) => String(cell == null ? "" : cell).trim() !== "")) continue;
    const row = { __row: rowIndex + 1, __sheet: sheetName };
    let populated = false;
    for (const [field, column] of entries) {
      const cell = cells[column] == null ? "" : cells[column];
      row[field] = cell;
      if (String(cell).trim() !== "") populated = true;
    }
    if (!populated) continue;
    if (!String(row.Sl_No || "").trim() && !String(row.St_Code || "").trim() && !String(row.St_Name || "").trim()) continue;
    if (!String(row.St_Code || "").trim() && !String(row.St_Name || "").trim()) continue;
    rows.push(row);
  }
  return rows;
}

self.onmessage = (event) => {
  try {
    const buffer = event.data.buffer;
    const workbook = self.XLSX.read(new Uint8Array(buffer), { type: "array", cellDates: false });
    let studentSheet = null;
    let studentRows = [];
    let feeRows = [];
    const feeSheets = [];

    for (const name of workbook.SheetNames) {
      const sheet = workbook.Sheets[name];
      // blankrows:true keeps matrix indices aligned with real Excel rows so
      // __row points at the source file even after title/blank rows.
      const matrix = self.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true, blankrows: true });
      if (!matrix.length) continue;

      const studentHeaderRow = detectStudentHeaderRow(matrix);
      const paymentHeaderRow = detectPaymentHeaderRow(matrix);

      if (studentHeaderRow >= 0 && !studentSheet) {
        studentSheet = name;
        studentRows = mapRows(matrix, studentHeaderRow, name);
      }
      // Every payment sheet is imported, not just the first one, so multi-day
      // daily lists keep all of their receipts.
      if (paymentHeaderRow >= 0) {
        feeSheets.push(name);
        feeRows = feeRows.concat(mapRows(matrix, paymentHeaderRow, name));
      }
    }

    self.postMessage({
      ok: true,
      sheetNames: workbook.SheetNames,
      studentSheet,
      feeSheet: feeSheets[0] || null,
      feeSheets,
      studentRows,
      feeRows
    });
  } catch (error) {
    self.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};
