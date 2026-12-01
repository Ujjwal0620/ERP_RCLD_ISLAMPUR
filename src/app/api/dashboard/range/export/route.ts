import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import FeePayment from "@/models/FeePayment";
import Student from "@/models/Student";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SheetSpec = {
  name: string;
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  totals?: Array<string | number>;
  moneyColumns?: number[];
};

const EXPORT_TYPES = ["admissions-day", "admissions-month", "payments-day", "payments-month", "all"] as const;
type ExportType = (typeof EXPORT_TYPES)[number];

const NAVY = "FF001B65";
const CYAN = "FF5AD9DF";
const PURPLE = "FF8150EF";
const GOLD = "FFFFF4D6";

function resolveRange(url: URL): { from: string; to: string; start: Date; end: Date } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  const istDate = `${get("year")}-${get("month")}-${get("day")}`;
  const isDate = (value: string | null): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const from = isDate(url.searchParams.get("from")) ? (url.searchParams.get("from") as string) : `${get("year")}-${get("month")}-01`;
  const to = isDate(url.searchParams.get("to")) ? (url.searchParams.get("to") as string) : istDate;
  const start = new Date(`${from}T00:00:00.000Z`);
  let end = new Date(`${to}T00:00:00.000Z`);
  end = new Date(end.getTime() + 86400000);
  if (end <= start) end = new Date(start.getTime() + 86400000);
  return { from, to, start, end };
}

