import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { endOfIstDayExclusive, istDateKey, startOfIstDay } from "@/lib/ist-date";
import { normalizeFeePayment } from "@/lib/fees/fee-ledger";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Cell = string | number;
type ReportSpec = {
  title: string;
  headers: string[];
  rows: Cell[][];
  totalRow?: Cell[];
  summary?: Cell[][];
  landscape: boolean;
};

const REPORTS = ["payment-list", "admission-list"] as const;
type ReportName = (typeof REPORTS)[number];

const BORDER = { style: "thin" as const, color: { argb: "FF000000" } };
const ALL_BORDERS = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER };
const HEADER_FILL = "FFF0F0F0";

function istTodayKey(): string {
  return istDateKey(new Date());
}

function isDateKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function resolveRange(url: URL): { from: string; to: string; start: Date; end: Date } {
  const today = istTodayKey();
  const from = isDateKey(url.searchParams.get("from")) ? (url.searchParams.get("from") as string) : today;
  const to = isDateKey(url.searchParams.get("to")) ? (url.searchParams.get("to") as string) : from;
  const start = startOfIstDay(from) ?? new Date();
  let end = endOfIstDayExclusive(to);
  if (!end || end <= start) end = new Date(start.getTime() + 86400000);
  return { from, to, start, end };
}

/** DD/MM/YYYY for headings. */
function headingDate(key: string): string {
  const [year, month, day] = key.split("-");
  return `${day}/${month}/${year}`;
}

/** DD-MM-YYYY for data cells. */
function cellDate(key: string): string {
  if (!key) return "";
  const [year, month, day] = key.split("-");
  if (!year || !month || !day) return key;
  return `${day}-${month}-${year}`;
}

function rangeTitle(from: string, to: string): string {
  return from === to ? headingDate(from) : `${headingDate(from)} to ${headingDate(to)}`;
}

const SHORT_HEADS = [
  { key: "registrationFee", short: "REG FEE" },
  { key: "labCharge", short: "LAB CHARGE" },
  { key: "lateFine", short: "LATE FINE" },
  { key: "examFee", short: "EXAM_FEE" },
  { key: "idCard", short: "ID_CARD" },
  { key: "kits", short: "KITS" },
  { key: "certificateCorrection", short: "CERTIFICATE CR" },
] as const;

function othersCell(fees: Record<string, number>, hideZero: boolean): string {
  const value = (key: string) => {
    const amount = Number(fees[key] ?? 0);
    return hideZero && amount === 0 ? null : amount;
  };
  const line = (keys: string[]) => {
    const parts = keys
      .map((key) => {
        const amount = value(key);
        if (amount === null) return null;
        const short = SHORT_HEADS.find((head) => head.key === key)?.short ?? key;
        return `${short}:- ${amount}`;
      })
      .filter((part): part is string => part !== null);
    return parts.join(" , ");
  };
  const lines = [
    line(["registrationFee", "labCharge", "lateFine"]),
    line(["examFee", "idCard"]),
    line(["kits", "certificateCorrection"]),
  ].filter(Boolean);
  return lines.length ? lines.join("\n") : "—";
}

async function paymentList(url: URL): Promise<ReportSpec> {
  const { from, to, start, end } = resolveRange(url);
  const hideZero = url.searchParams.get("hideZero") === "1";
  const payments = await FeePayment.find({ paymentDate: { $gte: start, $lt: end } })
    .sort({ paymentDate: 1, normalizedMrNo: 1, mrNo: 1 })
    .limit(20000)
    .lean();

  const rows: Cell[][] = [];
  let grandTotal = 0;
  let cash = 0;
  let online = 0;
  let other = 0;

  payments.forEach((payment, index) => {
    const normalized = normalizeFeePayment(payment as never, { legacyFallback: "installment" });
    const admissionFee = normalized.admissionFee;
    const installment = normalized.installmentFee;
    const total = normalized.amountPaid || normalized.mainFeeTotal + normalized.otherFeesTotal;
    grandTotal += total;
    if (normalized.paymentMode === "CASH") cash += total;
    else if (normalized.paymentMode === "ONLINE") online += total;
    else other += total;
    rows.push([
      index + 1,
      String(payment.stCode ?? ""),
      String(payment.studentNameClean || payment.rawStudentName || ""),
      String(payment.course ?? ""),
      String(payment.mrNo ?? ""),
      cellDate(normalized.paymentDateKey),
      normalized.paymentMode === "UNKNOWN" ? "" : normalized.paymentMode,
      admissionFee,
      installment,
      othersCell(normalized.otherFees as unknown as Record<string, number>, hideZero),
      total,
    ]);
  });

  const totalRow: Cell[] = ["", "", "", "", "", "", "", "", "", "Total-", grandTotal];
  const summary: Cell[][] = [
    ["CASH PAYMENT-", cash],
    ["ONLINE PAYMENT-", online],
  ];
  if (other > 0) summary.push(["MODE NOT RECORDED-", other]);

  return {
    title: `STUDENT PAYMENT LIST (${rangeTitle(from, to)})`,
    headers: [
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
    ],
    rows,
    totalRow,
    summary,
    landscape: true,
  };
}

function sexLabel(value: unknown): string {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return "";
  if (raw === "m" || raw === "male" || raw === "boy") return "Male";
  if (raw === "f" || raw === "female" || raw === "girl") return "Female";
  return String(value ?? "").trim();
}

