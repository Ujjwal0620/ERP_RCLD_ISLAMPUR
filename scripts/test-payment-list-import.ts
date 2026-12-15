import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";
import { readPaymentListSheets } from "../src/lib/import/workbook";
import { dedupeFeeRows, normalizeFeeRow, summarizeFeeRowsBySheet } from "../src/lib/import/canonical-rows";
import { buildStudentFeeSummary } from "../src/lib/fees/student-fee-summary";
import {
  buildPaymentListRow,
  buildPaymentListWorkbook,
  type PaymentListRow,
} from "../src/lib/export/payment-list-export";

const HEADERS = [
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

type SheetCase = {
  name: string;
  rows: Array<Array<string | number>>;
};

function buildSyntheticWorkbook(cases: SheetCase[]): Buffer {
  const workbook = XLSX.utils.book_new();
  for (const sheetCase of cases) {
    const aoa = [["STUDENT PAYMENT LIST"], HEADERS, ...sheetCase.rows];
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(aoa), sheetCase.name);
  }
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function toExportRow(normalized: NonNullable<ReturnType<typeof normalizeFeeRow>>): PaymentListRow {
  return {
    stCode: normalized.stCode,
    name: normalized.set.studentNameClean as string,
    course: (normalized.set.course as string) ?? "",
    mrNo: normalized.mrNo,
    paymentDateKey: String(normalized.set.paymentDateKey ?? ""),
    paymentMode: normalized.paymentMode,
    transactionId: normalized.transactionId,
    admissionFee: normalized.admissionFee,
    installmentFee: normalized.installmentFee,
    otherFees: normalized.otherFees,
    total: normalized.amountPaid,
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function verifySynthetic() {
  // Structure: title row + headers on row 2, multi-line mode, drift, typos,
  // multiple extras and footer rows.
  const synthetic = buildSyntheticWorkbook([
    {
      name: "08-12-2026",
      rows: [
        [1, "20001", "ALPHA STUDENT_20001", "SM-III", "101", "08-Dec-26", "CASH", "", 600, "LAB CHARGE:- 20.00", 620],
        [2, "20002", "BETA STUDENT_20002", "SM-III", "102", "08-Dec-26", "ONLINE\r\nTxn ID: 615750383912", "", 600, "LAB CHARGE:- 20.00", 620],
        [3, "20003", "GAMMA STUDENT_20003", "SM-I", "103", "08-Dec-26", "CASH", 500, "", "LAB CHARGE:- 20.50", 521],
        [4, "20004", "DELTA STUDENT_20004", "SM-II", "104", "08-Dec-26", "CASH", "", 600, "LAB CHARGE:- 90.00 , REGISTRATION FEE:- 100.00", 790],
        [5, "20005", "EPSILON STUDENT_20005", "SM-II", "105", "08-Dec-26", "Bank", "", 600, "LAB CHARGE:- 20.00", 700],
        ["TOTAL -", "", "", "", "", "", "", "", "", "", 3251],
      ],
    },
    {
      name: "09-12-2026",
      rows: [
        [1, "20006", "ZETA STUDENT_20006", "SM-IV", "201", "09-Dec-26", "CASH", "", 600, "REGISTRETION-100", 700],
      ],
    },
  ]);

  const syntheticSheets = readPaymentListSheets(synthetic);
  assert.deepEqual(syntheticSheets.map((sheet) => sheet.name), ["08-12-2026", "09-12-2026"]);
  assert.equal(syntheticSheets[0].rows.length, 5, "footer must not become a fee row");
  assert.equal(syntheticSheets[1].rows.length, 1);

  const [, online, drift, multi, mismatch] = syntheticSheets[0].rows.map(normalizeFeeRow);
  assert.ok(online && drift && multi && mismatch);

  assert.equal(online.paymentMode, "ONLINE");
  assert.equal(online.transactionId, "615750383912");
  assert.equal(online.otherFees.labCharge, 20);

  assert.equal(drift.admissionFee, 500);
  assert.equal(drift.otherFees.labCharge, 21);
  assert.ok(drift.flags.includes("OTHERS_ROUNDED_TO_MATCH_TOTAL"));
  assert.equal(drift.amountPaid, 521);

  assert.equal(multi.admissionFee, 0);
  assert.equal(multi.installmentFee, 600);
  assert.equal(multi.otherFees.labCharge, 90);
  assert.equal(multi.otherFees.registrationFee, 100);
  assert.equal(multi.otherFeesTotal, 190);
  assert.equal(multi.feeBucket, "MIXED");

  assert.ok(mismatch.flags.includes("TOTAL_MISMATCH"));
  assert.equal(mismatch.amountPaid, 700);

  const registration = normalizeFeeRow(syntheticSheets[1].rows[0]);
  assert.ok(registration);
  assert.equal(registration.otherFees.registrationFee, 100);
  assert.equal(registration.installmentFee, 600);

  // Per-sheet preview summarises every sheet independently.
  const preview = summarizeFeeRowsBySheet(syntheticSheets.flatMap((sheet) => sheet.rows));
  assert.equal(preview.length, 2);
  assert.equal(preview[0].receipts, 5);
  assert.equal(round(preview[0].total), 3251);
  assert.equal(preview[1].registration, 100);
}

async function verifyRealWorkbook() {
  const realPath = path.resolve(process.cwd(), "public/08-12-2026.xlsx");
  if (!fs.existsSync(realPath)) {
    console.log("SKIP real workbook assertions: public/08-12-2026.xlsx not found");
    return;
  }
  const realBuffer = fs.readFileSync(realPath);
  const sheets = readPaymentListSheets(realBuffer).map((sheet) => {
    const totals = { receipts: 0, admission: 0, installment: 0, lab: 0, registration: 0, other: 0, total: 0 };
    for (const row of sheet.rows) {
      const normalized = normalizeFeeRow(row);
      assert.ok(normalized, `row ${row.__row} on ${sheet.name} should normalize`);
      totals.receipts += 1;
      totals.admission += normalized.admissionFee;
      totals.installment += normalized.installmentFee;
      totals.lab += normalized.otherFees.labCharge;
      totals.registration += normalized.otherFees.registrationFee;
      totals.other += normalized.otherFeesTotal;
      totals.total += normalized.amountPaid;
    }
    return { name: sheet.name, ...totals };
  });
  const byName = new Map(sheets.map((sheet) => [sheet.name, sheet]));

  const first = byName.get("08-12-2026");
  assert.ok(first, "08-12-2026 sheet must exist");
  assert.equal(first.receipts, 40);
  assert.equal(round(first.admission), 2500);
  assert.equal(round(first.installment), 25400);
  assert.equal(round(first.lab), 700);
  assert.equal(round(first.other), 700);
  assert.equal(round(first.total), 28600);
  assert.equal(round(first.total - first.other), 27900, "synoptic net collection (08-12)");

  const second = byName.get("09-12-2026");
  assert.ok(second, "09-12-2026 sheet must exist");
  assert.equal(second.receipts, 45);
  assert.equal(round(second.admission), 0);
  assert.equal(round(second.installment), 31660);
  assert.equal(round(second.lab), 940);
  assert.equal(round(second.registration), 100);
  assert.equal(round(second.other), 1040);
  assert.equal(round(second.total), 32700);
  assert.equal(round(second.total - second.other), 31660, "synoptic net collection (09-12)");

  // Every receipt is unique across both daily sheets (no MR collapse).
  const allRealRows = readPaymentListSheets(realBuffer).flatMap((sheet) => sheet.rows);
  const dedupe = dedupeFeeRows(allRealRows);
  assert.equal(allRealRows.length, 85);
  assert.equal(dedupe.rows.length, 85, "no receipt may be dropped by cross-sheet dedupe");
  assert.equal(dedupe.conflicts.length, 0);

  const normalizedAll = allRealRows
    .map(normalizeFeeRow)
    .filter((row): row is NonNullable<typeof row> => Boolean(row));
  const online = normalizedAll.filter((row) => row.paymentMode === "ONLINE");
  assert.equal(online.length, 12, "ONLINE receipts detected from Mode cells");
  assert.ok(
    online.filter((row) => row.transactionId).length >= 11,
    "Txn IDs extracted from multi-line Mode cells",
  );
  assert.equal(normalizedAll.filter((row) => row.paymentMode === "CASH").length, 73);

  // DB round-trip: the exact `$set` documents written by the importer must feed
  // the same fee summary/synoptic totals without double-counting any head.
  for (const row of normalizedAll) {
    const summary = buildStudentFeeSummary({
      importedPayments: [row.set as never],
      manualPayments: [],
      stCode: row.stCode,
    });
    assert.equal(round(summary.totalCollected), row.amountPaid, `receipt ${row.mrNo} total`);
    assert.equal(round(summary.mainFeePaid), row.mainFeeTotal, `receipt ${row.mrNo} course fee`);
    assert.equal(round(summary.otherFeesTotal), row.otherFeesTotal, `receipt ${row.mrNo} extras`);
    assert.equal(round(summary.admissionFeePaid), row.admissionFee, `receipt ${row.mrNo} admission`);
    assert.equal(round(summary.installmentFeePaid), row.installmentFee, `receipt ${row.mrNo} installment`);

    // Same document -> export row mapping used by /api/exports/payment-list.
    const dbRow = buildPaymentListRow(row.set as Record<string, unknown>);
    assert.equal(round(dbRow.total), row.amountPaid, `receipt ${row.mrNo} export total`);
    assert.equal(dbRow.paymentMode, row.paymentMode, `receipt ${row.mrNo} export mode`);
    assert.equal(dbRow.transactionId, row.transactionId, `receipt ${row.mrNo} export txn`);
    assert.equal(round(dbRow.otherFees.registrationFee), row.otherFees.registrationFee);
    assert.equal(round(dbRow.otherFees.labCharge), row.otherFees.labCharge);
  }

  // Export round-trip: one sheet per date, exact layout, MR-sorted, footer.
  const exportRows: PaymentListRow[] = [];
  for (const sheet of readPaymentListSheets(realBuffer)) {
    for (const row of sheet.rows) {
      const normalized = normalizeFeeRow(row);
      if (normalized) exportRows.push(toExportRow(normalized));
    }
  }

  const workbook = buildPaymentListWorkbook({
    rows: exportRows,
    rangeLabel: "08/12/2026 - 09/12/2026",
    includeSummary: true,
  });
  const exported = Buffer.from((await workbook.xlsx.writeBuffer()) as unknown as Uint8Array);
  const readBack = XLSX.read(exported, { type: "buffer", cellDates: false });

  assert.deepEqual(readBack.SheetNames, ["08-12-2026", "09-12-2026", "Summary"]);

  for (const [sheetName, expectedTotal] of [
    ["08-12-2026", 28600],
    ["09-12-2026", 32700],
  ] as const) {
    const matrix = XLSX.utils.sheet_to_json<Array<string | number>>(readBack.Sheets[sheetName], {
      header: 1,
      defval: "",
      raw: true,
      blankrows: true,
    });
    assert.equal(matrix[0][0], `STUDENT PAYMENT LIST (${sheetName.replace(/-/g, "/")})`);
    assert.deepEqual(matrix[1].slice(0, 11), HEADERS);
    assert.equal(matrix[1].length, 11, "exactly 11 columns");

    const totalIndex = matrix.findIndex((cells) => String(cells[0] ?? "").trim() === "TOTAL -");
    assert.ok(totalIndex > 2, `${sheetName} must carry a TOTAL - footer`);
    assert.equal(round(Number(matrix[totalIndex][10])), expectedTotal);

    const mrNumbers = matrix
      .slice(2, totalIndex)
      .map((cells) => String(cells[4] ?? "").trim())
      .filter((value) => value !== "");
    const numeric = mrNumbers.map((value) => Number(value));
    const sorted = [...numeric].sort((a, b) => a - b);
    assert.deepEqual(numeric, sorted, `${sheetName} receipts must be sorted by MR No.`);

    const dataRows = matrix.slice(2, totalIndex);
    const onlineRow = dataRows.find((cells) => Number(cells[4]) === 5704);
    if (sheetName === "08-12-2026") {
      assert.ok(onlineRow, "export must include MR 5704");
      assert.equal(String(onlineRow[6]), "ONLINE\nTxn ID: 615750383912");
      assert.ok(
        dataRows.some((cells) => /LAB CHARGE:- \d+\.\d{2}/.test(String(cells[9] ?? ""))),
        "Others cell must print the canonical LAB CHARGE line",
      );
    }

    const footer = readBack.Sheets[sheetName][`K${totalIndex + 1}`] as { f?: string } | undefined;
    assert.match(String(footer?.f ?? ""), /^SUM\(K3:K\d+\)$/, "footer must use a SUM formula");
  }

  // Round-trip: the exported workbook imports back to the same receipts.
  const roundTripSheets = readPaymentListSheets(exported);
  const roundTripTotals = new Map(
    roundTripSheets.map((sheet) => {
      let receipts = 0;
      let total = 0;
      const flags = new Set<string>();
      for (const row of sheet.rows) {
        const normalized = normalizeFeeRow(row);
        assert.ok(normalized, `round-trip row ${row.__row} on ${sheet.name} must normalize`);
        receipts += 1;
        total += normalized.amountPaid;
        normalized.flags.forEach((flag) => flags.add(flag));
      }
      assert.equal(flags.size, 0, `round-trip ${sheet.name} must not need drift correction`);
      return [sheet.name, { receipts, total: round(total) }] as const;
    }),
  );
  assert.deepEqual(roundTripTotals.get("08-12-2026"), { receipts: 40, total: 28600 });
  assert.deepEqual(roundTripTotals.get("09-12-2026"), { receipts: 45, total: 32700 });
}

async function main() {
  verifySynthetic();
  await verifyRealWorkbook();
  console.log("payment-list-import: all assertions passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
