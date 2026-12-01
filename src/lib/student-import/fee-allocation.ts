/**
 * Installment scheduling + FIFO payment allocation helpers.
 *
 * All amounts are RUPEES. The schedule always starts with the admission fee
 * followed by the monthly installments. Payments are applied oldest-first.
 */

export type InstallmentStatus = "Paid" | "Partial" | "Pending";

export type InstallmentScheduleItem = {
  index: number;
  label: string;
  monthIndex: number;
  amount: number;
  dueDate: Date | null;
  paid: number;
  balance: number;
  status: InstallmentStatus;
  isAdmission: boolean;
};

export type AllocatedPayment = {
  index: number;
  label: string;
  amount: number;
};

export type PaymentInput = {
  amount: number;
  paymentDate?: Date | string | null;
  purpose?: string | null;
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function coerceDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addMonths(base: Date, months: number): Date {
  const next = new Date(base.getTime());
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

function statusFor(amount: number, paid: number): InstallmentStatus {
  if (amount <= 0) return paid > 0 ? "Paid" : "Pending";
  if (paid >= amount - 0.5) return "Paid";
  if (paid > 0.5) return "Partial";
  return "Pending";
}

export type BuildInstallmentsArgs = {
  totalFee: number;
  admissionFee?: number;
  installmentCount?: number;
  installmentAmount?: number;
  admissionDate?: Date | string | null;
  startMonthIndex?: number;
};

/**
 * Build an ordered installment schedule. The admission fee is included as the
 * first schedule item (index 0). If the total exceeds the explicit schedule,
 * a final "Balance" installment is appended so the sum always equals totalFee.
 */
export function buildInstallments(args: BuildInstallmentsArgs): InstallmentScheduleItem[] {
  const totalFee = Math.max(0, Number(args.totalFee) || 0);
  const admissionFee = Math.max(0, Number(args.admissionFee) || 0);
  const count = Math.max(0, Math.floor(Number(args.installmentCount) || 0));
  const monthly = Math.max(0, Number(args.installmentAmount) || 0);
  const admissionDate = coerceDate(args.admissionDate) ?? new Date();
  const startMonth = Number.isFinite(args.startMonthIndex)
    ? Number(args.startMonthIndex)
    : admissionDate.getUTCMonth();

  const schedule: InstallmentScheduleItem[] = [];
  let index = 0;

  if (admissionFee > 0) {
    schedule.push({
      index,
      label: "Admission Fee",
      monthIndex: startMonth,
      amount: admissionFee,
      dueDate: admissionDate,
      paid: 0,
      balance: admissionFee,
      status: "Pending",
      isAdmission: true,
    });
    index += 1;
  }

  for (let position = 0; position < count; position += 1) {
    const monthIndex = startMonth + (admissionFee > 0 ? position : position);
    schedule.push({
      index,
      label: `Installment ${position + 1} · ${MONTHS[monthIndex % 12]}`,
      monthIndex: monthIndex % 12,
      amount: monthly,
      dueDate: addMonths(admissionDate, position + 1),
      paid: 0,
      balance: monthly,
      status: "Pending",
      isAdmission: false,
    });
    index += 1;
  }

  if (!schedule.length && totalFee > 0) {
    schedule.push({
      index: 0,
      label: "Course Fee",
      monthIndex: startMonth,
      amount: totalFee,
      dueDate: admissionDate,
      paid: 0,
      balance: totalFee,
      status: "Pending",
      isAdmission: false,
    });
    return schedule;
  }

  const scheduled = schedule.reduce((sum, item) => sum + item.amount, 0);
  const remainder = Math.round((totalFee - scheduled) * 100) / 100;
  if (remainder > 0.5) {
    schedule.push({
      index,
      label: "Balance / Course Fee",
      monthIndex: startMonth,
      amount: remainder,
      dueDate: null,
      paid: 0,
      balance: remainder,
      status: "Pending",
      isAdmission: false,
    });
  } else if (remainder < -0.5) {
    let excess = Math.abs(remainder);
    for (let position = schedule.length - 1; position >= 0 && excess > 0.5; position -= 1) {
      const item = schedule[position];
      const reduction = Math.min(item.amount, excess);
      item.amount = Math.round((item.amount - reduction) * 100) / 100;
      item.balance = item.amount;
      excess = Math.round((excess - reduction) * 100) / 100;
      if (item.amount <= 0.5) schedule.splice(position, 1);
    }
    schedule.forEach((item, position) => {
      item.index = position;
    });
  }

  return schedule;
}

/**
 * Allocate payments FIFO across the provided schedule. Payments are sorted by
 * payment date (oldest first). Returns the schedule with paid/balance/status
 * filled in, plus the per-payment allocation and any unallocated amount.
 */
export function allocatePaymentsFIFO(
  installments: InstallmentScheduleItem[],
  payments: PaymentInput[],
): {
  installments: InstallmentScheduleItem[];
  allocations: AllocatedPayment[][];
  unallocated: number;
} {
  const working = installments.map((item) => ({ ...item, paid: 0, balance: item.amount, status: "Pending" as InstallmentStatus }));
  const sorted = [...payments].sort((a, b) => {
    const da = coerceDate(a.paymentDate)?.getTime() ?? 0;
    const db = coerceDate(b.paymentDate)?.getTime() ?? 0;
    return da - db;
  });

  const allocations: AllocatedPayment[][] = [];
  let cursor = 0;
  let unallocated = 0;

  for (const payment of sorted) {
    let remaining = Math.max(0, Number(payment.amount) || 0);
    const applied: AllocatedPayment[] = [];

    while (remaining > 0.5 && cursor < working.length) {
      const item = working[cursor];
      const room = item.amount - item.paid;
      if (room <= 0.5) {
        cursor += 1;
        continue;
      }
      const appliedAmount = Math.min(room, remaining);
      item.paid += appliedAmount;
      remaining -= appliedAmount;
      applied.push({ index: item.index, label: item.label, amount: appliedAmount });
      if (item.paid >= item.amount - 0.5) cursor += 1;
    }

    if (remaining > 0.5) unallocated += remaining;
    allocations.push(applied);
  }

  for (const item of working) {
    item.paid = Math.round(item.paid * 100) / 100;
    item.balance = Math.round(Math.max(0, item.amount - item.paid) * 100) / 100;
    item.status = statusFor(item.amount, item.paid);
  }

  return { installments: working, allocations, unallocated: Math.round(unallocated * 100) / 100 };
}
