"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";

type Category = "DIPLOMA" | "CODING" | "SCHOOL";

type Metrics = {
  listedStudents: number;
  totalPresent: number;
  todayPresent: number;
  todayListedSeats: number;
  idCardIssuedToday: number;
  idCardIssuedTotal: number;
  dropoutToday: number;
  dropoutMonth: number;
  admissionToday: number;
  admissionMonth: number;
  referralToday: number;
  referralMonth: number;
};

type BatchRow = {
  id: string;
  code: string;
  name: string;
  series: string[];
  category: Category;
  courseCode: string;
  courseName: string;
  teacherId: string;
  teacherName: string;
  timeSlot: string;
  startMinutes: number;
  room: string;
  scheduledToday: boolean;
  listedStudents: number;
  totalPresent: number;
  todayPresent: number;
  todayListedSeats: number;
  idCardIssuedToday: number;
  idCardIssuedTotal: number;
  dropoutToday: number;
  dropoutMonth: number;
  admissionToday: number;
  admissionMonth: number;
  referralToday: number;
  referralMonth: number;
  attendanceStatus: "NOT_MARKED" | "PARTIAL" | "COMPLETE";
};

type TeacherRow = {
  employeeId: string;
  name: string;
  department: string;
  designation: string;
  metrics: Metrics;
  categories: Record<Category, Metrics>;
  batches: BatchRow[];
};

type Report = {
  date: string;
  dateLabel: string;
  weekStart: string;
  weekEnd: string;
  monthKey: string;
  monthBanner: string;
  today: string;
  scope: { viewAll: boolean; employeeId: string; employeeName: string };
  seriesBounds: Record<Category, string>;
  categoryLabels: Record<Category, string>;
  dayTotal: Metrics;
  categories: Record<Category, Metrics>;
  teachers: TeacherRow[];
  batches: BatchRow[];
};

const CATS: Category[] = ["DIPLOMA", "CODING", "SCHOOL"];

const TIPS = {
  date: "Selected IST calendar day (Asia/Kolkata), shown as DD-MM-YYYY. Total Present covers the Monday–Sunday IST week containing this date.",
  listed: "Deduplicated unique ACTIVE students enrolled in the scope's batches. A student enrolled in 2+ batches is counted once here (multi-batch seat enrollment is counted per batch in Today's Present).",
  totalPresent: "Unique listed students marked PRESENT or LATE at least once in any batch attendance sheet during the Monday–Sunday IST week containing the selected date.",
  todayPresent: "X/Y over batches scheduled on the selected date: X = distinct PRESENT/LATE students on this date, Y = listed seats in those batches (multi-batch seats included). Shows 0/0 when no batch is scheduled.",
  idCard: "ID Card Issued (today / total): downloaded ID card issues for the listed students, by IST issuedAt date = selected day / all-time.",
  dropout: "Dropout (today / month): deduplicated DROPPED_OUT movement events affecting the scope's batches, by IST effectiveDate = selected day / selected month.",
  admission: "Admission (today / month): listed students whose IST admissionDate (or dateOfAdmission) falls on the selected day / selected month.",
  referral: "Referral Form Collected (today / month): listed students admitted with a referral source (linked referral, referral name or reference) on the selected IST day / month.",
  diploma: "Diploma A/B series: A1–A48 and B1–B48. Active batches without an A/B/C/S series fall back to their linked Course category so no active batch is dropped.",
  coding: "Coding C series: C1–C20 plus SM I–VI / Robotics / coding course names. Active batches without an A/B/C/S series fall back to their linked Course category so no active batch is dropped.",
  school: "School S series: S1–S24. Active batches without an A/B/C/S series fall back to their linked Course category so no active batch is dropped.",
};

function Tip({ text, label }: { text: string; label?: string }) {
  return (
    <span className="dsr-tip" title={text}>
      {label ? <>{label} <span className="dsr-tip-mark">i</span></> : <span className="dsr-tip-mark">i</span>}
    </span>
  );
}

function shiftIstDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function todayIst(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function sumMetrics(list: Metrics[]): Metrics {
  const out: Metrics = {
    listedStudents: 0, totalPresent: 0, todayPresent: 0, todayListedSeats: 0,
    idCardIssuedToday: 0, idCardIssuedTotal: 0, dropoutToday: 0, dropoutMonth: 0,
    admissionToday: 0, admissionMonth: 0, referralToday: 0, referralMonth: 0,
  };
  for (const m of list) {
    out.totalPresent += m.totalPresent;
    out.todayPresent += m.todayPresent;
    out.todayListedSeats += m.todayListedSeats;
    out.idCardIssuedToday += m.idCardIssuedToday;
    out.idCardIssuedTotal += m.idCardIssuedTotal;
    out.dropoutToday += m.dropoutToday;
    out.dropoutMonth += m.dropoutMonth;
    out.admissionToday += m.admissionToday;
    out.admissionMonth += m.admissionMonth;
    out.referralToday += m.referralToday;
    out.referralMonth += m.referralMonth;
  }
  out.listedStudents = list.reduce((sum, m) => sum + m.listedStudents, 0);
  return out;
}

function MetricSheet({ title, dateLabel, monthBanner, metrics }: {
  title: string; dateLabel: string; monthBanner: string; metrics: Metrics | null;
}) {
  const m = metrics;
  const rows: Array<{ label: string; tip: string; value: string }> = [
    { label: "Date:", tip: TIPS.date, value: dateLabel },
    { label: "Listed Students", tip: TIPS.listed, value: String(m?.listedStudents ?? 0) },
    { label: "Total Present", tip: TIPS.totalPresent, value: String(m?.totalPresent ?? 0) },
    { label: "Today's Present", tip: TIPS.todayPresent, value: `${m?.todayPresent ?? 0}/${m?.todayListedSeats ?? 0}` },
    { label: "ID Card Issued", tip: TIPS.idCard, value: `${m?.idCardIssuedToday ?? 0}/${m?.idCardIssuedTotal ?? 0}` },
    { label: "Dropout", tip: TIPS.dropout, value: `${m?.dropoutToday ?? 0}/${m?.dropoutMonth ?? 0}` },
    { label: "Admission", tip: TIPS.admission, value: `${m?.admissionToday ?? 0}/${m?.admissionMonth ?? 0}` },
    { label: "Referral Form Collected", tip: TIPS.referral, value: `${m?.referralToday ?? 0}/${m?.referralMonth ?? 0}` },
  ];
  return (
    <div className="dsr-sheet-wrap">
      <div className="dsr-sheet-title">{title}</div>
      <table className="dsr-sheet-table">
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th><Tip text={row.tip} label={row.label} /></th>
              <td>{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="dsr-sheet-footer">{monthBanner}</div>
    </div>
  );
}

export default function DailyStudentSummaryCard({
  scope = "admin",
  initialDate,
}: {
  scope?: "admin" | "employee";
  initialDate?: string;
}) {
  const [date, setDate] = useState(initialDate || todayIst());
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"teachers" | "batches">("teachers");
  const [categoryFilter, setCategoryFilter] = useState<Category | "ALL">("ALL");
  const [scheduledOnly, setScheduledOnly] = useState(true);
  const [sortKey, setSortKey] = useState<keyof Metrics | "name">("listedStudents");
  const [sortDesc, setSortDesc] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [drawer, setDrawer] = useState<TeacherRow | null>(null);

  const load = useCallback(async (targetDate: string, signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/reports/daily-student-summary?date=${encodeURIComponent(targetDate)}`, {
        cache: "no-store", signal,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Unable to load daily report.");
      setReport(data as Report);
    } catch (err) {
      if ((err as Error).name !== "AbortError") setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(date, controller.signal);
    return () => controller.abort();
  }, [date, load]);

  const isEmployee = scope === "employee";
  const title = isEmployee ? "My Daily Student & Batch Attendance Report" : "Daily Student & Batch Attendance Report";

  const kpiCards = useMemo(() => {
    if (!report) return [];
    return [
      { key: "total", label: isEmployee ? "My Total" : "Day Total", metrics: report.dayTotal, tip: TIPS.listed },
      ...CATS.map((cat) => ({
        key: cat,
        label: report.categoryLabels[cat],
        metrics: report.categories[cat],
        tip: TIPS[cat.toLowerCase() as "diploma" | "coding" | "school"],
      })),
    ];
  }, [report, isEmployee]);

  const sortedTeachers = useMemo(() => {
    if (!report) return [];
    const rows = [...report.teachers];
    rows.sort((a, b) => {
      if (sortKey === "name") return sortDesc ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name);
      const av = a.metrics[sortKey];
      const bv = b.metrics[sortKey];
      return sortDesc ? bv - av : av - bv;
    });
    return rows;
  }, [report, sortKey, sortDesc]);

  const filteredBatches = useMemo(() => {
    if (!report) return [];
    return report.batches.filter((b) =>
      (categoryFilter === "ALL" || b.category === categoryFilter)
      && (!scheduledOnly || b.scheduledToday)
    ).sort((a, b) => a.startMinutes - b.startMinutes || a.code.localeCompare(b.code));
  }, [report, categoryFilter, scheduledOnly]);

  const groupedBatches = useMemo(() => {
    const groups = new Map<Category, BatchRow[]>();
    for (const cat of CATS) groups.set(cat, []);
    for (const batch of filteredBatches) groups.get(batch.category)?.push(batch);
    return groups;
  }, [filteredBatches]);

  const batchMetrics = (rows: BatchRow[]) => {
    // For batch-wise grouped subtotals, seats are summed across batches because
    // each batch has its own attendance sheet and multi-batch students occupy one
    // seat in every batch they belong to.
    return sumMetrics(rows.map((b) => ({
      listedStudents: b.listedStudents,
      totalPresent: b.totalPresent,
      todayPresent: b.todayPresent,
      todayListedSeats: b.todayListedSeats,
      idCardIssuedToday: b.idCardIssuedToday ?? 0, idCardIssuedTotal: b.idCardIssuedTotal ?? 0,
      dropoutToday: b.dropoutToday ?? 0, dropoutMonth: b.dropoutMonth ?? 0,
      admissionToday: b.admissionToday ?? 0, admissionMonth: b.admissionMonth ?? 0,
      referralToday: b.referralToday ?? 0, referralMonth: b.referralMonth ?? 0,
    })));
  };

  const toggleSort = (key: keyof Metrics | "name") => {
    if (sortKey === key) setSortDesc((v) => !v);
    else { setSortKey(key); setSortDesc(true); }
  };

  const exportExcel = async () => {
    if (!report) return;
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const m = report.dayTotal;
    const summary = [
      ["Daily Student & Batch Attendance Report"],
      ["Date:", report.dateLabel],
      ["Listed Students", m.listedStudents],
      ["Total Present", m.totalPresent],
      ["Today's Present", `${m.todayPresent}/${m.todayListedSeats}`],
      ["ID Card Issued", `${m.idCardIssuedToday}/${m.idCardIssuedTotal}`],
      ["Dropout", `${m.dropoutToday}/${m.dropoutMonth}`],
      ["Admission", `${m.admissionToday}/${m.admissionMonth}`],
      ["Referral Form Collected", `${m.referralToday}/${m.referralMonth}`],
      [report.monthBanner],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), "Summary");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sortedTeachers.map((t) => ({
      Teacher: t.name, Department: t.department, ...t.metrics,
    }))), "Teacher-Wise");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredBatches.map((b) => ({
      Category: report.categoryLabels[b.category], Code: b.code, Batch: b.name,
      Series: b.series.join(", "), Course: b.courseName, Faculty: b.teacherName,
      "Time Slot": b.timeSlot, "Scheduled Today": b.scheduledToday ? "Yes" : "No",
      "Listed Students": b.listedStudents, "Total Present": b.totalPresent,
      "Today's Present": `${b.todayPresent}/${b.todayListedSeats}`,
      "Attendance Status": b.attendanceStatus,
    }))), "Batch-Wise");
    XLSX.writeFile(wb, `Daily_Student_Report_${report.date}.xlsx`);
  };

  const metricCells = (m: Metrics) => (
    <>
      <td title={TIPS.listed}>{m.listedStudents}</td>
      <td title={TIPS.totalPresent}>{m.totalPresent}</td>
      <td title={TIPS.todayPresent}>{m.todayPresent}/{m.todayListedSeats}</td>
      <td title={TIPS.idCard}>{m.idCardIssuedToday}/{m.idCardIssuedTotal}</td>
      <td title={TIPS.dropout}>{m.dropoutToday}/{m.dropoutMonth}</td>
      <td title={TIPS.admission}>{m.admissionToday}/{m.admissionMonth}</td>
      <td title={TIPS.referral}>{m.referralToday}/{m.referralMonth}</td>
    </>
  );

  return (
    <section className="dsr-panel">
      <div className="dsr-toolbar dsr-no-print">
        <strong style={{ fontSize: 13, color: "#0f2745", marginRight: "auto" }}>{title}</strong>
        <div className="dsr-date">
          <button type="button" className="dsr-btn" onClick={() => setDate((d) => shiftIstDate(d, -1))}>Prev</button>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Report IST date" />
          <button type="button" className="dsr-btn" onClick={() => setDate(todayIst())}>Today</button>
          <button type="button" className="dsr-btn" onClick={() => setDate((d) => shiftIstDate(d, 1))}>Next</button>
        </div>
        <button type="button" className="dsr-btn" onClick={() => window.print()} disabled={!report}>Print Report</button>
        <button type="button" className="dsr-btn primary" onClick={exportExcel} disabled={!report}>Export Excel</button>
      </div>

      {error && <div className="notice-panel" role="alert">{error}</div>}
      {loading && !report && <div className="skeleton-line" style={{ height: 180 }} />}

      {report && (
        <>
          <div className="dsr-kpis">
            {kpiCards.map((card) => (
              <div className="dsr-kpi" key={card.key} title={card.tip}>
                <span><Tip text={card.tip} label={card.label} /></span>
                <strong>{card.metrics.listedStudents}</strong>
                <small>
                  Week Present {card.metrics.totalPresent} · Today {card.metrics.todayPresent}/{card.metrics.todayListedSeats}
                </small>
              </div>
            ))}
          </div>

          <div className="dsr-card">
            <div className="dsr-card-head">
              <h2 className="dsr-card-title">Daily Student Summary — {report.dateLabel}</h2>
              <small style={{ color: "#64748b" }}>
                IST week {report.weekStart} → {report.weekEnd} · Hover <span className="dsr-tip-mark">i</span> for metric definitions
              </small>
            </div>
            <div className="dsr-sheet-grid">
              <MetricSheet
                title={isEmployee ? `My Total — ${report.scope.employeeName || "Faculty"}` : "Day Total (All Combined)"}
                dateLabel={report.dateLabel}
                monthBanner={report.monthBanner}
                metrics={report.dayTotal}
              />
              {CATS.map((cat) => (
                <MetricSheet
                  key={cat}
                  title={`${report.categoryLabels[cat]} · ${report.seriesBounds[cat]}`}
                  dateLabel={report.dateLabel}
                  monthBanner={report.monthBanner}
                  metrics={report.categories[cat]}
                />
              ))}
            </div>
          </div>

          <div className="dsr-card">
            <div className="dsr-card-head">
              <div className="dsr-tabs dsr-no-print">
                <button type="button" className={`dsr-chip ${tab === "teachers" ? "active" : ""}`} onClick={() => setTab("teachers")}>
                  Teacher-Wise ({report.teachers.length})
                </button>
                <button type="button" className={`dsr-chip ${tab === "batches" ? "active" : ""}`} onClick={() => setTab("batches")}>
                  Batch-Wise ({report.batches.length})
                </button>
              </div>
              {tab === "batches" && (
                <div className="dsr-no-print" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <button type="button" className={`dsr-chip ${categoryFilter === "ALL" ? "active" : ""}`} onClick={() => setCategoryFilter("ALL")}>All</button>
                  {CATS.map((cat) => (
                    <button type="button" key={cat} className={`dsr-chip ${categoryFilter === cat ? "active" : ""}`} onClick={() => setCategoryFilter(cat)}>
                      {report.categoryLabels[cat]}
                    </button>
                  ))}
                  <button type="button" className={`dsr-chip ${scheduledOnly ? "active" : ""}`} onClick={() => setScheduledOnly((v) => !v)}>
                    {scheduledOnly ? "Scheduled Today Only" : "All Active Batches"}
                  </button>
                </div>
              )}
            </div>

            {tab === "teachers" ? (
              <div className="dsr-table-wrap">
                <table className="dsr-table">
                  <thead>
                    <tr>
                      <th onClick={() => toggleSort("name")}>Teacher {sortKey === "name" ? (sortDesc ? "▼" : "▲") : ""}</th>
                      <th onClick={() => toggleSort("listedStudents")}><Tip text={TIPS.listed} label="Listed" /></th>
                      <th onClick={() => toggleSort("totalPresent")}><Tip text={TIPS.totalPresent} label="Total Present" /></th>
                      <th onClick={() => toggleSort("todayPresent")}><Tip text={TIPS.todayPresent} label="Today's Present" /></th>
                      <th onClick={() => toggleSort("idCardIssuedToday")}><Tip text={TIPS.idCard} label="ID Card Issued" /></th>
                      <th onClick={() => toggleSort("dropoutToday")}><Tip text={TIPS.dropout} label="Dropout" /></th>
                      <th onClick={() => toggleSort("admissionToday")}><Tip text={TIPS.admission} label="Admission" /></th>
                      <th onClick={() => toggleSort("referralToday")}><Tip text={TIPS.referral} label="Referral Form" /></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedTeachers.length === 0 && <tr><td colSpan={8} style={{ textAlign: "center", color: "#64748b" }}>No scheduled batches for this date.</td></tr>}
                    {sortedTeachers.map((teacher) => (
                      <Fragment key={teacher.employeeId}>
                        <tr className="dsr-clickable" onClick={() => setDrawer(teacher)}>
                          <td>
                            <button
                              type="button"
                              className="dsr-no-print"
                              style={{ border: 0, background: "transparent", cursor: "pointer", fontWeight: 800, color: "#17345c", marginRight: 6 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpanded((prev) => ({ ...prev, [teacher.employeeId]: !prev[teacher.employeeId] }));
                              }}
                              aria-label="Toggle category split"
                            >
                              {expanded[teacher.employeeId] ? "▾" : "▸"}
                            </button>
                            {teacher.name}
                            {teacher.department && <small style={{ color: "#64748b", marginLeft: 6 }}>{teacher.department}</small>}
                          </td>
                          {metricCells(teacher.metrics)}
                        </tr>
                        {expanded[teacher.employeeId] && CATS.map((cat) => (
                          <tr key={`${teacher.employeeId}-${cat}`} className="dsr-split">
                            <td>{report.categoryLabels[cat]} <span style={{ color: "#94a3b8" }}>({report.seriesBounds[cat]})</span></td>
                            {metricCells(teacher.categories[cat])}
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                    <tr className="dsr-grand">
                      <td>Day Total {isEmployee ? "(My Total)" : ""}</td>
                      {metricCells(report.dayTotal)}
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="dsr-table-wrap">
                <table className="dsr-table">
                  <thead>
                    <tr>
                      <th>Batch / Series / Course</th>
                      <th>Teacher</th>
                      <th>Time Slot</th>
                      <th><Tip text={TIPS.listed} label="Listed" /></th>
                      <th><Tip text={TIPS.totalPresent} label="Week Present" /></th>
                      <th><Tip text={TIPS.todayPresent} label="Today's Present" /></th>
                      <th><Tip text={TIPS.idCard} label="ID Card" /></th>
                      <th><Tip text={TIPS.dropout} label="Dropout" /></th>
                      <th><Tip text={TIPS.admission} label="Admission" /></th>
                      <th><Tip text={TIPS.referral} label="Referral" /></th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CATS.filter((cat) => (groupedBatches.get(cat) || []).length > 0).map((cat) => {
                      const rows = groupedBatches.get(cat) || [];
                      const totals = batchMetrics(rows);
                      return (
                        <Fragment key={cat}>
                          <tr className="dsr-subtotal">
                            <td colSpan={3}>{report.categoryLabels[cat]} ({report.seriesBounds[cat]}) — {rows.length} batches</td>
                            <td title={TIPS.listed}>{totals.listedStudents}</td>
                            <td title={TIPS.totalPresent}>{totals.totalPresent}</td>
                            <td title={TIPS.todayPresent}>{totals.todayPresent}/{totals.todayListedSeats}</td>
                            <td />
                          </tr>
                          {rows.map((b) => (
                            <tr key={b.id}>
                              <td>
                                <strong>{b.code}</strong> {b.name}
                                <small style={{ color: "#64748b", display: "block" }}>
                                  {b.series.join(", ") || "—"} · {b.courseCode || b.courseName || "—"}
                                </small>
                              </td>
                              <td>{b.teacherName || "—"}</td>
                              <td>{b.timeSlot || (b.scheduledToday ? "Scheduled" : "—")}</td>
                              <td title={TIPS.listed}>{b.listedStudents}</td>
                              <td title={TIPS.totalPresent}>{b.totalPresent}</td>
                              <td title={TIPS.todayPresent}>{b.todayPresent}/{b.todayListedSeats}</td>
                              <td title={TIPS.idCard}>{b.idCardIssuedToday ?? 0}/{b.idCardIssuedTotal ?? 0}</td>
                              <td title={TIPS.dropout}>{b.dropoutToday ?? 0}/{b.dropoutMonth ?? 0}</td>
                              <td title={TIPS.admission}>{b.admissionToday ?? 0}/{b.admissionMonth ?? 0}</td>
                              <td title={TIPS.referral}>{b.referralToday ?? 0}/{b.referralMonth ?? 0}</td>
                              <td>{b.attendanceStatus.replace("_", " ")}</td>
                            </tr>
                          ))}
                        </Fragment>
                      );
                    })}
                    {filteredBatches.length === 0 && <tr><td colSpan={11} style={{ textAlign: "center", color: "#64748b" }}>No batches match the selected filters.</td></tr>}
                    <tr className="dsr-grand">
                      <td colSpan={3}>Grand Total ({filteredBatches.length} batches)</td>
                      {(() => {
                        const totals = batchMetrics(filteredBatches);
                        return (
                          <>
                            <td title={TIPS.listed}>{totals.listedStudents}</td>
                            <td title={TIPS.totalPresent}>{totals.totalPresent}</td>
                            <td title={TIPS.todayPresent}>{totals.todayPresent}/{totals.todayListedSeats}</td>
                            <td />
                          </>
                        );
                      })()}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {drawer && report && (
        <div className="dsr-slideover-backdrop dsr-no-print" onClick={() => setDrawer(null)}>
          <div className="dsr-slideover" onClick={(e) => e.stopPropagation()}>
            <div className="dsr-card-head">
              <div>
                <span className="eyebrow">TEACHER DETAIL · {report.dateLabel}</span>
                <h2 className="dsr-card-title">{drawer.name}</h2>
                <small style={{ color: "#64748b" }}>{drawer.designation} {drawer.department ? `· ${drawer.department}` : ""}</small>
              </div>
              <button type="button" className="dsr-btn" onClick={() => setDrawer(null)}>Close</button>
            </div>
            <div className="dsr-kpis" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
              <div className="dsr-kpi" title={TIPS.listed}><span>Listed Students</span><strong>{drawer.metrics.listedStudents}</strong></div>
              <div className="dsr-kpi" title={TIPS.totalPresent}><span>Total Present (Week)</span><strong>{drawer.metrics.totalPresent}</strong></div>
              <div className="dsr-kpi" title={TIPS.todayPresent}><span>Today&apos;s Present</span><strong>{drawer.metrics.todayPresent}/{drawer.metrics.todayListedSeats}</strong></div>
              <div className="dsr-kpi" title={TIPS.idCard}><span>ID Card Issued</span><strong>{drawer.metrics.idCardIssuedToday}/{drawer.metrics.idCardIssuedTotal}</strong></div>
            </div>
            <MetricSheet title={`Summary — ${drawer.name}`} dateLabel={report.dateLabel} monthBanner={report.monthBanner} metrics={drawer.metrics} />
            <div className="dsr-card" style={{ padding: 12 }}>
              <h3 className="dsr-card-title" style={{ fontSize: 13 }}>Day&apos;s Batches ({drawer.batches.length})</h3>
              <div className="dsr-table-wrap">
                <table className="dsr-table" style={{ minWidth: 560 }}>
                  <thead>
                    <tr><th>Time / Batch</th><th>Series · Course</th><th>Listed</th><th>Today&apos;s Present</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {drawer.batches.map((b) => (
                      <tr key={b.id}>
                        <td><strong>{b.timeSlot || "—"}</strong><small style={{ display: "block", color: "#64748b" }}>{b.code} {b.name}</small></td>
                        <td>{b.series.join(", ") || "—"} · {b.courseName || b.courseCode || "—"}</td>
                        <td>{b.listedStudents}</td>
                        <td>{b.todayPresent}/{b.todayListedSeats}</td>
                        <td>{b.attendanceStatus.replace("_", " ")}</td>
                      </tr>
                    ))}
                    {drawer.batches.length === 0 && <tr><td colSpan={5} style={{ textAlign: "center", color: "#64748b" }}>No batches scheduled today.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", background: "#17345c", color: "#fff", borderRadius: 8, fontWeight: 800, fontSize: 12 }}>
                <span>Day Total</span>
                <span>Listed {drawer.metrics.listedStudents} · Week Present {drawer.metrics.totalPresent} · Today {drawer.metrics.todayPresent}/{drawer.metrics.todayListedSeats}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
