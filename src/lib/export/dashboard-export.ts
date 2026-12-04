import ExcelJS from "exceljs";
import {
  dashDate,
  exportFileName,
  rangeHeading,
  slashDate,
  type DashboardExportType,
  type ExportRange,
} from "@/lib/export/export-labels";

export { dashDate, exportFileName, rangeHeading, slashDate };
export type { DashboardExportType, ExportRange };

export type AdmissionExportRow = {
  stCode: string;
  name: string;
  sex: string;
  father: string;
  phone: string;
  course: string;
  regNo: string;
};

export type PaymentExportRow = {
  stCode: string;
  name: string;
  course: string;
  mrNo: string;
  paymentDateKey: string;
  paymentMode: string;
  admissionFee: number;
  installmentFee: number;
  /** All "Other" heads, including registration fee and legacy misc. */
  otherFees: Record<string, number>;
  total: number;
};

const THIN = { style: "thin" as const, color: { argb: "FF000000" } };
const ALL_BORDERS = { top: THIN, left: THIN, bottom: THIN, right: THIN } as const;
const HEADER_FILL = "FFE7E6E6";
const FONT = "Calibri";

const ADMISSION_HEADERS = ["Sl No", "St_Code", "St_Name", "Sex", "Father", "Ph No.", "Course", "Reg_No"];

const PAYMENT_HEADERS = [
  "Sl No",
  "St_Code",
  "Student Name",
  "Course",
  "MR No.",
  "Date of Payment",
  "Mode of payment",
  "Admission Fees",
  "Installment",
  "Others",
  "Total",
];

function money(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.round(Math.max(0, parsed) * 100) / 100 : 0;
}

/**
 * Six fee heads across three fixed lines, exactly as required by the layout.
 * Registration fee / legacy misc amounts only get their own extra line when
 * they are non-zero, so no collected money is ever hidden from the sheet.
 */
export function othersCell(others: Record<string, number>): string {
  const value = (key: string) => money(others[key]);
  const lines = [
    `LAB CHARGE:- ${value("labCharge")} , LATE FINE:- ${value("lateFine")}`,
    `EXAM_FEE:- ${value("examFee")} , ID_CARD:- ${value("idCard")}`,
    `KITS:- ${value("kits")} , CERTIFICATE CR:-${value("certificateCorrection")}`,
  ];
  const registration = value("registrationFee");
  if (registration > 0) lines.push(`REG FEE:- ${registration}`);
  const misc = value("legacyOther");
  if (misc > 0) lines.push(`OTHER:- ${misc}`);
  return lines.join("\n");
}

function borderMergedRow(sheet: ExcelJS.Worksheet, rowNumber: number, columns: number) {
  for (let column = 1; column <= columns; column += 1) {
    sheet.getCell(rowNumber, column).border = ALL_BORDERS;
  }
}

function applyTitle(
  sheet: ExcelJS.Worksheet,
  title: string,
  columns: number,
  height: number,
  bold: boolean,
) {
  sheet.mergeCells(1, 1, 1, columns);
  const cell = sheet.getCell(1, 1);
  cell.value = title;
  cell.font = { name: FONT, size: 18, bold };
  cell.alignment = { horizontal: "center", vertical: "middle" };
  borderMergedRow(sheet, 1, columns);
  sheet.getRow(1).height = height;
}

function applyHeaderRow(
  sheet: ExcelJS.Worksheet,
  headers: string[],
  fill: string | null,
) {
  const row = sheet.getRow(2);
  row.height = 22;
  headers.forEach((header, index) => {
    const cell = row.getCell(index + 1);
    cell.value = header;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = { ...ALL_BORDERS };
    if (fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
  });
}

function setPrintSetup(sheet: ExcelJS.Worksheet, lastColumn: string, lastRow: number) {
  sheet.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printArea: `A1:${lastColumn}${lastRow}`,
    margins: { left: 0.35, right: 0.35, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
  };
}

function setWidths(sheet: ExcelJS.Worksheet, widths: number[]) {
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = Math.max(7, Math.min(48, width));
  });
}

