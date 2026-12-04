import ExcelJS from "exceljs";

const THIN = { style: "thin" as const, color: { argb: "FF000000" } };
const ALL_BORDERS = { top: THIN, left: THIN, bottom: THIN, right: THIN } as const;
const TITLE_FILL = "FFBFBFBF";
const HEADER_FILL = "FFE7E6E6";
const FONT = "Calibri";

export type PaymentListRow = {
  stCode: string;
  name: string;
  course: string;
  mrNo: string;
  paymentDateKey: string;
  paymentMode: string;
  admissionFee: number;
  installmentFee: number;
  otherFees: Record<string, number>;
  total: number;
};

export type PaymentListExportInput = {
  rows: PaymentListRow[];
  rangeLabel: string;
};

const OTHER_DISPLAY_ORDER: Array<{ key: string; label: string }> = [
  { key: "registrationFee", label: "REGISTRATION FEE" },
  { key: "labCharge", label: "LAB CHARGE" },
  { key: "lateFine", label: "LATE FINE" },
  { key: "examFee", label: "EXAM / RE EXAM" },
  { key: "idCard", label: "ID CARD" },
  { key: "kits", label: "KITS" },
  { key: "certificateCorrection", label: "CERTIFICATES" },
];

const SYNOPSIS_ROWS: Array<{ no: number; label: string; feeKey: string }> = [
  { no: 1, label: "Registration fees", feeKey: "registrationFee" },
  { no: 2, label: "Admission", feeKey: "admissionFee" },
  { no: 3, label: "Installment", feeKey: "installmentFee" },
  { no: 4, label: "Lab Charge", feeKey: "labCharge" },
  { no: 5, label: "Late Fine", feeKey: "lateFine" },
  { no: 6, label: "ID Card", feeKey: "idCard" },
  { no: 7, label: "Exam / Re Exam", feeKey: "examFee" },
  { no: 8, label: "Certificates", feeKey: "certificateCorrection" },
  { no: 9, label: "Kits", feeKey: "kits" },
];

const money = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.round(Math.max(0, parsed) * 100) / 100 : 0;
};

function buildOthersCell(otherFees: Record<string, number>): string {
  const items = OTHER_DISPLAY_ORDER.filter(
    head => money(otherFees[head.key]) > 0
  ).map(head => `${head.label}:- ${money(otherFees[head.key]).toFixed(2)}`);

  if (items.length === 0) return "-";

  const lines: string[] = [];
  for (let i = 0; i < items.length; i += 2) {
    const pair = items.slice(i, i + 2);
    lines.push(pair.join(" , "));
  }
  return lines.join("\n");
}

function othersLineCount(otherFees: Record<string, number>): number {
  const count = OTHER_DISPLAY_ORDER.filter(
    head => money(otherFees[head.key]) > 0
  ).length;
  if (count === 0) return 1;
  return Math.ceil(count / 2);
}

function borderMergedRow(sheet: ExcelJS.Worksheet, rowNumber: number, fromCol: number, toCol: number) {
  for (let column = fromCol; column <= toCol; column += 1) {
    sheet.getCell(rowNumber, column).border = ALL_BORDERS;
  }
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
    sheet.getColumn(index + 1).width = Math.max(7, Math.min(52, width));
  });
}

const longest = (values: string[], minimum: number, padding = 2) =>
  Math.max(minimum, ...values.map((value) => String(value ?? "").length + padding));

