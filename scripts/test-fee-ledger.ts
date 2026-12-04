import assert from "node:assert/strict";
import {
  buildFeePaymentFields,
  calculateLateFine,
  normalizeFeePayment,
  normalizePaymentMode,
  sumOtherFees,
} from "../src/lib/fees/fee-ledger";

const legacy = normalizeFeePayment({
  amountPaid: 500,
  paymentDate: "2026-05-15T12:00:00.000Z",
  breakup: {
    admissionFee: 0,
    installment: 500,
    courseFee: 0,
    registrationFee: 0,
    idCardFee: 0,
    labCharge: 0,
    lateFine: 0,
    other: 0,
  },
});
assert.equal(legacy.admissionFee, 0);
assert.equal(legacy.installmentFee, 500);
assert.equal(legacy.mainFeeTotal, 500);
assert.equal(legacy.otherFeesTotal, 0);
assert.equal(legacy.amountPaid, 500);
assert.equal(legacy.paymentMode, "ONLINE");
assert.equal(legacy.paymentDateKey, "2026-05-15");

const legacyOther = normalizeFeePayment({
  amountPaid: 25,
  paymentDate: "2026-05-15",
  breakup: { other: 25 },
});
assert.equal(legacyOther.otherFees.legacyOther, 25);
assert.equal(legacyOther.otherFeesTotal, 25);

const structured = buildFeePaymentFields({
  admissionFee: 100,
  installmentFee: 900,
  otherFees: {
    registrationFee: 50,
    labCharge: 20,
    lateFine: 50,
    idCard: 100,
    examFee: 30,
    kits: 200,
    certificateCorrection: 40,
  },
  amountPaid: 1490,
  paymentDate: "2026-05-15",
  paymentMode: "Cash",
});
assert.equal(structured.mainFeeTotal, 1000);
assert.equal(structured.otherFeesTotal, 490);
assert.equal(structured.lateFinePaid, 50);
assert.equal(structured.amountPaid, 1490);
assert.equal(structured.amtPaid, 1490);
assert.equal(structured.totalAmount, 1490);
assert.equal(structured.isBalanced, true);
assert.equal(structured.paymentDateKey, "2026-05-15");
assert.equal(structured.financialYear, "2026-2027");
assert.equal(structured.feeBucket, "MIXED");
assert.equal(structured.items.length, 9);
assert.equal(sumOtherFees(structured.otherFees), 490);
assert.equal(normalizePaymentMode("Bank Transfer"), "ONLINE");
assert.equal(normalizePaymentMode("Cash"), "CASH");
assert.equal(normalizePaymentMode(""), "ONLINE");

const twoMonths = calculateLateFine({
  admissionDate: "2026-05-05",
  courseFeeTotal: 1000,
  asOf: "2026-06-20",
  settings: { lateFineAmountPerMonth: 50, lateFineCutoffDay: 10 },
});
assert.deepEqual(twoMonths.months.map((month) => month.monthKey), ["2026-05", "2026-06"]);
assert.equal(twoMonths.totalDue, 100);

const paidBeforeCutoff = calculateLateFine({
  admissionDate: "2026-05-05",
  courseFeeTotal: 1000,
  asOf: "2026-06-20",
  payments: [{ amount: 1000, paymentDate: "2026-05-08" }],
  settings: { lateFineAmountPerMonth: 50, lateFineCutoffDay: 10 },
});
assert.equal(paidBeforeCutoff.totalDue, 0);

const paidAfterCutoff = calculateLateFine({
  admissionDate: "2026-05-05",
  courseFeeTotal: 1000,
  asOf: "2026-06-20",
  payments: [{ amount: 1000, paymentDate: "2026-05-15" }],
  settings: { lateFineAmountPerMonth: 50, lateFineCutoffDay: 10 },
});
assert.deepEqual(paidAfterCutoff.months.map((month) => month.monthKey), ["2026-05"]);
assert.equal(paidAfterCutoff.totalDue, 50);

const partialPayment = calculateLateFine({
  admissionDate: "2026-05-05",
  courseFeeTotal: 1000,
  asOf: "2026-06-20",
  payments: [{ amount: 500, paymentDate: "2026-05-15" }],
  settings: { lateFineAmountPerMonth: 50, lateFineCutoffDay: 10 },
});
assert.equal(partialPayment.totalDue, 100);

const waived = calculateLateFine({
  admissionDate: "2026-05-05",
  courseFeeTotal: 1000,
  asOf: "2026-06-20",
  waivers: [{ monthKey: "2026-05", amount: 50, reason: "Approved waiver" }],
  settings: { lateFineAmountPerMonth: 50, lateFineCutoffDay: 10 },
});
assert.equal(waived.totalAssessed, 100);
assert.equal(waived.totalWaived, 50);
assert.equal(waived.totalDue, 50);

const currentMonthBeforeCutoff = calculateLateFine({
  admissionDate: "2026-05-05",
  courseFeeTotal: 1000,
  asOf: "2026-05-09",
  settings: { lateFineAmountPerMonth: 50, lateFineCutoffDay: 10 },
});
assert.equal(currentMonthBeforeCutoff.totalDue, 0);

console.log("fee-ledger tests passed");