const longest = (values: string[], minimum: number, padding = 2) =>
  Math.max(minimum, ...values.map((value) => String(value ?? "").length + padding));

export function buildAdmissionSheet(
  workbook: ExcelJS.Workbook,
  rows: AdmissionExportRow[],
  range: ExportRange,
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet("Admissions");
  applyTitle(sheet, `List of Student Admission(${rangeHeading(range)})`, 8, 36, true);
  applyHeaderRow(sheet, ADMISSION_HEADERS, null);

  rows.forEach((row, index) => {
    const line = sheet.getRow(index + 3);
    line.height = 20;
    const values: Array<string | number> = [
      index + 1,
      row.stCode,
      row.name,
      row.sex,
      row.father,
      row.phone ? String(row.phone) : "",
      row.course,
      row.regNo,
    ];
    values.forEach((entry, columnIndex) => {
      const cell = line.getCell(columnIndex + 1);
      cell.value = entry;
      cell.font = { name: FONT, size: 11 };
      cell.border = { ...ALL_BORDERS };
      cell.alignment = {
        horizontal: columnIndex === 0 || columnIndex === 5 ? "right" : "left",
        vertical: "middle",
      };
    });
    // Phone is forced to text so long numbers never render as 9.87E+09.
    line.getCell(6).numFmt = "@";
  });

  const lastDataRow = rows.length + 2;
  const totalRow = sheet.getRow(lastDataRow + 2);
  totalRow.height = 22;
  const label = totalRow.getCell(5);
  label.value = "TOTAL-";
  label.font = { name: FONT, size: 11 };
  label.alignment = { horizontal: "left", vertical: "middle" };
  label.border = { ...ALL_BORDERS };
  const count = totalRow.getCell(6);
  count.value = rows.length
    ? { formula: `COUNTA(B3:B${lastDataRow})`, result: rows.length }
    : 0;
  count.font = { name: FONT, size: 11 };
  count.alignment = { horizontal: "right", vertical: "middle" };
  count.border = { ...ALL_BORDERS };

  setWidths(sheet, [
    9,
    longest(rows.map((row) => row.stCode), 12),
    longest(rows.map((row) => row.name), 24, 3),
    longest(rows.map((row) => row.sex), 10),
    longest(rows.map((row) => row.father), 24, 3),
    longest(rows.map((row) => row.phone), 16),
    longest(rows.map((row) => row.course), 16, 3),
    longest(rows.map((row) => row.regNo), 18),
  ]);
  setPrintSetup(sheet, "H", lastDataRow + 2);
  return sheet;
}

