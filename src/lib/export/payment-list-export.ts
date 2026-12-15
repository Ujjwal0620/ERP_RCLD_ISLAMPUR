import ExcelJS from "exceljs";
import { dashDate, slashDate } from "@/lib/export/export-labels";
import { normalizeFeePayment, normalizePaymentMode } from "@/lib/fees/fee-ledger";

const THIN = { style: "thin" as const, color: { argb: "FF000000" } };
const ALL_BORDERS = { top: THIN, left: THIN, bottom: THIN, right: THIN } as const;
const TITLE_FILL = "FFBFBFBF";
const HEADER_FILL = "FFE7E6E6";
const FONT = "Calibri";

/**
 * One shared row contract for every Student Payment List export: the Dashboard
 * panel, the fee-entry screen and the dashboard workbook all feed this.
 * `paymentDateKey` is an IST date key (YYYY-MM-DD).
 */
export type PaymentListRow = {
  stCode: string;
  name: string;
  course: string;
  mrNo: string;
  paymentDateKey: string;
  paymentMode: string;
  transactionId?: string;
  admissionFee: number;
  installmentFee: number;
  otherFees: Record<string, number>;
  total: number;
};

export type PaymentListExportInput = {
  rows: PaymentListRow[];
  rangeLabel: string;
  /** Worksheet name. Defaults to "Payment List". */
  sheetName?: string;
  /** A1 title. Defaults to "STUDENT PAYMENT LIST (rangeLabel)". */
  title?: string;
  /** Append the SYNOPSIS block (Cash/Online split). Defaults to true. */
  includeSynopsis?: boolean;
};