async function admissionList(url: URL): Promise<ReportSpec> {
  const { from, to, start, end } = resolveRange(url);
  const students = await Student.find({ status: { $ne: "ARCHIVED" }, archived: { $ne: true }, admissionDate: { $gte: start, $lt: end } })
    .sort({ admissionDate: 1, stCodeNumeric: 1, stCode: 1 })
    .limit(20000)
    .select("stCode cleanName fullName studentName sex gender fatherName fatherOrHusbandName primaryPhone studentMobile phone course courseName formNo formNumber registrationNoHo registrationNoAec")
    .lean();

  const rows: Cell[][] = students.map((student, index) => [
    index + 1,
    String(student.stCode ?? ""),
    String(student.cleanName || student.fullName || student.studentName || ""),
    sexLabel(student.sex || student.gender),
    String(student.fatherName || student.fatherOrHusbandName || ""),
    String(student.primaryPhone || student.studentMobile || student.phone || ""),
    String(student.course || student.courseName || ""),
    String(
      student.formNo ||
        student.formNumber ||
        student.registrationNoHo ||
        student.registrationNoAec ||
        student.stCode ||
        "",
    ),
  ]);

  return {
    title: `List of Student Admission(${rangeTitle(from, to)})`,
    headers: ["Sl No", "St_Code", "St_Name", "Sex", "Father", "Ph No.", "Course", "Reg_No"],
    rows,
    totalRow: ["", "", "", "", "TOTAL-", students.length, "", ""],
    landscape: false,
  };
}

function addWorksheet(workbook: ExcelJS.Workbook, spec: ReportSpec) {
  const sheet = workbook.addWorksheet("Report");
  const columns = spec.headers.length;

  sheet.mergeCells(1, 1, 1, columns);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = spec.title;
  titleCell.font = { name: "Arial", size: 13, bold: true };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 26;

  const headerRow = sheet.getRow(2);
  spec.headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    cell.font = { name: "Arial", size: 10, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = ALL_BORDERS;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  });

  spec.rows.forEach((values, rowIndex) => {
    const row = sheet.getRow(rowIndex + 3);
    values.forEach((value, columnIndex) => {
      const cell = row.getCell(columnIndex + 1);
      cell.value = value;
      cell.font = { name: "Arial", size: 10 };
      cell.border = ALL_BORDERS;
      cell.alignment = {
        horizontal: columnIndex === 9 ? "left" : typeof value === "number" ? "right" : "center",
        vertical: "middle",
        wrapText: columnIndex === 9,
      };
      if (typeof value === "number") cell.numFmt = "#,##0";
    });
  });

  let cursor = spec.rows.length + 3;
  if (spec.totalRow) {
    const row = sheet.getRow(cursor);
    spec.totalRow.forEach((value, columnIndex) => {
      const cell = row.getCell(columnIndex + 1);
      cell.value = value;
      cell.font = { name: "Arial", size: 10, bold: true };
      cell.border = ALL_BORDERS;
      cell.alignment = {
        horizontal: typeof value === "number" ? "right" : "center",
        vertical: "middle",
      };
      if (typeof value === "number") cell.numFmt = "#,##0";
    });
    cursor += 1;
  }

  if (spec.summary?.length) {
    cursor += 1;
    for (const [label, value] of spec.summary) {
      const row = sheet.getRow(cursor);
      const labelCell = row.getCell(3);
      const valueCell = row.getCell(4);
      labelCell.value = label;
      valueCell.value = value;
      labelCell.font = { name: "Arial", size: 10, bold: true };
      valueCell.font = { name: "Arial", size: 10, bold: true };
      labelCell.border = ALL_BORDERS;
      valueCell.border = ALL_BORDERS;
      labelCell.alignment = { horizontal: "right" };
      valueCell.alignment = { horizontal: "right" };
      valueCell.numFmt = "#,##0";
      cursor += 1;
    }
  }

  sheet.columns = spec.headers.map((header, index) => ({
    width:
      header === "Others"
        ? 42
        : header === "Student Name" || header === "St_Name"
          ? 30
          : header === "Course"
            ? 22
            : 15,
  }));
  sheet.pageSetup = {
    paperSize: 9,
    orientation: spec.landscape ? "landscape" : "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
  };
}

export async function GET(request: Request, { params }: { params: Promise<{ report: string }> }) {
  try {
    await requirePermission("students.read");
    await connectToDatabase();
    const { report } = await params;
    if (!(REPORTS as readonly string[]).includes(report)) {
      return NextResponse.json({ ok: false, error: "UNKNOWN_REPORT" }, { status: 404 });
    }
    const url = new URL(request.url);
    const spec = report === "payment-list" ? await paymentList(url) : await admissionList(url);

    if (url.searchParams.get("format") === "xlsx") {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "RCLD ISLAMPUR ERP";
      workbook.created = new Date();
      addWorksheet(workbook, spec);
      const buffer = await workbook.xlsx.writeBuffer();
      const { from, to } = resolveRange(url);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="rcld-${report}-${from}-to-${to}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({
      ok: true,
      report,
      title: spec.title,
      headers: spec.headers,
      rows: spec.rows,
      totalRow: spec.totalRow ?? null,
      summary: spec.summary ?? null,
      landscape: spec.landscape,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "REPORT_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
