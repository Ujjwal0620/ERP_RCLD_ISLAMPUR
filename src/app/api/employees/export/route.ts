import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Employee from "@/models/Employee";
import { toEmployeeExportRow } from "@/lib/employee-normalize";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requirePermission("employees.read");
    await connectToDatabase();
    const rows = await Employee.find({ isDeleted: false }).sort({ createdAt: -1 }).lean();
    const data = rows.map((row) => toEmployeeExportRow(row as unknown as Record<string, unknown>));
    const ws = XLSX.utils.json_to_sheet(data.length ? data : [toEmployeeExportRow({})]);
    ws["!cols"] = Object.keys(data[0] || toEmployeeExportRow({})).map((key) => ({ wch: Math.max(14, Math.min(28, key.length + 2)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Employees");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="employees-export-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to export employees." }, { status: 403 });
    return NextResponse.json({ error: "Unable to export employees." }, { status: 500 });
  }
}
