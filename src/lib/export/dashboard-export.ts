import ExcelJS from "exceljs";
import {
  exportFileName,
  rangeHeading,
  type DashboardExportType,
  type ExportRange,
} from "@/lib/export/export-labels";
import {
  appendPaymentListSheet,
  type PaymentListRow,
} from "@/lib/export/payment-list-export";

export { dashDate, exportFileName, rangeHeading, slashDate } from "@/lib/export/export-labels";
export type { DashboardExportType, ExportRange } from "@/lib/export/export-labels";
export type { PaymentListRow };

export type AdmissionExportRow = {
  stCode: string;
  name: string;
  sex: string;
  father: string;
  phone: string;
  course: string;
  regNo: string;
};

const THIN = { style: "thin" as const, color: { argb: "FF000000" } };
const ALL_BORDERS = { top: THIN, left: THIN, bottom: THIN, right: THIN } as const;
const FONT = "Calibri";

const ADMISSION_HEADERS = ["Sl No", "St_Code", "St_Name", "Sex", "Father", "Ph No.", "Course", "Reg_No"];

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

function applyHeaderRow(sheet: ExcelJS.Worksheet, headers: string[]) {
  const row = sheet.getRow(2);
  row.height = 22;
  headers.forEach((header, index) => {
    const cell = row.getCell(index + 1);
    cell.value = header;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = ALL_BORDERS;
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
  applyHeaderRow(sheet, ADMISSION_HEADERS);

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
      cell.border = ALL_BORDERS;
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
  label.border = ALL_BORDERS;
  const count = totalRow.getCell(6);
  count.value = rows.length
    ? { formula: `COUNTA(B3:B${lastDataRow})`, result: rows.length }
    : 0;
  count.font = { name: FONT, size: 11 };
  count.alignment = { horizontal: "right", vertical: "middle" };
  count.border = ALL_BORDERS;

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

/**
 * Both the Dashboard ("Export Payments" / "Export Both") and the fee-entry
 * screen go through the same Student Payment List sheet, so layouts, Others
 * labels, transaction IDs and the synopsis never drift apart.
 */
export function buildDashboardWorkbook(input: {
  type: DashboardExportType;
  range: ExportRange;
  admissions: AdmissionExportRow[];
  payments: PaymentListRow[];
}): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "RCLD ISLAMPUR ERP";
  workbook.created = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;
  if (input.type === "admissions" || input.type === "both") {
    buildAdmissionSheet(workbook, input.admissions, input.range);
  }
  if (input.type === "payments" || input.type === "both") {
    appendPaymentListSheet(workbook, {
      rows: input.payments,
      rangeLabel: rangeHeading(input.range),
    });
  }
  return workbook;
}
