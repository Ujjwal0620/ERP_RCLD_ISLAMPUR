import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requirePermission } from "@/lib/auth";
import {
  loadDailyReport,
  ReportValidationError,
  reportFileName,
  type DayWiseRow,
  type DailyReport,
} from "@/lib/reports/admission-payment-report";
import { buildAdmissionSheet } from "@/lib/export/dashboard-export";
import { appendPaymentListSheet, type PaymentListRow } from "@/lib/export/payment-list-export";
import { rangeHeading } from "@/lib/export/export-labels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SHEETS = ["all", "admissions", "payments"] as const;
type SheetKind = (typeof SHEETS)[number];

const FONT = "Calibri";

function addSummarySheet(workbook: ExcelJS.Workbook, report: DailyReport) {
  const sheet = workbook.addWorksheet("Summary");
  const headers = [
    "Date",
    "Admissions",
    "Payment Receipts",
    "Cash",
    "UPI / Bank",
    "Other Modes",
    "Late Fine",
    "Day Total",
  ];

  sheet.mergeCells(1, 1, 1, headers.length);
  const title = sheet.getCell(1, 1);
  title.value = `RCLD · Day-wise Admission & Payment Summary (${rangeHeading({
    from: report.meta.startDateIST,
    to: report.meta.endDateIST,
  })})`;
  title.font = { name: FONT, size: 14, bold: true };
  title.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 28;

  const headerRow = sheet.getRow(2);
  headerRow.height = 24;
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE7E6E6" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FF000000" } } };
  });

  report.dayWiseBreakdown.forEach((day, index) => {
    const row = sheet.getRow(index + 3);
    const values: Array<string | number> = [
      day.date.split("-").reverse().join("/"),
      day.admissionCount,
      day.paymentCount,
      day.cashTotal,
      day.onlineUpiTotal,
      day.otherModeTotal,
      day.lateFine,
      day.totalCollected,
    ];
    values.forEach((value, columnIndex) => {
      const cell = row.getCell(columnIndex + 1);
      cell.value = value;
      cell.font = { name: FONT, size: 10.5 };
      cell.border = {
        top: { style: "hair", color: { argb: "FFBFBFBF" } },
        bottom: { style: "hair", color: { argb: "FFBFBFBF" } },
      };
      if (columnIndex === 0) cell.alignment = { horizontal: "center" };
      if (columnIndex >= 3) {
        cell.numFmt = "#,##0.00";
        cell.alignment = { horizontal: "right" };
      } else if (columnIndex > 0) {
        cell.alignment = { horizontal: "center" };
      }
    });
  });

  const totals = report.dayWiseBreakdown.reduce(
    (acc, day) => {
      acc.admissions += day.admissionCount;
      acc.receipts += day.paymentCount;
      acc.cash += day.cashTotal;
      acc.online += day.onlineUpiTotal;
      acc.other += day.otherModeTotal;
      acc.lateFine += day.lateFine;
      acc.total += day.totalCollected;
      return acc;
    },
    { admissions: 0, receipts: 0, cash: 0, online: 0, other: 0, lateFine: 0, total: 0 },
  );

  const totalRow = sheet.getRow(report.dayWiseBreakdown.length + 3);
  const values: Array<string | number> = [
    "GRAND TOTAL",
    totals.admissions,
    totals.receipts,
    totals.cash,
    totals.online,
    totals.other,
    totals.lateFine,
    totals.total,
  ];
  values.forEach((value, columnIndex) => {
    const cell = totalRow.getCell(columnIndex + 1);
    cell.value = value;
    cell.font = { name: FONT, size: 11, bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF4D6" } };
    cell.border = { top: { style: "medium", color: { argb: "FF000000" } } };
    if (columnIndex === 0) cell.alignment = { horizontal: "center" };
    if (columnIndex >= 3) {
      cell.numFmt = "#,##0.00";
      cell.alignment = { horizontal: "right" };
    } else if (columnIndex > 0) {
      cell.alignment = { horizontal: "center" };
    }
  });

  sheet.columns = [
    { width: 16 },
    { width: 12 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
    { width: 18 },
  ];
  sheet.views = [{ state: "frozen", ySplit: 2 }];
  return sheet;
}

function dayWiseTotal(rows: DayWiseRow[]): number {
  return rows.reduce((sum, row) => sum + row.totalCollected, 0);
}

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    const url = new URL(request.url);
    const requested = url.searchParams.get("sheet") || "all";
    const sheetKind: SheetKind = (SHEETS as readonly string[]).includes(requested)
      ? (requested as SheetKind)
      : "all";

    const report = await loadDailyReport({
      mode: url.searchParams.get("mode"),
      date: url.searchParams.get("date"),
      startDate: url.searchParams.get("startDate"),
      endDate: url.searchParams.get("endDate"),
      course: url.searchParams.get("course"),
      paymentMode: url.searchParams.get("paymentMode"),
      search: url.searchParams.get("search"),
    });

    const range = { from: report.meta.startDateIST, to: report.meta.endDateIST };
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "RCLD ISLAMPUR ERP";
    workbook.created = new Date();
    workbook.calcProperties.fullCalcOnLoad = true;

    if (sheetKind === "all") {
      addSummarySheet(workbook, report);
    }

    if (sheetKind === "all" || sheetKind === "admissions") {
      buildAdmissionSheet(
        workbook,
        report.admissions.rows.map((row) => ({
          stCode: row.stCode,
          name: row.name,
          sex: row.sex,
          father: row.father,
          phone: row.phone,
          course: row.course,
          regNo: row.regNo,
        })),
        range,
      );
    }

    if (sheetKind === "all" || sheetKind === "payments") {
      const rows: PaymentListRow[] = report.payments.rows.map((row) => ({
        stCode: row.stCode,
        name: row.name,
        course: row.course,
        mrNo: row.mrNo,
        paymentDateKey: row.dateKey,
        paymentMode: row.paymentMode,
        transactionId: row.transactionId,
        admissionFee: row.admissionFee,
        installmentFee: row.installmentFee,
        otherFees: row.otherFees,
        total: row.total,
      }));
      appendPaymentListSheet(workbook, { rows, rangeLabel: rangeHeading(range) });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = reportFileName(range);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Record-Count": String(
          report.admissions.rows.length + report.payments.rows.length,
        ),
        "X-Collection-Total": String(dayWiseTotal(report.dayWiseBreakdown)),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "EXPORT_FAILED";
    const status =
      message === "UNAUTHENTICATED"
        ? 401
        : message === "FORBIDDEN"
          ? 403
          : error instanceof ReportValidationError
            ? 400
            : 500;
    if (status === 500) {
      console.error("[dashboard/daily-report/export]", { stage: "build", message });
    }
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
