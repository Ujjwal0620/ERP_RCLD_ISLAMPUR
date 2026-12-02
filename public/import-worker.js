/* eslint-disable no-undef */
self.importScripts("/vendor/xlsx.full.min.js");

const norm = (value) => String(value == null ? "" : value).toLowerCase().replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim();

const ALIASES = {
  St_Code: ["st code", "student code", "regn no", "registration no", "registration number", "code", "stcode"],
  St_Name: ["st name", "student name", "name", "applicant name", "full name"],
  D_O_B: ["d o b", "dob", "date of birth"],
  Sex: ["sex", "gender", "gender "],
  St_Father: ["st father", "father name", "father", "guardian name"],
  Address: ["address", "present address", "full address"],
  Ph_no: ["ph no", "phone", "phone no", "mobile", "mobile no", "contact no"],
  Qualification: ["qualification", "qualification "],
  Form_no: ["form no", "form number", "formno"],
  D_O_A: ["d o a", "date of admission", "admission date", "doa"],
  Course: ["course", "course name"],
  St_Name_cr: ["st name cr", "student name cr", "name cr"],
  Amt_Paid: ["amt paid", "amount paid", "amount", "paid amount"],
  MR_No: ["mr no", "mr no ", "receipt no", "receipt number", "mrno"],
  D_O_P: ["d o p", "date of payment", "payment date", "dop"]
};

const STUDENT_REQUIRED = ["st code", "d o a"];
const FEE_REQUIRED = ["st code", "amt paid", "mr no", "d o p"];

function detect(headers, required) {
  const normalized = headers.map(norm);
  return required.every((field) => normalized.includes(field));
}

function mapRows(rows, headers) {
  const normalized = headers.map(norm);
  const indexByField = {};
  for (const [field, aliases] of Object.entries(ALIASES)) {
    const index = normalized.findIndex((header) => aliases.includes(header));
    if (index >= 0) indexByField[field] = index;
  }
  return rows.map((cells, offset) => {
    const row = { __row: offset + 2 };
    for (const [field, index] of Object.entries(indexByField)) row[field] = cells[index] == null ? "" : cells[index];
    return row;
  }).filter((row) => Object.keys(indexByField).some((field) => String(row[field] ?? "").trim() !== ""));
}

self.onmessage = (event) => {
  try {
    const buffer = event.data.buffer;
    const workbook = self.XLSX.read(new Uint8Array(buffer), { type: "array", cellDates: false });
    let studentSheet = null;
    let feeSheet = null;
    let studentRows = [];
    let feeRows = [];

    const firstSheet = workbook.SheetNames[0];
    for (const name of workbook.SheetNames) {
      const sheet = workbook.Sheets[name];
      const matrix = self.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true, blankrows: false });
      if (!matrix.length) continue;
      const headers = matrix[0].map((cell) => String(cell ?? ""));
      if (name === firstSheet && detect(headers, STUDENT_REQUIRED)) {
        studentSheet = name;
        studentRows = mapRows(matrix.slice(1), headers);
        continue;
      }
      if (detect(headers, FEE_REQUIRED)) {
        feeSheet = name;
        feeRows = mapRows(matrix.slice(1), headers);
      }
    }
    self.postMessage({ ok: true, sheetNames: workbook.SheetNames, studentSheet, feeSheet, studentRows, feeRows });
  } catch (error) {
    self.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};