/** Safe numeric parser: comma-formatted strings and blanks never become NaN. */
export function toNum(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const parsed = Number(value.replace(/,/g, "").trim());
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Others cell: 7 heads in the reference order, plus legacy misc when present. */
const OTHER_DISPLAY_ORDER: Array<{ key: string; label: string }> = [
  { key: "registrationFee", label: "REGISTRATION FEE" },
  { key: "labCharge", label: "LAB CHARGE" },
  { key: "lateFine", label: "LATE FINE" },
  { key: "examFee", label: "EXAM / RE EXAM" },
  { key: "idCard", label: "ID CARD" },
  { key: "kits", label: "KITS" },
  { key: "certificateCorrection", label: "CERTIFICATES" },
  { key: "legacyOther", label: "OTHER" },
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

const text = (value: unknown): string =>
  value === undefined || value === null ? "" : String(value).trim();

const money = (value: unknown): number => round2(Math.max(0, toNum(value)));

/**
 * The DB stores the online reference on `transactionId`; older rows may only
 * carry `referenceNumber`. All of these map to the same printed value.
 */
export function paymentTransactionId(record: Record<string, unknown>): string {
  for (const key of ["transactionId", "utrNumber", "txnId", "utr", "referenceNumber"]) {
    const value = text(record[key]);
    if (value) return value;
  }
  return "";
}

/**
 * Maps one Mongo payment record into a shared export row. Normalisation is the
 * same engine the fee ledger uses, so exports can never disagree with receipts.
 */
export function buildPaymentListRow(
  record: Record<string, unknown>,
  options?: { nameFallback?: string; courseFallback?: string },
): PaymentListRow {
  const normalized = normalizeFeePayment(record as never, { legacyFallback: "installment" });
  const otherFees: Record<string, number> = {
    registrationFee: normalized.otherFees.registrationFee,
    labCharge: normalized.otherFees.labCharge,
    lateFine: normalized.otherFees.lateFine,
    examFee: normalized.otherFees.examFee,
    idCard: normalized.otherFees.idCard,
    kits: normalized.otherFees.kits,
    certificateCorrection: normalized.otherFees.certificateCorrection,
    legacyOther: normalized.otherFees.legacyOther,
  };
  // Legacy receipts whose amountPaid exceeds the decomposed heads keep the
  // difference in Other so the Total column never loses collected money.
  const headTotal = round2(
    normalized.admissionFee +
      normalized.installmentFee +
      Object.values(otherFees).reduce((sum, amount) => sum + money(amount), 0),
  );
  const difference = round2(normalized.amountPaid - headTotal);
  if (difference > 0.5) otherFees.legacyOther = round2(otherFees.legacyOther + difference);
  const total = round2(
    normalized.admissionFee +
      normalized.installmentFee +
      Object.values(otherFees).reduce((sum, amount) => sum + money(amount), 0),
  );

  return {
    stCode: text(record.stCode),
    name: text(record.studentNameClean || record.rawStudentName || options?.nameFallback),
    course: text(record.course || options?.courseFallback),
    mrNo: text(record.mrNo),
    paymentDateKey: text(normalized.paymentDateKey),
    paymentMode: normalizePaymentMode(record.paymentMode ?? record.paymentMethod),
    transactionId: paymentTransactionId(record),
    admissionFee: normalized.admissionFee,
    installmentFee: normalized.installmentFee,
    otherFees,
    total,
  };
}

function rowFeeMap(row: PaymentListRow): Record<string, number> {
  return {
    registrationFee: money(row.otherFees.registrationFee),
    admissionFee: money(row.admissionFee),
    installmentFee: money(row.installmentFee),
    labCharge: money(row.otherFees.labCharge),
    lateFine: money(row.otherFees.lateFine),
    idCard: money(row.otherFees.idCard),
    examFee: money(row.otherFees.examFee),
    certificateCorrection: money(row.otherFees.certificateCorrection),
    kits: money(row.otherFees.kits),
    legacyOther: money(row.otherFees.legacyOther),
  };
}

function othersItems(fees: Record<string, number>): string[] {
  return OTHER_DISPLAY_ORDER.filter((head) => money(fees[head.key]) > 0).map(
    (head) => `${head.label}:- ${money(fees[head.key]).toFixed(2)}`,
  );
}

function buildOthersCell(fees: Record<string, number>): string | null {
  const items = othersItems(fees);
  if (items.length === 0) return null;
  const lines: string[] = [];
  for (let index = 0; index < items.length; index += 2) {
    lines.push(items.slice(index, index + 2).join(" , "));
  }
  return lines.join("\n");
}

function othersLineCount(fees: Record<string, number>): number {
  return Math.max(1, Math.ceil(othersItems(fees).length / 2));
}

/** Shared "Others" cell text, so dashboard tables match the Excel sheet. */
export function paymentOthersText(row: PaymentListRow): string {
  return buildOthersCell(rowFeeMap(row)) ?? "";
}

function modeCellValue(row: PaymentListRow): string {
  if (row.paymentMode !== "CASH") {
    const transactionId = text(row.transactionId);
    return transactionId ? `ONLINE\nTxn ID: ${transactionId}` : "ONLINE";
  }
  return "CASH";
}

function modeLineCount(row: PaymentListRow): number {
  return row.paymentMode === "CASH" || !text(row.transactionId) ? 1 : 2;
}

/** Numeric codes stay numeric (no Excel warning triangles); other codes text. */
function codeValue(value: string): string | number {
  const trimmed = text(value);
  return /^\d{1,15}$/.test(trimmed) ? Number(trimmed) : trimmed;
}

function borderMergedRow(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  fromCol: number,
  toCol: number,
) {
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

const LAST_COLUMN = 11;

/**
 * Appends the exact "STUDENT PAYMENT LIST" sheet (main table + SYNOPSIS) to an
 * existing workbook. Used by the standalone export and the Dashboard workbook.
 */
export function appendPaymentListSheet(
  workbook: ExcelJS.Workbook,
  input: PaymentListExportInput,
): ExcelJS.Worksheet {
  const { rows, rangeLabel, sheetName, title, includeSynopsis = true } = input;
  const sheet = workbook.addWorksheet(sheetName || "Payment List");

  sheet.mergeCells(1, 1, 1, LAST_COLUMN);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = title || `STUDENT PAYMENT LIST (${rangeLabel})`;
  titleCell.font = { name: FONT, size: 14, bold: true };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TITLE_FILL } };
  borderMergedRow(sheet, 1, 1, LAST_COLUMN);
  sheet.getRow(1).height = 26;

  const headers = [
    "Sl No.",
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
  const headerRow = sheet.getRow(2);
  headerRow.height = 30;
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = ALL_BORDERS;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  });

  const synopsisKeys = [...SYNOPSIS_ROWS.map((head) => head.feeKey), "legacyOther"];
  const cashTotals: Record<string, number> = {};
  const onlineTotals: Record<string, number> = {};
  for (const key of synopsisKeys) {
    cashTotals[key] = 0;
    onlineTotals[key] = 0;
  }

  let mainGrandTotal = 0;
  rows.forEach((row, index) => {
    const line = sheet.getRow(index + 3);
    const fees = rowFeeMap(row);
    const total = round2(Object.values(fees).reduce((sum, value) => sum + value, 0));
    mainGrandTotal = round2(mainGrandTotal + total);

    const bucket = row.paymentMode === "CASH" ? cashTotals : onlineTotals;
    for (const key of synopsisKeys) bucket[key] = round2(bucket[key] + fees[key]);

    const othersText = buildOthersCell(fees);
    const modeText = modeCellValue(row);
    line.height = Math.max(
      22,
      Math.max(othersLineCount(fees), modeLineCount(row)) * 16 + 8,
    );

    const values: Array<string | number | null> = [
      index + 1,
      codeValue(row.stCode),
      text(row.name).toUpperCase(),
      text(row.course),
      codeValue(row.mrNo),
      dashDate(row.paymentDateKey),
      modeText,
      money(row.admissionFee),
      money(row.installmentFee),
      othersText,
      total,
    ];

    values.forEach((entry, columnIndex) => {
      const cell = line.getCell(columnIndex + 1);
      cell.value = entry;
      cell.font = { name: FONT, size: 10.5 };
      cell.border = ALL_BORDERS;
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: columnIndex >= 6 };
      if (typeof entry === "number") cell.numFmt = "#,##0.00";
      if (columnIndex === 0) cell.numFmt = "0";
      if (columnIndex === 1 || columnIndex === 4) {
        cell.numFmt = typeof entry === "number" ? "0" : "@";
      }
    });
  });

  const lastDataRow = rows.length + 2;
  const mainTotalRow = lastDataRow + 1;
  const totalRow = sheet.getRow(mainTotalRow);
  totalRow.height = 22;
  // The reference workbook prints the footer label in column A and the SUM in K.
  const totalLabel = totalRow.getCell(1);
  totalLabel.value = "TOTAL -";
  totalLabel.font = { name: FONT, size: 11, bold: true };
  totalLabel.alignment = { horizontal: "center", vertical: "middle" };
  totalLabel.border = ALL_BORDERS;
  const totalValue = totalRow.getCell(11);
  totalValue.value = rows.length
    ? { formula: `SUM(K3:K${lastDataRow})`, result: mainGrandTotal }
    : 0;
  totalValue.font = { name: FONT, size: 11, bold: true };
  totalValue.alignment = { horizontal: "center", vertical: "middle" };
  totalValue.border = ALL_BORDERS;
  totalValue.numFmt = "#,##0.00";

  // --- SYNOPSIS (columns C..F) ---------------------------------------------
  if (!includeSynopsis) {
    [7, 12, 26, 18, 12, 18, 22, 16, 14, 46, 14].forEach((width, index) => {
      sheet.getColumn(index + 1).width = width;
    });
    setPrintSetup(sheet, "K", mainTotalRow);
    return sheet;
  }
  const spacerRow = mainTotalRow + 1;
  const synTitleRow = spacerRow + 1;
  const synHeaderRow = synTitleRow + 1;
  const synStartRow = synHeaderRow + 1;

  const synopsisRows = [...SYNOPSIS_ROWS];
  // Legacy misc only appears when a historical receipt actually carried it.
  if (cashTotals.legacyOther > 0 || onlineTotals.legacyOther > 0) {
    synopsisRows.push({ no: synopsisRows.length + 1, label: "Other", feeKey: "legacyOther" });
  }
  const synEndRow = synStartRow + synopsisRows.length - 1;
  const synTotalRow = synEndRow + 1;
  const synGrandTotalRow = synTotalRow + 1;

  sheet.mergeCells(synTitleRow, 3, synTitleRow, 6);
  const synTitle = sheet.getCell(synTitleRow, 3);
  synTitle.value = "SYNOPSIS";
  synTitle.font = { name: FONT, size: 12, bold: true };
  synTitle.alignment = { horizontal: "center", vertical: "middle" };
  synTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TITLE_FILL } };
  borderMergedRow(sheet, synTitleRow, 3, 6);
  sheet.getRow(synTitleRow).height = 22;

  const synHeaders = ["Sl No", "Particulars of fees", "Cash", "Online"];
  const synHeaderRowRef = sheet.getRow(synHeaderRow);
  synHeaderRowRef.height = 20;
  synHeaders.forEach((header, index) => {
    const cell = synHeaderRowRef.getCell(3 + index);
    cell.value = header;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = ALL_BORDERS;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  });

  synopsisRows.forEach((head, index) => {
    const rowNumber = synStartRow + index;
    const line = sheet.getRow(rowNumber);
    line.height = 18;

    const noCell = line.getCell(3);
    noCell.value = head.no;
    noCell.font = { name: FONT, size: 10.5 };
    noCell.alignment = { horizontal: "center", vertical: "middle" };
    noCell.border = ALL_BORDERS;
    noCell.numFmt = "0";

    const labelCell = line.getCell(4);
    labelCell.value = head.label;
    labelCell.font = { name: FONT, size: 10.5 };
    labelCell.alignment = { horizontal: "center", vertical: "middle" };
    labelCell.border = ALL_BORDERS;

    const cashCell = line.getCell(5);
    const cashValue = cashTotals[head.feeKey] ?? 0;
    cashCell.value = cashValue > 0 ? cashValue : null;
    cashCell.font = { name: FONT, size: 10.5 };
    cashCell.alignment = { horizontal: "center", vertical: "middle" };
    cashCell.border = ALL_BORDERS;
    cashCell.numFmt = "#,##0.00";

    const onlineCell = line.getCell(6);
    const onlineValue = onlineTotals[head.feeKey] ?? 0;
    onlineCell.value = onlineValue > 0 ? onlineValue : null;
    onlineCell.font = { name: FONT, size: 10.5 };
    onlineCell.alignment = { horizontal: "center", vertical: "middle" };
    onlineCell.border = ALL_BORDERS;
    onlineCell.numFmt = "#,##0.00";
  });

  const totalCash = round2(
    Object.values(cashTotals).reduce((sum, value) => sum + value, 0),
  );
  const totalOnline = round2(
    Object.values(onlineTotals).reduce((sum, value) => sum + value, 0),
  );

  const synTotal = sheet.getRow(synTotalRow);
  synTotal.height = 20;
  const synTotalLabel = synTotal.getCell(4);
  synTotalLabel.value = "Total";
  synTotalLabel.font = { name: FONT, size: 11, bold: true };
  synTotalLabel.alignment = { horizontal: "center", vertical: "middle" };
  synTotalLabel.border = ALL_BORDERS;

  const synTotalCash = synTotal.getCell(5);
  synTotalCash.value = rows.length
    ? { formula: `SUM(E${synStartRow}:E${synEndRow})`, result: totalCash }
    : 0;
  synTotalCash.font = { name: FONT, size: 11, bold: true };
  synTotalCash.alignment = { horizontal: "center", vertical: "middle" };
  synTotalCash.border = ALL_BORDERS;
  synTotalCash.numFmt = "#,##0.00";

  const synTotalOnline = synTotal.getCell(6);
  synTotalOnline.value = rows.length
    ? { formula: `SUM(F${synStartRow}:F${synEndRow})`, result: totalOnline }
    : 0;
  synTotalOnline.font = { name: FONT, size: 11, bold: true };
  synTotalOnline.alignment = { horizontal: "center", vertical: "middle" };
  synTotalOnline.border = ALL_BORDERS;
  synTotalOnline.numFmt = "#,##0.00";

  const grandRow = sheet.getRow(synGrandTotalRow);
  grandRow.height = 20;
  const grandLabel = grandRow.getCell(4);
  grandLabel.value = "Grand Total";
  grandLabel.font = { name: FONT, size: 11, bold: true };
  grandLabel.alignment = { horizontal: "center", vertical: "middle" };
  grandLabel.border = ALL_BORDERS;

  sheet.mergeCells(synGrandTotalRow, 5, synGrandTotalRow, 6);
  const grandValue = sheet.getCell(synGrandTotalRow, 5);
  grandValue.value = rows.length
    ? {
        formula: `SUM(E${synTotalRow}:F${synTotalRow})`,
        result: round2(totalCash + totalOnline),
      }
    : 0;
  grandValue.font = { name: FONT, size: 11, bold: true };
  grandValue.alignment = { horizontal: "center", vertical: "middle" };
  grandValue.border = ALL_BORDERS;
  grandValue.numFmt = "#,##0.00";
  sheet.getCell(synGrandTotalRow, 6).border = ALL_BORDERS;

  [7, 12, 26, 18, 12, 18, 22, 16, 14, 46, 14].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });

  setPrintSetup(sheet, "K", synGrandTotalRow);
  return sheet;
}

