import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { endOfIstDayExclusive, istDateKey, startOfIstDay } from "@/lib/ist-date";
import { normalizeFeePayment } from "@/lib/fees/fee-ledger";
import FeePayment from "@/models/FeePayment";
import { buildPaymentListWorkbook, buildPaymentListFilename } from "@/lib/export/payment-list-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function isDateKey(value: string | null): value is string {
  return !!value && DATE_KEY.test(value);
}

function resolveRange(url: URL): { from: string; to: string; start: Date; end: Date } {
  const today = istDateKey(new Date());
  const rawFrom = url.searchParams.get("from");
  const rawTo = url.searchParams.get("to");
  const rawStart = isDateKey(rawFrom) ? rawFrom : isDateKey(rawTo) ? (rawTo as string) : today;
  const rawEnd = isDateKey(rawTo) ? rawTo : rawStart;
  const from = rawStart > rawEnd ? rawEnd : rawStart;
  const to = rawStart > rawEnd ? rawStart : rawEnd;
  const start = startOfIstDay(from) ?? new Date();
  let end = endOfIstDayExclusive(to);
  if (!end || end <= start) end = new Date(start.getTime() + 86400000);
  return { from, to, start, end };
}

function text(value: unknown): string {
  return value === undefined || value === null ? "" : String(value).trim();
}

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    await connectToDatabase();

    const url = new URL(request.url);
    const { from, to, start, end } = resolveRange(url);
    const courseFilter = text(url.searchParams.get("course"));
    const modeFilter = text(url.searchParams.get("mode"));
    const searchQuery = text(url.searchParams.get("q"));

    const filter: Record<string, unknown> = {
      paymentDate: { $gte: start, $lt: end },
    };

    if (courseFilter) {
      filter.$or = [
        { course: { $regex: courseFilter, $options: "i" } },
        { studentNameClean: { $regex: courseFilter, $options: "i" } },
      ];
    }

    if (searchQuery) {
      const regex = new RegExp(searchQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const searchClause = {
        $or: [
          { stCode: regex },
          { studentNameClean: regex },
          { rawStudentName: regex },
          { mrNo: regex },
          { course: regex },
        ],
      };
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, searchClause];
        delete filter.$or;
      } else {
        filter.$or = searchClause.$or;
      }
    }

    const payments = await FeePayment.find(filter)
      .sort({ paymentDate: 1, normalizedMrNo: 1, mrNo: 1 })
      .limit(20000)
      .lean();

    const mappedRows = payments.map((payment) => {
      const normalized = normalizeFeePayment(payment as never, { legacyFallback: "installment" });
      const total = Math.round(
        (normalized.admissionFee + normalized.installmentFee + normalized.otherFeesTotal) * 100
      ) / 100;
      const mode = normalized.paymentMode === "CASH" ? "CASH" : "ONLINE";
      return {
        stCode: text(payment.stCode),
        name: text(payment.studentNameClean || payment.rawStudentName || ""),
        course: text(payment.course || ""),
        mrNo: text(payment.mrNo),
        paymentDateKey: text(normalized.paymentDateKey || istDateKey(payment.paymentDate)),
        paymentMode: mode,
        admissionFee: normalized.admissionFee,
        installmentFee: normalized.installmentFee,
        otherFees: {
          registrationFee: normalized.otherFees.registrationFee,
          labCharge: normalized.otherFees.labCharge,
          lateFine: normalized.otherFees.lateFine,
          examFee: normalized.otherFees.examFee,
          idCard: normalized.otherFees.idCard,
          kits: normalized.otherFees.kits,
          certificateCorrection: normalized.otherFees.certificateCorrection,
        },
        total,
      };
    });

    // Legacy rows may still store modes like "Cash"/"BANK"/"UPI". Mode is
    // normalized above, so filter after normalization instead of in MongoDB.
    const rows = modeFilter === "CASH" || modeFilter === "ONLINE"
      ? mappedRows.filter((row) => row.paymentMode === modeFilter)
      : mappedRows;

    if (rows.length === 0) {
      return NextResponse.json({ ok: false, error: "NO_RECORDS", from, to }, { status: 404 });
    }

    const rangeLabel =
      from === to
        ? `${from.split("-").reverse().join("/")}`
        : `${from.split("-").reverse().join("/")} - ${to.split("-").reverse().join("/")}`;

    const workbook = buildPaymentListWorkbook({ rows, rangeLabel });
    const buffer = await workbook.xlsx.writeBuffer();
    const filename = buildPaymentListFilename(rangeLabel);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Record-Count": String(rows.length),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "EXPORT_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}