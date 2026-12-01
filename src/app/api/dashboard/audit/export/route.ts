import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import FeePayment from "@/models/FeePayment";
import ImportConflict from "@/models/ImportConflict";
import Student from "@/models/Student";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
type SheetSpec = { name: string; title: string; headers: string[]; rows: Array<Array<string | number>> };

const NAVY = "FF001B65";
const CYAN = "FF5AD9DF";
const PURPLE = "FF8150EF";

function text(value: unknown): string {
  return value === undefined || value === null ? "" : String(value);
}

function date(value: unknown): string {
  if (!value) return "";
  const parsed = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

function styleSheet(sheet: ExcelJS.Worksheet, spec: SheetSpec) {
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
  headerRow.eachCell((cell) => { cell.border = { bottom: { style: "medium", color: { argb: PURPLE } } }; });

  spec.rows.forEach((values, index) => {
    const row = sheet.getRow(index + 3);
    row.values = values;
    row.font = { name: "Arial", size: 10, color: { argb: "FF182338" } };
    row.alignment = { vertical: "top", wrapText: true };
    if (index % 2 === 1) row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F7FB" } };
  });

  sheet.columns = spec.headers.map((header, index) => ({
    width: index === 0 ? 18 : header.toLowerCase().includes("name") ? 32 : header.toLowerCase().includes("file") ? 38 : 18
  }));
  sheet.views = [{ state: "frozen", ySplit: 2 }];
  if (spec.rows.length) sheet.autoFilter = { from: { row: 2, column: 1 }, to: { row: spec.rows.length + 2, column: spec.headers.length } };
}

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    await connectToDatabase();
    const requested = new URL(request.url).searchParams.get("type") || "all";
    const type = ["orphans", "nofees", "incomplete", "conflicts", "all"].includes(requested) ? requested : "all";
    const specs: SheetSpec[] = [];

    if (type === "orphans" || type === "all") {
      const rows = await FeePayment.aggregate<Row>([
        { $match: { isMappedToStudent: false } },
        { $group: { _id: "$stCode", name: { $first: "$studentNameClean" }, course: { $first: "$course" }, paymentCount: { $sum: 1 }, total: { $sum: "$amountPaid" }, firstPayment: { $min: "$paymentDate" }, lastPayment: { $max: "$paymentDate" } } },
        { $sort: { total: -1 } },
        { $limit: 2000 }
      ]);
      specs.push({ name: "Orphan Fees", title: "RCLD · Unmapped / Orphan Fees", headers: ["St_Code", "Name from fee sheet", "Course", "Receipts", "Total paid", "First payment", "Last payment"], rows: rows.map((row) => [text(row._id), text(row.name), text(row.course), Number(row.paymentCount ?? 0), Number(row.total ?? 0), date(row.firstPayment), date(row.lastPayment)]) });
    }

    if (type === "nofees" || type === "all") {
      const rows = await Student.find({ $or: [{ feePaymentsCount: 0 }, { feePaymentsCount: { $exists: false } }, { hasFeesMapped: false }] }).sort({ admissionDate: -1 }).limit(2000).select("stCode cleanName fullName course admissionDate primaryPhone studentMobile").lean();
      specs.push({ name: "No Fees", title: "RCLD · Students With No Fees", headers: ["St_Code", "Student", "Course", "D_O_A", "Phone"], rows: rows.map((row) => [text(row.stCode), text(row.cleanName || row.fullName), text(row.course), date(row.admissionDate), text(row.primaryPhone || row.studentMobile)]) });
    }

    if (type === "incomplete" || type === "all") {
      const rows = await Student.find({ $or: [{ isProfileComplete: false }, { isProfileComplete: { $exists: false } }, { dataIssues: { $exists: true, $ne: [] } }] }).sort({ admissionDate: -1 }).limit(2000).select("stCode cleanName fullName fatherName address qualification formNo gender dob phones primaryPhone studentMobile missingFields dataIssues admissionDate").lean();
      specs.push({ name: "Incomplete Data", title: "RCLD · Insufficient Student Data", headers: ["St_Code", "Student", "Father", "Address", "Qualification", "Form No", "Gender", "D_O_B", "Phone", "Missing fields", "Data issues", "D_O_A"], rows: rows.map((row) => [text(row.stCode), text(row.cleanName || row.fullName), text(row.fatherName), text(row.address), text(row.qualification), text(row.formNo), text(row.gender), date(row.dob), text(row.primaryPhone || row.studentMobile), (Array.isArray(row.missingFields) ? row.missingFields : []).join(", "), (Array.isArray(row.dataIssues) ? row.dataIssues : []).join(", "), date(row.admissionDate)]) });
    }

    if (type === "conflicts" || type === "all") {
      const rows = await ImportConflict.find({ status: "OPEN" }).sort({ createdAt: -1 }).limit(2000).lean();
      specs.push({ name: "Duplicate Codes", title: "RCLD · Duplicate St_Code Conflicts", headers: ["St_Code", "Student A", "Student B", "Source row", "File", "Kind"], rows: rows.map((row) => [text(row.stCode), text(row.primaryName), text(row.conflictingName), Number(row.rowNumber ?? 0), text(row.fileName), text(row.kind)]) });
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "RCLD ISLAMPUR ERP";
    workbook.created = new Date();
    for (const spec of specs) styleSheet(workbook.addWorksheet(spec.name), spec);

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = type === "all" ? "rcld-audit-full-report.xlsx" : `rcld-audit-${type}.xlsx`;
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "EXPORT_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
