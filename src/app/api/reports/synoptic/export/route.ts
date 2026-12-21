import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requirePermission } from "@/lib/auth";
import { loadSynopticReport, type SynopticRow, type SynopticSection } from "@/lib/reports/synoptic-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

const COLORS = {
  title: "FFB91C1C",
  headDark: "FF8B2D2D",
  blue: "FF2B6CB0",
  green: "FF2F855A",
  amber: "FFC05621",
  totalTeal: "FF0F766E",
  cum: "FF0EA5B7",
  gross: "FFD97706",
  navy: "FF0B1F52",
  white: "FFFFFFFF",
  text: "FF1F2937",
  light: "FFF8FAFC",
  lightBlue: "FFEAF2FB",
  lightGreen: "FFECF7F0",
  lightAmber: "FFFFF6ED",
};

function rs(v: number) {
  return `Rs. ${Math.round(Number(v || 0)).toLocaleString("en-IN")}`;
}

function pct(v: number) {
  return `${Math.round(Number(v || 0))}%`;
}

function setFill(cell: ExcelJS.Cell, argb: string) {
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb } };
}
function setBorder(cell: ExcelJS.Cell) {
  cell.border = {
    top: { style: "thin", color: { argb: "FF94A3B8" } },
    left: { style: "thin", color: { argb: "FF94A3B8" } },
    bottom: { style: "thin", color: { argb: "FF94A3B8" } },
    right: { style: "thin", color: { argb: "FF94A3B8" } },
  };
}

function writeRow(ws: ExcelJS.Worksheet, rowNum: number, row: SynopticRow, sectionKind: "normal" | "total" | "cum" | "gross") {
  const values = [
    row.sl ?? "",
    row.label,
    row.target.targetedStudents,
    row.target.targetedAmount,
    row.target.nonTargetedStudents,
    row.target.nonTargetedAmount,
    row.target.totalStudents,
    row.target.totalAmount,
    row.today.targetedStudents,
    row.today.targetedAmount,
    row.today.nonTargetedStudents,
    row.today.nonTargetedAmount,
    row.today.totalStudents,
    row.today.totalAmount,
    row.totalCollection.targetedStudents,
    row.totalCollection.targetedAmount,
    row.totalCollection.nonTargetedStudents,
    row.totalCollection.nonTargetedAmount,
    row.totalCollection.totalStudents,
    row.totalCollection.totalAmount,
    pct(row.paidStudentPct),
    pct(row.paidAmountPct),
    row.dueAmount,
  ];
  const r = ws.getRow(rowNum);
  values.forEach((v, i) => {
    const cell = r.getCell(i + 1);
    cell.value = v as ExcelJS.CellValue;
    cell.font = { name: "Arial", size: 10, bold: sectionKind !== "normal", color: { argb: sectionKind === "normal" ? COLORS.text : COLORS.white } };
    cell.alignment = { vertical: "middle", horizontal: i === 1 ? "left" : "right", wrapText: i === 1 };
    setBorder(cell);
    if (sectionKind === "normal") {
      const fill = i <= 1 ? COLORS.light : i <= 7 ? COLORS.lightBlue : i <= 13 ? COLORS.lightGreen : i <= 19 ? COLORS.lightAmber : "FFFFFBEB";
      setFill(cell, fill);
      if ([4,6,8,10,12,14,16,18,20,23].includes(i + 1)) cell.numFmt = '"Rs. "#,##0';
    } else {
      const fill = sectionKind === "total" ? COLORS.totalTeal : sectionKind === "cum" ? COLORS.cum : COLORS.gross;
      setFill(cell, fill);
      if ([4,6,8,10,12,14,16,18,20,23].includes(i + 1)) cell.numFmt = '"Rs. "#,##0';
    }
  });
  r.height = 18;
}

