import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { ensureCanonicalIndexes } from "@/lib/ensure-indexes";
import { formatINR, formatNumber } from "@/lib/format";
import { endOfIstDayExclusive, endOfIstMonthExclusive, endOfIstYearExclusive, startOfIstDay, startOfIstMonth, startOfIstYear } from "@/lib/ist-date";
import DashboardAuditClient, {
  type ConflictRow,
  type OrphanRow,
  type StudentAuditRow,
} from "@/components/dashboard/DashboardAuditClient";
import DashboardExportPanel from "@/components/dashboard/DashboardExportPanel";
import DashboardPeriodPicker from "@/components/dashboard/DashboardPeriodPicker";
import DashboardRangePanel, {
  type RangeAdmissionDetail,
  type RangePaymentDetail,
} from "@/components/dashboard/DashboardRangePanel";
import RecentAdmissionsCard, {
  type RecentAdmissionRow,
} from "@/components/dashboard/RecentAdmissionsCard";
import FeePayment from "@/models/FeePayment";
import ImportConflict from "@/models/ImportConflict";
import Student from "@/models/Student";

export const dynamic = "force-dynamic";

type Group = Record<string, unknown>;
type AuditParams = {
  tab?: string;
  audit?: string;
  period?: string;
  date?: string;
  from?: string;
  to?: string;
};
type Period = "day" | "month" | "year";

const KNOWN_CONFLICTS = [
  "19150 — Sahena Banu / Satyabrata Sikdar",
  "19527 — Md Muzammil Hussain / Dhruv Mandal",
  "20256 — Jiban Roy / Nirnita Das",
];