export function buildPaymentListWorkbook(input: PaymentListExportInput): ExcelJS.Workbook {
  const { rows, rangeLabel } = input;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "RCLD ISLAMPUR ERP";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Payment List");
  const lastDataCol = 11;

  sheet.mergeCells(1, 1, 1, lastDataCol);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = `STUDENT PAYMENT LIST (${rangeLabel})`;
  titleCell.font = { name: FONT, size: 14, bold: true };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TITLE_FILL } };
  borderMergedRow(sheet, 1, 1, lastDataCol);
  sheet.getRow(1).height = 30;

  const headers = ["Sl No", "St_Code", "Student Name", "Course", "MR No.", "Date of Payment", "Mode of payment", "Admission Fees", "Installment", "Others", "Total"];
  const headerRow = sheet.getRow(2);
  headerRow.height = 22;
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = { ...ALL_BORDERS };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  });

  let grandTotal = 0;
  const cashTotals = new Map<string, number>();
  const onlineTotals = new Map<string, number>();

  for (const head of SYNOPSIS_ROWS) {
    cashTotals.set(head.feeKey, 0);
    onlineTotals.set(head.feeKey, 0);
  }

  rows.forEach((row, index) => {
    const line = sheet.getRow(index + 3);
    const lineCount = Math.max(1, othersLineCount(row.otherFees));
    line.height = 15 + lineCount * 13;

    const mode = row.paymentMode === "CASH" ? "CASH" : "ONLINE";
    const total = money(row.total);
    grandTotal = Math.round((grandTotal + total) * 100) / 100;

    // Split the synopsis strictly by the row's payment mode so cash and online
    // columns each reconcile to their own receipts.
    const modeTotals = mode === "CASH" ? cashTotals : onlineTotals;
    for (const head of SYNOPSIS_ROWS) {
      const feeValue = money(row.otherFees[head.feeKey]);
      if (head.feeKey === "admissionFee") {
        modeTotals.set(head.feeKey, modeTotals.get(head.feeKey)! + money(row.admissionFee));
      } else if (head.feeKey === "installmentFee") {
        modeTotals.set(head.feeKey, modeTotals.get(head.feeKey)! + money(row.installmentFee));
      } else {
        modeTotals.set(head.feeKey, modeTotals.get(head.feeKey)! + feeValue);
      }
    }

    const values: Array<string | number> = [
      index + 1,
      row.stCode,
      String(row.name).toUpperCase(),
      row.course,
      row.mrNo,
      row.paymentDateKey,
      mode,
      money(row.admissionFee),
      money(row.installmentFee),
      buildOthersCell(row.otherFees),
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
  totalValue.value = rows.length ? { formula: `SUM(K3:K${lastDataRow})`, result: grandTotal } : 0;
  totalValue.font = { name: FONT, size: 11, bold: true };
  totalValue.alignment = { horizontal: "center", vertical: "middle" };
  totalValue.border = { ...ALL_BORDERS };
  totalValue.numFmt = "#,##0.00";

  const synopsisStartRow = lastDataRow + 3;
  const synopsisTitleRow = synopsisStartRow;
  const synopsisHeaderRow = synopsisStartRow + 1;
  const synopsisFirstDataRow = synopsisStartRow + 2;
  const synopsisLastDataRow = synopsisStartRow + 10;
  const synopsisTotalRow = synopsisStartRow + 11;
  const synopsisGrandTotalRow = synopsisStartRow + 12;

  sheet.mergeCells(synopsisTitleRow, 3, synopsisTitleRow, 6);
  const synTitle = sheet.getCell(synopsisTitleRow, 3);
  synTitle.value = "SYNOPSIS";
  synTitle.font = { name: FONT, size: 12, bold: true };
  synTitle.alignment = { horizontal: "center", vertical: "middle" };
  synTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TITLE_FILL } };
  borderMergedRow(sheet, synopsisTitleRow, 3, 6);
  sheet.getRow(synopsisTitleRow).height = 22;

  const synHeaders = ["Sl No", "Particulars of fees", "Cash", "Online"];
  const synHeaderRow = sheet.getRow(synopsisHeaderRow);
  synHeaderRow.height = 20;
  synHeaders.forEach((header, index) => {
    const cell = synHeaderRow.getCell(3 + index);
    cell.value = header;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = { ...ALL_BORDERS };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  });

  SYNOPSIS_ROWS.forEach((head, i) => {
    const rowNum = synopsisFirstDataRow + i;
    const line = sheet.getRow(rowNum);
    line.height = 18;

    const noCell = line.getCell(3);
    noCell.value = head.no;
    noCell.font = { name: FONT, size: 10.5 };
    noCell.border = { ...ALL_BORDERS };
    noCell.alignment = { horizontal: "center", vertical: "middle" };

    const labelCell = line.getCell(4);
    labelCell.value = head.label;
    labelCell.font = { name: FONT, size: 10.5 };
    labelCell.border = { ...ALL_BORDERS };
    labelCell.alignment = { horizontal: "center", vertical: "middle" };

    const cashSum = cashTotals.get(head.feeKey) ?? 0;
    const onlineSum = onlineTotals.get(head.feeKey) ?? 0;

    const cashCell = line.getCell(5);
    cashCell.value = rows.length ? { formula: `""`, result: cashSum } : cashSum;
    cashCell.font = { name: FONT, size: 10.5 };
    cashCell.border = { ...ALL_BORDERS };
    cashCell.alignment = { horizontal: "center", vertical: "middle" };
    cashCell.numFmt = "#,##0.00";

    const onlineCell = line.getCell(6);
    onlineCell.value = rows.length ? { formula: `""`, result: onlineSum } : onlineSum;
    onlineCell.font = { name: FONT, size: 10.5 };
    onlineCell.border = { ...ALL_BORDERS };
    onlineCell.alignment = { horizontal: "center", vertical: "middle" };
    onlineCell.numFmt = "#,##0.00";
  });

  const totalRowNum = synopsisTotalRow;
  const totalD = sheet.getCell(totalRowNum, 4);
  totalD.value = "Total";
  totalD.font = { name: FONT, size: 11, bold: true };
  totalD.alignment = { horizontal: "center", vertical: "middle" };
  totalD.border = { ...ALL_BORDERS };

  const totalE = sheet.getCell(totalRowNum, 5);
  totalE.value = rows.length ? { formula: `SUM(E${synopsisFirstDataRow}:E${synopsisLastDataRow})`, result: Array.from(cashTotals.values()).reduce((a, b) => a + b, 0) } : 0;
  totalE.font = { name: FONT, size: 11, bold: true };
  totalE.alignment = { horizontal: "center", vertical: "middle" };
  totalE.border = { ...ALL_BORDERS };
  totalE.numFmt = "#,##0.00";

  const totalF = sheet.getCell(totalRowNum, 6);
  totalF.value = rows.length ? { formula: `SUM(F${synopsisFirstDataRow}:F${synopsisLastDataRow})`, result: Array.from(onlineTotals.values()).reduce((a, b) => a + b, 0) } : 0;
  totalF.font = { name: FONT, size: 11, bold: true };
  totalF.alignment = { horizontal: "center", vertical: "middle" };
  totalF.border = { ...ALL_BORDERS };
  totalF.numFmt = "#,##0.00";

  const grandRowNum = synopsisGrandTotalRow;
  const grandD = sheet.getCell(grandRowNum, 4);
  grandD.value = "Grand Total";
  grandD.font = { name: FONT, size: 11, bold: true };
  grandD.alignment = { horizontal: "center", vertical: "middle" };
  grandD.border = { ...ALL_BORDERS };

  sheet.mergeCells(grandRowNum, 5, grandRowNum, 6);
  const grandEF = sheet.getCell(grandRowNum, 5);
  const grandTotalValue = Array.from(cashTotals.values()).reduce((a, b) => a + b, 0) + Array.from(onlineTotals.values()).reduce((a, b) => a + b, 0);
  grandEF.value = rows.length ? { formula: `SUM(E${synopsisTotalRow}:F${synopsisTotalRow})`, result: grandTotalValue } : grandTotalValue;
  grandEF.font = { name: FONT, size: 11, bold: true };
  grandEF.alignment = { horizontal: "center", vertical: "middle" };
  grandEF.border = { ...ALL_BORDERS };
  grandEF.numFmt = "#,##0.00";
  sheet.getCell(grandRowNum, 6).border = { ...ALL_BORDERS };

  setWidths(sheet, [
    7, 12, 26, 18, 12, 16, 14, 16, 14, 46, 14,
  ]);

  setPrintSetup(sheet, "K", grandRowNum);
  return workbook;
}

export function buildPaymentListFilename(rangeLabel: string): string {
  const safe = rangeLabel.replace(/\//g, "-").replace(/ - /g, "_to_");
  return `Student_Payment_List_${safe}.xlsx`;
}