function writeSection(ws: ExcelJS.Worksheet, startRow: number, section: SynopticSection, title: string) {
  ws.mergeCells(startRow, 1, startRow, 23);
  const t = ws.getCell(startRow, 1);
  t.value = title;
  t.font = { name: "Arial", size: 11, bold: true, color: { argb: COLORS.white } };
  t.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navy } };
  t.alignment = { horizontal: "left", vertical: "middle" };
  t.border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
  ws.getRow(startRow).height = 20;
  let rowNum = startRow + 1;
  for (const row of section.rows) {
    writeRow(ws, rowNum++, row, "normal");
  }
  if (section.total) writeRow(ws, rowNum++, section.total, section.key === "office" ? "gross" : "total");
  if (section.cumTotal) writeRow(ws, rowNum++, section.cumTotal, "cum");
  return rowNum;
}

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    const url = new URL(request.url);
    const report = await loadSynopticReport({
      mode: url.searchParams.get("mode"),
      date: url.searchParams.get("date"),
      month: url.searchParams.get("month"),
      year: url.searchParams.get("year"),
      asOfDate: url.searchParams.get("asOfDate"),
      batchType: (url.searchParams.get("batchType") as "all" | "diploma" | "coding" | null) || "all",
      faculty: url.searchParams.get("faculty"),
    });

    const wb = new ExcelJS.Workbook();
    wb.creator = "RCLD ERP";
    wb.created = new Date();
    const ws = wb.addWorksheet("Synoptic Report", { views: [{ state: "frozen", ySplit: 4 }] });

    ws.columns = [
      { width: 5 }, { width: 28 },
      { width: 10 }, { width: 14 }, { width: 10 }, { width: 14 }, { width: 10 }, { width: 14 },
      { width: 10 }, { width: 14 }, { width: 10 }, { width: 14 }, { width: 10 }, { width: 14 },
      { width: 10 }, { width: 14 }, { width: 10 }, { width: 14 }, { width: 10 }, { width: 14 },
      { width: 10 }, { width: 10 }, { width: 14 },
    ];

    // Title
    ws.mergeCells(1, 1, 1, 21);
    const title = ws.getCell(1, 1);
    title.value = report.meta.title;
    title.font = { name: "Arial", size: 16, bold: true, color: { argb: COLORS.white } };
    title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.title } };
    title.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(1).height = 28;
    ws.mergeCells(1, 22, 1, 23);
    const dateCell = ws.getCell(1, 22);
    dateCell.value = report.meta.mode === "daily" ? report.meta.dateKey.split("-").reverse().join("-") : report.meta.periodLabel;
    dateCell.font = { name: "Arial", size: 11, bold: true, color: { argb: COLORS.white } };
    dateCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.title } };
    dateCell.alignment = { horizontal: "center", vertical: "middle" };

    // Group header row
    ws.mergeCells(2, 1, 3, 2);
    const fixed = ws.getCell(2, 1);
    fixed.value = "FACULTY / CATEGORY";
    fixed.font = { name: "Arial", size: 10, bold: true, color: { argb: COLORS.white } };
    fixed.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.headDark } };
    fixed.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    fixed.border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };

    const groups: Array<{ label: string; from: number; to: number; color: string }> = [
      { label: report.meta.mode === "yearly" ? "YEARLY TARGET" : "MONTHLY TARGET", from: 3, to: 8, color: COLORS.blue },
      { label: "TODAY'S COLLECTION", from: 9, to: 14, color: COLORS.green },
      { label: "TOTAL COLLECTION", from: 15, to: 20, color: COLORS.amber },
      { label: "PERCENTAGE & DUE", from: 21, to: 23, color: COLORS.blue },
    ];
    for (const g of groups) {
      ws.mergeCells(2, g.from, 2, g.to);
      const cell = ws.getCell(2, g.from);
      cell.value = g.label;
      cell.font = { name: "Arial", size: 10, bold: true, color: { argb: COLORS.white } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: g.color } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
    }

    const subHeaders = ["SL.", "NAME OF FACULTY",
      "No. of Targeted Students", "Targeted Amount", "No. of Non-Targeted Students", "Non-Targeted Amount", "Total Students", "Total Amount",
      "No. of Targeted Students", "Targeted Amount", "No. of Non-Targeted Students", "Non-Targeted Amount", "Total Students", "Total Amount",
      "No. of Targeted Students", "Targeted Amount", "No. of Non-Targeted Students", "Non-Targeted Amount", "Total Students", "Total Amount",
      "(%) Paid Student", "(%) Paid Amount", "Due Amount"];
    const hRow = ws.getRow(3);
    subHeaders.forEach((h, i) => {
      const cell = hRow.getCell(i + 1);
      cell.value = h;
      const groupColor = i <= 1 ? COLORS.headDark : i <= 7 ? COLORS.blue : i <= 13 ? COLORS.green : i <= 19 ? COLORS.amber : COLORS.blue;
      cell.font = { name: "Arial", size: 8, bold: true, color: { argb: COLORS.white } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: groupColor } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
    });
    hRow.height = 28;

    // Secondary date/day row
    const row4 = ws.getRow(4);
    row4.getCell(1).value = "Date";
    row4.getCell(2).value = report.meta.mode === "daily" ? report.meta.dateKey.split("-").reverse().join("-") : report.meta.periodLabel;
    row4.getCell(3).value = report.meta.mode === "daily" ? `Day ${Number(report.meta.dateKey.slice(8, 10))}` : report.meta.dayLabel;
    for (let i = 1; i <= 23; i++) {
      const c = row4.getCell(i);
      c.font = { name: "Arial", size: 9, bold: true, color: { argb: "FF92400E" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFBEB" } };
      c.border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
      c.alignment = { horizontal: i <= 3 ? "left" : "center", vertical: "middle" };
    }
    row4.height = 18;

    let cursor = 5;
    cursor = writeSection(ws, cursor, report.sections.diploma, "DIPLOMA STUDENT - TARGET");
    cursor = writeSection(ws, cursor, report.sections.coding, "CODING STUDENT - TARGET");
    cursor = writeSection(ws, cursor, report.sections.totalStudent, "TOTAL STUDENT - TARGET");
    cursor = writeSection(ws, cursor, report.sections.office, "OFFICE - TARGET");

    // Gross total row
    writeRow(ws, cursor++, report.grandTotal, "gross");

    // Reconciliation strip
    cursor += 1;
    ws.mergeCells(cursor, 1, cursor, 5);
    const left = ws.getCell(cursor, 1);
    left.value = `${report.meta.dateKey.split("-").reverse().join("-")}  Total Collection: ${rs(report.reconciliation.grossTotalCollection)}\nTODAY'S COLLECTION IN HAND: ${rs(report.reconciliation.grossTodayCollection)}`;
    left.font = { name: "Arial", size: 11, bold: true, color: { argb: COLORS.white } };
    left.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navy } };
    left.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
    ws.getRow(cursor).height = 34;
    ws.mergeCells(cursor, 6, cursor, 10);
    const mid = ws.getCell(cursor, 6);
    mid.value = `Grand Total: ${rs(report.reconciliation.grandTotal)}`;
    mid.font = { name: "Arial", size: 12, bold: true, color: { argb: "FF3F2A00" } };
    mid.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2B07E" } };
    mid.alignment = { horizontal: "center", vertical: "middle" };

    ws.mergeCells(cursor, 11, cursor, 13);
    const other = ws.getCell(cursor, 11);
    other.value = `Other Collection\n${rs(report.reconciliation.otherCollection)}`;
    other.font = { name: "Arial", size: 10, bold: true, color: { argb: COLORS.white } };
    other.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navy } };
    other.alignment = { horizontal: "center", vertical: "middle", wrapText: true };

    ws.mergeCells(cursor, 14, cursor, 16);
    const net = ws.getCell(cursor, 14);
    net.value = `Net Student Collection\n${rs(report.reconciliation.netStudentCollection)}`;
    net.font = { name: "Arial", size: 10, bold: true, color: { argb: COLORS.text } };
    net.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF7ED" } };
    net.alignment = { horizontal: "center", vertical: "middle", wrapText: true };

    ws.mergeCells(cursor, 17, cursor, 19);
    const tally = ws.getCell(cursor, 17);
    tally.value = `Tally\n${rs(report.reconciliation.tally)}`;
    tally.font = { name: "Arial", size: 10, bold: true, color: { argb: COLORS.text } };
    tally.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
    tally.alignment = { horizontal: "center", vertical: "middle", wrapText: true };

    ws.mergeCells(cursor, 20, cursor, 23);
    const diff = ws.getCell(cursor, 20);
    diff.value = `Difference\n${report.reconciliation.balanced ? "Rs. 0 (Balanced)" : rs(report.reconciliation.difference)}`;
    diff.font = { name: "Arial", size: 10, bold: true, color: { argb: report.reconciliation.balanced ? "FF166534" : "FFB91C1C" } };
    diff.fill = { type: "pattern", pattern: "solid", fgColor: { argb: report.reconciliation.balanced ? "FFDCFCE7" : "FFFEE2E2" } };
    diff.alignment = { horizontal: "center", vertical: "middle", wrapText: true };

    for (const col of [1, 6, 11, 14, 17, 20]) {
      const cell = ws.getCell(cursor, col);
      cell.border = { top: { style: "medium" }, left: { style: "thin" }, bottom: { style: "medium" }, right: { style: "thin" } };
    }

    const buffer = await wb.xlsx.writeBuffer();
    const name = `synoptic-report-${report.meta.mode}-${report.meta.month}.xlsx`;
    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename=\"${name}\"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SYNOPTIC_EXPORT_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    if (status === 500) console.error("[reports/synoptic/export]", { message });
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