export function buildPaymentSheet(
  workbook: ExcelJS.Workbook,
  rows: PaymentExportRow[],
  range: ExportRange,
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet("Payments");
  applyTitle(sheet, `STUDENT PAYMENT LIST (${rangeHeading(range)})`, 11, 32, false);
  applyHeaderRow(sheet, PAYMENT_HEADERS, HEADER_FILL);

  let grandTotal = 0;
  let cashTotal = 0;
  let onlineTotal = 0;

  rows.forEach((row, index) => {
    const line = sheet.getRow(index + 3);
    line.height = 66;
    const rawMode = String(row.paymentMode ?? "").trim().toUpperCase();
    const mode = rawMode === "CASH" ? "CASH" : rawMode ? "ONLINE" : "";
    const total = money(row.total);
    grandTotal = Math.round((grandTotal + total) * 100) / 100;
    if (mode === "CASH") cashTotal = Math.round((cashTotal + total) * 100) / 100;
    if (mode === "ONLINE") onlineTotal = Math.round((onlineTotal + total) * 100) / 100;

    const values: Array<string | number> = [
      index + 1,
      row.stCode,
      row.name,
      row.course,
      row.mrNo,
      dashDate(row.paymentDateKey),
      mode,
      money(row.admissionFee),
      money(row.installmentFee),
      othersCell(row.otherFees),
      total,
    ];
    values.forEach((entry, columnIndex) => {
      const cell = line.getCell(columnIndex + 1);
      cell.value = entry;
      cell.font = { name: FONT, size: 10.5 };
      cell.border = { ...ALL_BORDERS };
      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: columnIndex === 9,
      };
      if (typeof entry === "number") cell.numFmt = "#,##0.00";
      if (columnIndex === 1 || columnIndex === 4) cell.numFmt = "@";
    });
  });

  const lastDataRow = rows.length + 2;

  const totalRow = sheet.getRow(lastDataRow + 1);
  totalRow.height = 20;
  const totalLabel = totalRow.getCell(10);
  totalLabel.value = "Total-";
  totalLabel.font = { name: FONT, size: 11, bold: true };
  totalLabel.alignment = { horizontal: "center", vertical: "middle" };
  totalLabel.border = { ...ALL_BORDERS };
  const totalValue = totalRow.getCell(11);
  totalValue.value = rows.length
    ? { formula: `SUM(K3:K${lastDataRow})`, result: grandTotal }
    : 0;
  totalValue.font = { name: FONT, size: 11 };
  totalValue.alignment = { horizontal: "right", vertical: "middle" };
  totalValue.border = { ...ALL_BORDERS };
  totalValue.numFmt = "#,##0.00";

  const summary = [
    { line: lastDataRow + 2, label: "CASH PAYMENT-", mode: "CASH", result: cashTotal },
    { line: lastDataRow + 3, label: "ONLINE PAYMENT-", mode: "ONLINE", result: onlineTotal },
  ];
  for (const item of summary) {
    const row = sheet.getRow(item.line);
    row.height = 20;
    const name = row.getCell(6);
    name.value = item.label;
    name.font = { name: FONT, size: 11, bold: true };
    name.alignment = { horizontal: "left", vertical: "middle" };
    name.border = { ...ALL_BORDERS };
    const amount = row.getCell(7);
    amount.value = rows.length
      ? {
          formula: `SUMIF(G3:G${lastDataRow},"${item.mode}",K3:K${lastDataRow})`,
          result: item.result,
        }
      : 0;
    amount.font = { name: FONT, size: 11, bold: true };
    amount.alignment = { horizontal: "right", vertical: "middle" };
    amount.border = { ...ALL_BORDERS };
    amount.numFmt = "#,##0.00";
  }

  setWidths(sheet, [
    7,
    longest(rows.map((row) => row.stCode), 10),
    longest(rows.map((row) => row.name), 18, 3),
    longest(rows.map((row) => row.course), 13, 3),
    longest(rows.map((row) => row.mrNo), 10),
    longest(["Date of Payment", ...rows.map((row) => dashDate(row.paymentDateKey))], 18),
    longest(["Mode of payment"], 18),
    longest(["Admission Fees", ...rows.map((row) => money(row.admissionFee).toFixed(2))], 16),
    longest(["Installment"], 13),
    42,
    longest(["Total", ...rows.map((row) => money(row.total).toFixed(2))], 12),
  ]);
  // Column J must stay wide enough for the wrapped Others lines, and column F
  // for the CASH/ONLINE summary labels.
  sheet.getColumn(10).width = 42;
  sheet.getColumn(6).width = Math.max(18, sheet.getColumn(6).width ?? 0);
  setPrintSetup(sheet, "K", lastDataRow + 3);
  return sheet;
}

export function buildDashboardWorkbook(input: {
  type: DashboardExportType;
  range: ExportRange;
  admissions: AdmissionExportRow[];
  payments: PaymentExportRow[];
}): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "RCLD ISLAMPUR ERP";
  workbook.created = new Date();
  if (input.type === "admissions" || input.type === "both") {
    buildAdmissionSheet(workbook, input.admissions, input.range);
  }
  if (input.type === "payments" || input.type === "both") {
    buildPaymentSheet(workbook, input.payments, input.range);
  }
  return workbook;
}