function iso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<AuditParams>;
}) {
  let currentUser;
  try {
    currentUser = await requirePermission("students.read");
  } catch {
    return <div className="notice-panel">Access restricted.</div>;
  }
  await ensureCanonicalIndexes();
  await connectToDatabase();
  const params = await searchParams;
  const now = new Date();
  const period: Period = ["day", "month", "year"].includes(params.period || "")
    ? (params.period as Period)
    : "month";
  const istParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) =>
    istParts.find((item) => item.type === type)?.value ?? "";
  const istDate = `${part("year")}-${part("month")}-${part("day")}`;
  const istMonth = `${part("year")}-${part("month")}`;
  const istYear = part("year");
  const selectedDate =
    params.date ||
    (period === "day" ? istDate : period === "month" ? istMonth : istYear);
  let rangeStart: Date;
  let rangeEnd: Date;
  if (period === "day") {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)
      ? selectedDate
      : istDate;
    rangeStart = startOfIstDay(base) ?? new Date();
    rangeEnd = endOfIstDayExclusive(base) ?? new Date(rangeStart.getTime() + 86400000);
  } else if (period === "month") {
    const base = /^\d{4}-\d{2}$/.test(selectedDate) ? selectedDate : istMonth;
    rangeStart = startOfIstMonth(base) ?? new Date();
    rangeEnd = endOfIstMonthExclusive(base) ?? new Date(rangeStart.getTime() + 86400000);
  } else {
    const base = /^\d{4}$/.test(selectedDate) ? selectedDate : istYear;
    rangeStart = startOfIstYear(base) ?? new Date();
    rangeEnd = endOfIstYearExclusive(base) ?? new Date(rangeStart.getTime() + 86400000);
  }
  const isIsoDate = (value?: string): value is string =>
    !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const detailFrom = isIsoDate(params.from) ? params.from : "";
  let detailTo = isIsoDate(params.to) ? params.to : "";
  if (detailFrom && detailTo && detailTo < detailFrom) detailTo = detailFrom;
  const hasRange = Boolean(detailFrom && detailTo);
  const detailStart = hasRange ? startOfIstDay(detailFrom) : null;
  let detailEnd: Date | null = null;
  if (detailStart) {
    const end = endOfIstDayExclusive(detailTo);
    detailEnd = !end || end <= detailStart ? new Date(detailStart.getTime() + 86400000) : end;
  }
  const trendFormat =
    period === "day"
      ? "%Y-%m-%d %H:00"
      : period === "year"
        ? "%Y-%m"
        : "%Y-%m-%d";
  const greetingHourValue = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  const greetingHour = Number(greetingHourValue) % 24;
  const greeting =
    greetingHour < 12
      ? "Good morning"
      : greetingHour < 17
        ? "Good afternoon"
        : "Good evening";
  const firstName = String(currentUser.name || "User")
    .trim()
    .split(/\s+/)[0];
  const istDateLabel = now.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const monthStart = startOfIstMonth(istMonth) ?? new Date();

  const [
    totalStudents,
    recentAdmissions,
    admissionsThisMonth,
    courses,
    topCourses,
    feeTotals,
    health,
    admissionTrend,
    feeTrend,
    recentFeed,
    orphanGroups,
    noFeeStudents,
    incompleteStudents,
    conflicts,
    rangeAdmissions,
    rangePayments,
  ] = await Promise.all([
    Student.countDocuments({ stCode: { $ne: "" } }),
    Student.countDocuments({
      admissionDate: { $gte: rangeStart, $lt: rangeEnd },
    }),
    Student.countDocuments({ admissionDate: { $gte: monthStart } }),
    Student.distinct("course", { course: { $ne: "" } }),
    Student.aggregate<Group>([
      { $match: { course: { $ne: "" } } },
      { $group: { _id: "$course", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 8 },
    ]),
    FeePayment.aggregate<Group>([
      {
        $group: {
          _id: null,
          total: { $sum: "$amountPaid" },
          matched: {
            $sum: { $cond: ["$isMappedToStudent", "$amountPaid", 0] },
          },
        },
      },
    ]),
    Student.aggregate<Group>([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          healthy: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$isProfileComplete", true] },
                    { $eq: ["$hasFeesMapped", true] },
                    { $eq: ["$hasPhoto", true] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    Student.aggregate<Group>([
      { $match: { admissionDate: { $gte: rangeStart, $lt: rangeEnd } } },
      {
        $group: {
          _id: {
            $dateToString: { format: trendFormat, date: "$admissionDate", timezone: "Asia/Kolkata" },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    FeePayment.aggregate<Group>([
      { $match: { paymentDate: { $gte: rangeStart, $lt: rangeEnd } } },
      {
        $group: {
          _id: { $dateToString: { format: trendFormat, date: "$paymentDate", timezone: "Asia/Kolkata" } },
          total: { $sum: "$amountPaid" },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Student.find({})
      .sort({ admissionDate: -1, dateOfAdmission: -1, createdAt: -1 })
      .limit(200)
      .select(
        "_id stCode cleanName fullName course admissionDate dateOfAdmission createdAt totalFee totalFeesPaid totalPaid dueAmount feeStatus",
      )
      .lean(),
    FeePayment.aggregate<Group>([
      { $match: { isMappedToStudent: false } },
      {
        $group: {
          _id: "$stCode",
          name: { $first: "$studentNameClean" },
          course: { $first: "$course" },
          paymentCount: { $sum: 1 },
          total: { $sum: "$amountPaid" },
          firstPayment: { $min: "$paymentDate" },
          lastPayment: { $max: "$paymentDate" },
        },
      },
      { $sort: { total: -1 } },
      { $limit: 200 },
    ]),
    Student.find({
      $or: [
        { feePaymentsCount: 0 },
        { feePaymentsCount: { $exists: false } },
        { hasFeesMapped: false },
      ],
    })
      .sort({ admissionDate: -1 })
      .limit(200)
      .select(
        "stCode cleanName fullName course admissionDate primaryPhone studentMobile",
      )
      .lean(),
    Student.find({
      $or: [
        { isProfileComplete: false },
        { isProfileComplete: { $exists: false } },
        { dataIssues: { $exists: true, $ne: [] } },
      ],
    })
      .sort({ admissionDate: -1 })
      .limit(200)
      .select(
        "stCode cleanName fullName fatherName address qualification formNo gender dob phones primaryPhone studentMobile missingFields dataIssues admissionDate",
      )
      .lean(),
    ImportConflict.find({ status: "OPEN" })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean(),
    detailStart && detailEnd
      ? Student.find({ admissionDate: { $gte: detailStart, $lt: detailEnd } })
          .sort({ admissionDate: 1, stCode: 1 })
          .limit(10000)
          .select(
            "_id stCode cleanName fullName fatherName course primaryPhone studentMobile admissionDate totalFee totalFeesPaid totalPaid dueAmount feeStatus",
          )
          .lean()
      : Promise.resolve([]),
    detailStart && detailEnd
      ? FeePayment.find({ paymentDate: { $gte: detailStart, $lt: detailEnd } })
          .sort({ paymentDate: 1 })
          .limit(10000)
          .select(
            "_id stCode studentNameClean rawStudentName course amountPaid paymentDate mrNo paymentMode feeBucket referenceNumber note",
          )
          .lean()
      : Promise.resolve([]),
  ]);

  const feeSummary = feeTotals[0] ?? { total: 0, matched: 0 };
  const totalFees = Number(feeSummary.total ?? 0);
  const matchedFees = Number(feeSummary.matched ?? 0);
  const orphanFees = totalFees - matchedFees;
  const healthSummary = health[0] ?? { total: 0, healthy: 0 };
  const healthScore = Number(healthSummary.total)
    ? Math.round(
        (Number(healthSummary.healthy) / Number(healthSummary.total)) * 100,
      )
    : 0;
  const topCourse = topCourses[0] ? String(topCourses[0]._id ?? "—") : "—";
  const maxAdmissions = Math.max(
    1,
    ...admissionTrend.map((item) => Number(item.count ?? 0)),
  );
  const maxFees = Math.max(
    1,
    ...feeTrend.map((item) => Number(item.total ?? 0)),
  );
  const maxCourse = Math.max(
    1,
    ...topCourses.map((item) => Number(item.count ?? 0)),
  );

  const orphanRows: OrphanRow[] = orphanGroups.map((group) => ({
    stCode: String(group._id ?? ""),
    name: String(group.name ?? ""),
    course: String(group.course ?? ""),
    paymentCount: Number(group.paymentCount ?? 0),
    total: Number(group.total ?? 0),
    firstPayment: iso(group.firstPayment),
    lastPayment: iso(group.lastPayment),
  }));
  const noFeeRows: StudentAuditRow[] = noFeeStudents.map((student) => ({
    stCode: String(student.stCode ?? ""),
    name: String(student.cleanName || student.fullName || ""),
    course: String(student.course ?? ""),
    admissionDate: iso(student.admissionDate),
    phone: String(student.primaryPhone || student.studentMobile || ""),
    missingFields: [],
    dataIssues: [],
    fatherName: "",
    address: "",
    qualification: "",
    formNo: "",
    gender: "",
    dob: null,
  }));
  const incompleteRows: StudentAuditRow[] = incompleteStudents.map(
    (student) => ({
      stCode: String(student.stCode ?? ""),
      name: String(student.cleanName || student.fullName || ""),
      course: String(student.course ?? ""),
      admissionDate: iso(student.admissionDate),
      phone: String(student.primaryPhone || student.studentMobile || ""),
      missingFields: Array.isArray(student.missingFields)
        ? student.missingFields.map(String)
        : [],
      dataIssues: Array.isArray(student.dataIssues)
        ? student.dataIssues.map(String)
        : [],
      fatherName: String(student.fatherName ?? ""),
      address: String(student.address ?? ""),
      qualification: String(student.qualification ?? ""),
      formNo: String(student.formNo ?? ""),
      gender: String(student.gender ?? ""),
      dob: iso(student.dob),
    }),
  );
  const conflictRows: ConflictRow[] = conflicts.map((conflict) => ({
    id: String(conflict._id),
    stCode: String(conflict.stCode ?? ""),
    rowNumber: Number(conflict.rowNumber ?? 0),
    primaryName: String(conflict.primaryName ?? ""),
    conflictingName: String(conflict.conflictingName ?? ""),
    fileName: String(conflict.fileName ?? ""),
    kind: String(conflict.kind ?? ""),
  }));
  const recentRows: RecentAdmissionRow[] = recentFeed
    .map((student) => {
      const totalFee = Number(student.totalFee ?? 0);
      const feesPaid = Number(student.totalFeesPaid ?? student.totalPaid ?? 0);
      const dueAmount = Number(student.dueAmount ?? Math.max(0, totalFee - feesPaid));
      const rawStatus = String(student.feeStatus ?? "");
      const feeStatus: RecentAdmissionRow["feeStatus"] =
        (/paid/i.test(rawStatus) && !/not|un/i.test(rawStatus)) || (totalFee > 0 && dueAmount <= 0)
          ? "Paid"
          : /partial/i.test(rawStatus) || feesPaid > 0
            ? "Partial"
            : "Due";
      return {
        id: String(student._id),
        stCode: String(student.stCode ?? ""),
        name: String(student.cleanName || student.fullName || "Name not recorded"),
        course: String(student.course ?? ""),
        admissionDate: iso(student.admissionDate ?? student.dateOfAdmission ?? student.createdAt),
        totalFee,
        feesPaid,
        dueAmount,
        feeStatus,
      };
    })
    .sort((a, b) => {
      const aTime = a.admissionDate ? new Date(a.admissionDate).getTime() : 0;
      const bTime = b.admissionDate ? new Date(b.admissionDate).getTime() : 0;
      return bTime - aTime;
    });

  const rangeAdmissionRows: RangeAdmissionDetail[] = rangeAdmissions.map(
    (student) => {
      const totalFee = Number(student.totalFee ?? 0);
      const feesPaid = Number(
        student.totalFeesPaid ?? student.totalPaid ?? 0,
      );
      const dueAmount = Number(
        student.dueAmount ?? Math.max(0, totalFee - feesPaid),
      );
      const rawStatus = String(student.feeStatus ?? "");
      const feeStatus =
        (/paid/i.test(rawStatus) && !/not|un/i.test(rawStatus)) ||
        (totalFee > 0 && dueAmount <= 0)
          ? "Paid"
          : /partial/i.test(rawStatus) || feesPaid > 0
            ? "Partial"
            : "Due";
      return {
        id: String(student._id),
        stCode: String(student.stCode ?? ""),
        name: String(student.cleanName || student.fullName || "Name not recorded"),
        fatherName: String(student.fatherName ?? ""),
        phone: String(student.primaryPhone || student.studentMobile || ""),
        course: String(student.course ?? ""),
        admissionDate: iso(student.admissionDate),
        totalFee,
        feesPaid,
        dueAmount,
        feeStatus,
      };
    },
  );
  const rangePaymentRows: RangePaymentDetail[] = rangePayments.map(
    (payment) => ({
      id: String(payment._id),
      stCode: String(payment.stCode ?? ""),
      name: String(
        payment.studentNameClean ||
          payment.rawStudentName ||
          "Name not recorded",
      ),
      course: String(payment.course ?? ""),
      amount: Number(payment.amountPaid ?? 0),
      paymentDate: iso(payment.paymentDate),
      mrNo: String(payment.mrNo ?? ""),
      paymentMode: String(payment.paymentMode ?? ""),
      feeBucket: String(payment.feeBucket ?? ""),
      referenceNumber: String(payment.referenceNumber ?? ""),
      note: String(payment.note ?? ""),
    }),
  );

  return (
    <section className="erp-dashboard">
      <div className="dashboard-banner">
        <div className="dashboard-banner-copy">
          <span className="eyebrow">COMMAND CENTER / LIVE</span>
          <h1>
            {greeting}, {firstName}
          </h1>
          <p>
            Empowering education through data — all figures are computed live
            from MongoDB admissions and fee records.
          </p>
        </div>
        <div className="dashboard-banner-side">
          <span className="dashboard-ist-date">IST · {istDateLabel}</span>
          <DashboardPeriodPicker period={period} value={selectedDate} />
        </div>
      </div>

      <DashboardExportPanel />

      <div className="notice-panel known-conflicts">
        <b>Data migration tip — duplicate registration numbers</b>
        <p>
          In Admission List 01.04.2025 TO 17.11.2026, check the Duplicate
          St_Code Conflicts tab right after the first import. These three pairs
          of different students share a code; assign distinct codes to keep all
          3,225 real individuals separated:
        </p>
        <ul>
          {KNOWN_CONFLICTS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>

      <div className="kpi-grid">
        <article className="kpi-card">
          <span>Total students</span>
          <strong className="tabular-nums">
            {formatNumber(totalStudents)}
          </strong>
          <small>
            +{formatNumber(recentAdmissions)} admissions in selected {period}
          </small>
        </article>
        <article className="kpi-card">
          <span>Total fees collected</span>
          <strong className="tabular-nums">{formatINR(totalFees)}</strong>
          <small>
            Matched {formatINR(matchedFees)} · Orphan {formatINR(orphanFees)}
          </small>
        </article>
        <article className="kpi-card">
          <span>Admissions this month</span>
          <strong className="tabular-nums">
            {formatNumber(admissionsThisMonth)}
          </strong>
          <small>
            {formatNumber(courses.length)} active courses · Top: {topCourse}
          </small>
        </article>
        <article className="kpi-card">
          <span>Data health score</span>
          <strong className="tabular-nums">{healthScore}%</strong>
          <small>Complete profile + mapped fees + photo</small>
        </article>
      </div>

      <DashboardRangePanel
        from={detailFrom}
        to={detailTo}
        admissions={rangeAdmissionRows}
        payments={rangePaymentRows}
      />

      <div className="dashboard-charts">
        <article className="erp-card">
          <h3>
            {period === "day"
              ? "Hourly"
              : period === "year"
                ? "Monthly"
                : "Daily"}{" "}
            admissions trend
          </h3>
          <div className="bar-chart">
            {admissionTrend.map((item) => (
              <div className="bar-row" key={String(item._id)}>
                <span>{String(item._id)}</span>
                <div className="bar-track">
                  <div
                    className="bar-fill blue"
                    style={{
                      width: `${(Number(item.count ?? 0) / maxAdmissions) * 100}%`,
                    }}
                  />
                </div>
                <b className="tabular-nums">
                  {formatNumber(Number(item.count ?? 0))}
                </b>
              </div>
            ))}
            {!admissionTrend.length && (
              <p className="empty-copy">No admissions in range.</p>
            )}
          </div>
        </article>
        <article className="erp-card">
          <h3>
            {period === "day"
              ? "Hourly"
              : period === "year"
                ? "Monthly"
                : "Daily"}{" "}
            fee collection
          </h3>
          <div className="bar-chart">
            {feeTrend.map((item) => (
              <div className="bar-row" key={String(item._id)}>
                <span>{String(item._id)}</span>
                <div className="bar-track">
                  <div
                    className="bar-fill green"
                    style={{
                      width: `${(Number(item.total ?? 0) / maxFees) * 100}%`,
                    }}
                  />
                </div>
                <b className="tabular-nums">
                  {formatINR(Number(item.total ?? 0))}
                </b>
              </div>
            ))}
            {!feeTrend.length && (
              <p className="empty-copy">No payments in range.</p>
            )}
          </div>
        </article>
        <article className="erp-card">
          <h3>Top courses</h3>
          <div className="bar-chart">
            {topCourses.map((item) => (
              <div className="bar-row" key={String(item._id)}>
                <Link
                  href={`/dashboard/students?course=${encodeURIComponent(String(item._id))}`}
                >
                  {String(item._id)}
                </Link>
                <div className="bar-track">
                  <div
                    className="bar-fill indigo"
                    style={{
                      width: `${(Number(item.count ?? 0) / maxCourse) * 100}%`,
                    }}
                  />
                </div>
                <b className="tabular-nums">
                  {formatNumber(Number(item.count ?? 0))}
                </b>
              </div>
            ))}
            {!topCourses.length && (
              <p className="empty-copy">No courses recorded.</p>
            )}
          </div>
        </article>
      </div>

      <div className="dashboard-lower-grid">
        <RecentAdmissionsCard rows={recentRows} />
        <div className="dashboard-audit-column">
          <DashboardAuditClient
            initialTab={params.audit ?? "orphans"}
            orphans={orphanRows}
            noFees={noFeeRows}
            incomplete={incompleteRows}
            conflicts={conflictRows}
          />
        </div>
      </div>
    </section>
  );
}