function dateOnly(value: unknown): string {
  if (!value) return "";
  const parsed = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

function text(value: unknown): string {
  return value === undefined || value === null ? "" : String(value);
}

function feeStatusOf(totalFee: number, feesPaid: number, dueAmount: number, rawStatus: string): string {
  if ((/paid/i.test(rawStatus) && !/not|un/i.test(rawStatus)) || (totalFee > 0 && dueAmount <= 0)) return "Paid";
  if (/partial/i.test(rawStatus) || feesPaid > 0) return "Partial";
  return "Due";
}

function addSheet(workbook: ExcelJS.Workbook, spec: SheetSpec) {
  const sheet = workbook.addWorksheet(spec.name);
  sheet.getRow(1).values = [spec.title];
  sheet.mergeCells(1, 1, 1, Math.max(1, spec.headers.length));
  const titleRow = sheet.getRow(1);
  titleRow.height = 30;
  titleRow.font = { name: "Arial", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
  titleRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
  titleRow.alignment = { vertical: "middle", horizontal: "left" };

  const headerRow = sheet.getRow(2);
  headerRow.values = spec.headers;
  headerRow.height = 24;
  headerRow.font = { name: "Arial", size: 10, bold: true, color: { argb: "FF001B65" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: CYAN } };
  headerRow.eachCell((cell) => {
    cell.border = { bottom: { style: "medium", color: { argb: PURPLE } } };
  });

  spec.rows.forEach((values, index) => {
    const row = sheet.getRow(index + 3);
    row.values = values;
    row.font = { name: "Arial", size: 10, color: { argb: "FF182338" } };
    row.alignment = { vertical: "top", wrapText: true };
    if (index % 2 === 1) row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F7FB" } };
    spec.moneyColumns?.forEach((column) => {
      row.getCell(column).numFmt = "#,##0";
    });
  });

  let filterEnd = spec.rows.length + 2;
  if (spec.totals) {
    const totalRow = sheet.getRow(spec.rows.length + 3);
    totalRow.values = spec.totals;
    totalRow.font = { name: "Arial", size: 10, bold: true, color: { argb: NAVY } };
    totalRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GOLD } };
    totalRow.eachCell((cell) => {
      cell.border = { top: { style: "medium", color: { argb: PURPLE } } };
    });
    spec.moneyColumns?.forEach((column) => {
      totalRow.getCell(column).numFmt = "#,##0";
    });
    filterEnd = spec.rows.length + 2;
  }

  sheet.columns = spec.headers.map((header, index) => ({
    width: index === 0 ? 16 : header.toLowerCase().includes("student") ? 32 : header.toLowerCase().includes("course") ? 24 : header.toLowerCase().includes("status") ? 12 : 16,
  }));
  sheet.views = [{ state: "frozen", ySplit: 2 }];
  if (spec.rows.length) {
    sheet.autoFilter = { from: { row: 2, column: 1 }, to: { row: filterEnd, column: spec.headers.length } };
  }
}

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    await connectToDatabase();
    const url = new URL(request.url);
    const requested = url.searchParams.get("type") || "all";
    const type: ExportType = (EXPORT_TYPES as readonly string[]).includes(requested) ? (requested as ExportType) : "all";
    const { from, to, start, end } = resolveRange(url);
    const rangeLabel = `${from} to ${to}`;
    const needsAdmissions = type === "admissions-day" || type === "admissions-month" || type === "all";
    const needsPayments = type === "payments-day" || type === "payments-month" || type === "all";

    const [students, payments] = await Promise.all([
      needsAdmissions
        ? Student.find({ admissionDate: { $gte: start, $lt: end } })
            .sort({ admissionDate: 1, stCode: 1 })
            .limit(10000)
            .select("stCode cleanName fullName fatherName course primaryPhone studentMobile admissionDate totalFee totalFeesPaid totalPaid dueAmount feeStatus")
            .lean()
        : Promise.resolve([]),
      needsPayments
        ? FeePayment.find({ paymentDate: { $gte: start, $lt: end } })
            .sort({ paymentDate: 1 })
            .limit(10000)
            .select("stCode studentNameClean rawStudentName course amountPaid paymentDate mrNo paymentMode feeBucket referenceNumber note")
            .lean()
        : Promise.resolve([]),
    ]);

    const admissionRows = students.map((student) => {
      const totalFee = Number(student.totalFee ?? 0);
      const feesPaid = Number(student.totalFeesPaid ?? student.totalPaid ?? 0);
      const dueAmount = Number(student.dueAmount ?? Math.max(0, totalFee - feesPaid));
      return {
        stCode: text(student.stCode),
        name: text(student.cleanName || student.fullName),
        fatherName: text(student.fatherName),
        phone: text(student.primaryPhone || student.studentMobile),
        course: text(student.course),
        admissionDate: dateOnly(student.admissionDate),
        totalFee,
        feesPaid,
        dueAmount,
        feeStatus: feeStatusOf(totalFee, feesPaid, dueAmount, text(student.feeStatus)),
      };
    });
    const admissionTotals = admissionRows.reduce(
      (acc, row) => {
        acc.totalFee += row.totalFee;
        acc.feesPaid += row.feesPaid;
        acc.dueAmount += row.dueAmount;
        return acc;
      },
      { totalFee: 0, feesPaid: 0, dueAmount: 0 },
    );

    const paymentRows = payments.map((payment) => ({
      stCode: text(payment.stCode),
      name: text(payment.studentNameClean || payment.rawStudentName),
      course: text(payment.course),
      amount: Number(payment.amountPaid ?? 0),
      paymentDate: dateOnly(payment.paymentDate),
      mrNo: text(payment.mrNo),
      paymentMode: text(payment.paymentMode),
      feeBucket: text(payment.feeBucket),
      referenceNumber: text(payment.referenceNumber),
      note: text(payment.note),
    }));
    const paymentTotals = paymentRows.reduce((sum, row) => sum + row.amount, 0);

    const specs: SheetSpec[] = [];
    if (type === "admissions-day" || type === "all") {
      specs.push({
        name: "Admissions Day",
        title: `RCLD · Student Admissions (Day wise) · ${rangeLabel}`,
        headers: ["Date", "St_Code", "Student", "Father", "Phone", "Course", "Total Fee", "Paid", "Due", "Status"],
        rows: admissionRows.map((row) => [row.admissionDate, row.stCode, row.name, row.fatherName, row.phone, row.course, row.totalFee, row.feesPaid, row.dueAmount, row.feeStatus]),
        totals: ["TOTAL", `${admissionRows.length} students`, "", "", "", "", admissionTotals.totalFee, admissionTotals.feesPaid, admissionTotals.dueAmount, ""],
        moneyColumns: [7, 8, 9],
      });
    }
    if (type === "admissions-month" || type === "all") {
      specs.push({
        name: "Admissions Month",
        title: `RCLD · Student Admissions (Month wise) · ${rangeLabel}`,
        headers: ["Month", "St_Code", "Student", "Father", "Phone", "Course", "Total Fee", "Paid", "Due", "Status"],
        rows: admissionRows.map((row) => [row.admissionDate.slice(0, 7), row.stCode, row.name, row.fatherName, row.phone, row.course, row.totalFee, row.feesPaid, row.dueAmount, row.feeStatus]),
        totals: ["TOTAL", `${admissionRows.length} students`, "", "", "", "", admissionTotals.totalFee, admissionTotals.feesPaid, admissionTotals.dueAmount, ""],
        moneyColumns: [7, 8, 9],
      });
    }
    if (type === "payments-day" || type === "all") {
      specs.push({
        name: "Payments Day",
        title: `RCLD · Fee Payments (Day wise) · ${rangeLabel}`,
        headers: ["Date", "St_Code", "Student", "Course", "Amount Paid", "Receipt / MR No", "Payment Mode", "Fee Bucket", "Reference No", "Note"],
        rows: paymentRows.map((row) => [row.paymentDate, row.stCode, row.name, row.course, row.amount, row.mrNo, row.paymentMode, row.feeBucket, row.referenceNumber, row.note]),
        totals: ["TOTAL", `${paymentRows.length} receipts`, "", "", paymentTotals, "", "", "", "", ""],
        moneyColumns: [5],
      });
    }
    if (type === "payments-month" || type === "all") {
      specs.push({
        name: "Payments Month",
        title: `RCLD · Fee Payments (Month wise) · ${rangeLabel}`,
        headers: ["Month", "St_Code", "Student", "Course", "Amount Paid", "Receipt / MR No", "Payment Mode", "Fee Bucket", "Reference No", "Note"],
        rows: paymentRows.map((row) => [row.paymentDate.slice(0, 7), row.stCode, row.name, row.course, row.amount, row.mrNo, row.paymentMode, row.feeBucket, row.referenceNumber, row.note]),
        totals: ["TOTAL", `${paymentRows.length} receipts`, "", "", paymentTotals, "", "", "", "", ""],
        moneyColumns: [5],
      });
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "RCLD ISLAMPUR ERP";
    workbook.created = new Date();
    for (const spec of specs) addSheet(workbook, spec);

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `rcld-dashboard-${type}-${from}-to-${to}.xlsx`;
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "EXPORT_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