const VALID_DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function mrSortValue(row: PaymentListRow): number {
  const digits = text(row.mrNo).replace(/[^0-9]/g, "");
  return digits ? Number(digits) : Number.MAX_SAFE_INTEGER;
}

/** Within a daily sheet receipts are listed by MR No. (numeric when possible). */
function compareByMrNo(a: PaymentListRow, b: PaymentListRow): number {
  const diff = mrSortValue(a) - mrSortValue(b);
  if (diff !== 0) return diff;
  return (
    text(a.mrNo).localeCompare(text(b.mrNo)) ||
    text(a.stCode).localeCompare(text(b.stCode))
  );
}

type DatedGroup = { dateKey: string; rows: PaymentListRow[] };

function groupRowsByDate(rows: PaymentListRow[]): DatedGroup[] {
  const groups = new Map<string, PaymentListRow[]>();
  for (const row of rows) {
    const key = VALID_DATE_KEY.test(row.paymentDateKey) ? row.paymentDateKey : "";
    const bucket = groups.get(key);
    if (bucket) bucket.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, groupRows]) => ({ dateKey, rows: [...groupRows].sort(compareByMrNo) }));
}

/** Optional cross-date Summary sheet (receipts + money per payment date). */
function appendSummarySheet(workbook: ExcelJS.Workbook, groups: DatedGroup[]): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet("Summary");
  const lastColumn = 7;
  sheet.mergeCells(1, 1, 1, lastColumn);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = "STUDENT PAYMENT LIST SUMMARY";
  titleCell.font = { name: FONT, size: 14, bold: true };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TITLE_FILL } };
  borderMergedRow(sheet, 1, 1, lastColumn);
  sheet.getRow(1).height = 26;

  const headers = ["Sl No", "Date", "Receipts", "Admission", "Installment", "Others", "Total"];
  const headerRow = sheet.getRow(2);
  headerRow.height = 24;
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = ALL_BORDERS;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  });

  const totals = { receipts: 0, admission: 0, installment: 0, others: 0, total: 0 };
  groups.forEach((group, index) => {
    const fees = group.rows.map(rowFeeMap);
    const admission = round2(fees.reduce((sum, fee) => sum + fee.admissionFee, 0));
    const installment = round2(fees.reduce((sum, fee) => sum + fee.installmentFee, 0));
    const others = round2(
      fees.reduce(
        (sum, fee) =>
          sum +
          money(fee.registrationFee) +
          money(fee.labCharge) +
          money(fee.lateFine) +
          money(fee.idCard) +
          money(fee.examFee) +
          money(fee.kits) +
          money(fee.certificateCorrection) +
          money(fee.legacyOther),
        0,
      ),
    );
    const total = round2(group.rows.reduce((sum, row) => sum + money(row.total), 0));
    totals.receipts += group.rows.length;
    totals.admission = round2(totals.admission + admission);
    totals.installment = round2(totals.installment + installment);
    totals.others = round2(totals.others + others);
    totals.total = round2(totals.total + total);

    const line = sheet.getRow(index + 3);
    const values: Array<string | number> = [
      index + 1,
      group.dateKey ? slashDate(group.dateKey) : "Undated",
      group.rows.length,
      admission,
      installment,
      others,
      total,
    ];
    values.forEach((entry, columnIndex) => {
      const cell = line.getCell(columnIndex + 1);
      cell.value = entry;
      cell.font = { name: FONT, size: 10.5 };
      cell.border = ALL_BORDERS;
      cell.alignment = { horizontal: "center", vertical: "middle" };
      if (typeof entry === "number" && columnIndex >= 3) cell.numFmt = "#,##0.00";
    });
  });

  const totalRow = sheet.getRow(groups.length + 3);
  const label = totalRow.getCell(2);
  label.value = "TOTAL -";
  label.font = { name: FONT, size: 11, bold: true };
  label.alignment = { horizontal: "center", vertical: "middle" };
  label.border = ALL_BORDERS;
  const firstData = 3;
  const lastData = groups.length + 2;
  const totalValues = [
    { column: 3, key: "receipts" as const, fmt: "0" },
    { column: 4, key: "admission" as const, fmt: "#,##0.00" },
    { column: 5, key: "installment" as const, fmt: "#,##0.00" },
    { column: 6, key: "others" as const, fmt: "#,##0.00" },
    { column: 7, key: "total" as const, fmt: "#,##0.00" },
  ];
  for (const item of totalValues) {
    const cell = totalRow.getCell(item.column);
    cell.value = groups.length
      ? {
          formula: `SUM(${sheet.getColumn(item.column).letter}${firstData}:${sheet.getColumn(item.column).letter}${lastData})`,
          result: totals[item.key],
        }
      : 0;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = ALL_BORDERS;
    cell.numFmt = item.fmt;
  }

  [7, 16, 12, 14, 14, 14, 14].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  setPrintSetup(sheet, "G", totalRow.number);
  return sheet;
}

/**
 * Builds the date-wise "STUDENT PAYMENT LIST" workbook: one worksheet per IST
 * payment date named `DD-MM-YYYY` (exact 11-column layout), plus an optional
 * Summary sheet. Rows inside each sheet are sorted by MR No.
 */
export function buildPaymentListWorkbook(
  input: PaymentListExportInput & { includeSummary?: boolean },
): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "RCLD ISLAMPUR ERP";
  workbook.created = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;
  const groups = groupRowsByDate(input.rows);
  for (const group of groups) {
    const label = group.dateKey ? slashDate(group.dateKey) : input.rangeLabel;
    appendPaymentListSheet(workbook, {
      rows: group.rows,
      rangeLabel: label,
      sheetName: group.dateKey ? dashDate(group.dateKey) : "Payment List",
      title: `STUDENT PAYMENT LIST (${label})`,
      includeSynopsis: input.includeSynopsis ?? false,
    });
  }
  if (input.includeSummary) appendSummarySheet(workbook, groups);
  return workbook;
}
