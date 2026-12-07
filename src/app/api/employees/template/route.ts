import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requirePermission } from "@/lib/auth";
import { makeEmployeeTemplateRows, makeEmployeeTemplateWorkbook } from "@/lib/employee-import";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await requirePermission("employees.read");
    const format = new URL(request.url).searchParams.get("format") === "csv" ? "csv" : "xlsx";

    if (format === "csv") {
      const rows = makeEmployeeTemplateRows();
      const ws = XLSX.utils.json_to_sheet(rows);
      const csv = XLSX.utils.sheet_to_csv(ws);
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="employee-import-template.csv"',
        },
      });
    }

    const wb = makeEmployeeTemplateWorkbook();
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="employee-import-template.xlsx"',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to download the template." }, { status: 403 });
    return NextResponse.json({ error: "Unable to generate template." }, { status: 500 });
  }
}
