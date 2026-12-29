"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, Download, Printer, RefreshCw, Users, CheckCircle2, Clock3, AlertCircle } from "lucide-react";

type Category = "ALL" | "DIPLOMA" | "CODING" | "SCHOOL";
type Status = "NOT_MARKED" | "PARTIAL" | "COMPLETE";

type Row = {
  batchId: string;
  code: string;
  name: string;
  category: Exclude<Category, "ALL">;
  categoryLabel: string;
  series: string[];
  course: string;
  timeSlot: string;
  startMinutes: number;
  room: string;
  teacherId: string;
  teacherName: string;
  scheduledToday: boolean;
  listedStudents: number;
  present: number;
  absent: number;
  leave: number;
  late: number;
  unmarked: number;
  attendanceStatus: Status;
  markedByName: string;
  subject: string;
  sessionNote: string;
};

type Totals = {
  batches: number;
  markedSheets: number;
  listedSeats: number;
  present: number;
  absent: number;
  leave: number;
  late: number;
  unmarked: number;
};

type TeacherGroup = {
  employeeId: string;
  name: string;
  department: string;
  designation: string;
  rows: Row[];
  totals: Totals;
};

type Report = {
  ok: true;
  date: string;
  dateLabel: string;
  weekday: string;
  filters: { teacherId: string; category: Category };
  categoryLabels: Record<Exclude<Category, "ALL">, string>;
  seriesBounds: Record<Exclude<Category, "ALL">, string>;
  teachers: TeacherGroup[];
  rows: Row[];
  totals: Totals;
};

const STATUS_LABEL: Record<Status, string> = {
  COMPLETE: "Complete",
  PARTIAL: "Partial",
  NOT_MARKED: "Not Marked",
};

const CATEGORY_OPTIONS: Array<{ value: Category; label: string }> = [
  { value: "ALL", label: "All Categories" },
  { value: "DIPLOMA", label: "Diploma (A/B)" },
  { value: "CODING", label: "Coding (C / Robotics)" },
  { value: "SCHOOL", label: "School (S)" },
];

const todayIst = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function StatusBadge({ status }: { status: Status }) {
  const style = status === "COMPLETE"
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : status === "PARTIAL"
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-slate-100 text-slate-600 border-slate-200";
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${style}`}>
    {status === "COMPLETE" ? <CheckCircle2 size={11} /> : status === "PARTIAL" ? <Clock3 size={11} /> : <AlertCircle size={11} />}
    {STATUS_LABEL[status]}
  </span>;
}

function TotalCard({ label, value, tone = "slate" }: { label: string; value: string | number; tone?: "slate" | "blue" | "green" | "amber" }) {
  const toneCls = tone === "green" ? "text-emerald-700" : tone === "blue" ? "text-blue-700" : tone === "amber" ? "text-amber-700" : "text-slate-900";
  return <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
    <div className={`mt-1 text-2xl font-extrabold tabular-nums ${toneCls}`}>{value}</div>
  </div>;
}

export default function TeacherBatchAttendanceRegister({
  initialDate,
  teacherOptions,
}: {
  initialDate: string;
  teacherOptions: Array<{ id: string; name: string }>;
}) {
  const [date, setDate] = useState(initialDate || todayIst());
  const [teacherId, setTeacherId] = useState("all");
  const [category, setCategory] = useState<Category>("ALL");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ date, teacherId, category });
      const res = await fetch(`/api/reports/teacher-batch-attendance?${qs.toString()}`, { cache: "no-store", signal });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Unable to load the attendance register.");
      setReport(json as Report);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Unable to load the attendance register.");
      }
    } finally {
      setLoading(false);
    }
  }, [date, teacherId, category]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const teacherNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of teacherOptions) map.set(opt.id, opt.name);
    for (const teacher of report?.teachers || []) map.set(teacher.employeeId, teacher.name);
    return map;
  }, [teacherOptions, report]);

  const exportExcel = async () => {
    if (!report || !report.rows.length) return;
    setExporting(true);
    try {
      const XLSX = await import("xlsx");
      const header = [
        "Teacher", "Batch Code", "Batch Name", "Category", "Series", "Course",
        "Time (IST)", "Room", "Listed Seats", "Present", "Absent", "Late", "Leave",
        "Unmarked", "Status", "Marked By", "Subject", "Date (IST)",
      ];
      const data = report.rows.map((r) => [
        teacherNameById.get(r.teacherId) || r.teacherName,
        r.code, r.name, r.categoryLabel, r.series.join(", "), r.course,
        r.timeSlot, r.room, r.listedStudents, r.present, r.absent, r.late, r.leave,
        r.unmarked, STATUS_LABEL[r.attendanceStatus], r.markedByName, r.subject, report.dateLabel,
      ]);
      data.push([
        "TOTAL", "", `${report.totals.batches} batches`, "", "", "", "", "",
        report.totals.listedSeats, report.totals.present, report.totals.absent,
        report.totals.late, report.totals.leave, report.totals.unmarked,
        `${report.totals.markedSheets} sheets marked`, "", "", report.dateLabel,
      ]);
      const sheet = XLSX.utils.aoa_to_sheet([header, ...data]);
      sheet["!cols"] = header.map((_, i) => ({ wch: i === 2 ? 30 : i === 6 || i === 15 ? 22 : 14 }));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, "Attendance Register");
      XLSX.writeFile(book, `teacher-attendance-register-${report.date}.xlsx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to export Excel.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200 bg-gradient-to-r from-[#102a43] to-[#1e4976] px-5 py-5 text-white shadow-sm">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-200">Institute Intelligence · Attendance</div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Teacher Batch &amp; Attendance Register</h1>
          <p className="mt-1 text-xs text-sky-100">
            Side-by-side daily attendance sheet by teacher, batch and course category · All times in IST
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white backdrop-blur">
          <CalendarDays size={15} /> {report?.weekday || ""} · {report?.dateLabel || date} (IST)
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:hidden">
        <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-xs font-bold text-slate-600">
          Attendance Date (IST)
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </label>
        <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-xs font-bold text-slate-600">
          Teacher
          <select
            value={teacherId}
            onChange={(e) => setTeacherId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            <option value="all">All Teachers</option>
            {teacherOptions.map((opt) => <option key={opt.id} value={opt.id}>{opt.name}</option>)}
            {teacherId !== "all" && !teacherOptions.some((opt) => opt.id === teacherId)
              ? <option value={teacherId}>{teacherNameById.get(teacherId) || "Selected Teacher"}</option>
              : null}
          </select>
        </label>
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-xs font-bold text-slate-600">
          Course Category
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Category)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            {CATEGORY_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            <RefreshCw size={14} /> Refresh
          </button>
          <button type="button" onClick={() => window.print()} disabled={!report} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            <Printer size={14} /> Print
          </button>
          <button type="button" onClick={() => void exportExcel()} disabled={exporting || !report?.rows.length} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f766e] px-3 py-2 text-xs font-bold text-white hover:bg-[#115e59] disabled:opacity-60">
            <Download size={14} /> {exporting ? "Exporting…" : "Export Excel"}
          </button>
        </div>
      </div>

      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</div> : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <TotalCard label="Batches" value={report?.totals.batches ?? "—"} />
        <TotalCard label="Sheets Marked" value={`${report?.totals.markedSheets ?? 0}/${report?.totals.batches ?? 0}`} tone="blue" />
        <TotalCard label="Listed Seats" value={report?.totals.listedSeats ?? "—"} />
        <TotalCard label="Present" value={report?.totals.present ?? "—"} tone="green" />
        <TotalCard label="Absent" value={report?.totals.absent ?? "—"} tone="amber" />
        <TotalCard label="Late / Leave" value={`${report?.totals.late ?? 0} / ${report?.totals.leave ?? 0}`} />
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-800">
            <Users size={16} className="text-[#1e4976]" /> Attendance Register Grid
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-700">{report?.rows.length ?? 0} batch sheets</span>
          </div>
          <div className="text-[11px] font-semibold text-slate-500">
            {category === "ALL" ? "All categories" : report?.categoryLabels[category]}
            {report ? ` · ${report.seriesBounds.DIPLOMA} · ${report.seriesBounds.CODING} · ${report.seriesBounds.SCHOOL}` : ""}
          </div>
        </div>

        <div className="max-h-[68vh] overflow-auto print:max-h-none print:overflow-visible">
          <table className="w-full min-w-[1180px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#eaf1f8] text-[11px] font-extrabold uppercase tracking-wide text-[#102a43]">
              <tr>
                <th className="sticky left-0 z-20 min-w-[160px] border-b border-r border-slate-300 bg-[#eaf1f8] px-3 py-2.5">Teacher</th>
                <th className="sticky left-[160px] z-20 min-w-[190px] border-b border-r border-slate-300 bg-[#eaf1f8] px-3 py-2.5">Batch</th>
                <th className="border-b border-slate-300 px-3 py-2.5">Category / Series</th>
                <th className="border-b border-slate-300 px-3 py-2.5">Time (IST)</th>
                <th className="border-b border-slate-300 px-3 py-2.5">Room</th>
                <th className="border-b border-slate-300 px-3 py-2.5 text-right">Listed</th>
                <th className="border-b border-slate-300 px-3 py-2.5 text-right">Present</th>
                <th className="border-b border-slate-300 px-3 py-2.5 text-right">Absent</th>
                <th className="border-b border-slate-300 px-3 py-2.5 text-right">Late</th>
                <th className="border-b border-slate-300 px-3 py-2.5 text-right">Leave</th>
                <th className="border-b border-slate-300 px-3 py-2.5 text-right">Unmarked</th>
                <th className="border-b border-slate-300 px-3 py-2.5">Status</th>
                <th className="border-b border-slate-300 px-3 py-2.5">Marked By</th>
              </tr>
            </thead>
            <tbody>
              {loading && !report ? Array.from({ length: 6 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  <td colSpan={13} className="border-b border-slate-200 px-3 py-3"><div className="h-4 w-full rounded bg-slate-100" /></td>
                </tr>
              )) : null}
              {report?.teachers.map((teacher) => (
                <TeacherGroupRows key={teacher.employeeId} teacher={teacher} />
              ))}
              {!loading && report && !report.rows.length ? (
                <tr><td colSpan={13} className="px-4 py-10 text-center text-sm font-semibold text-slate-500">No batch sheets match the selected date and filters.</td></tr>
              ) : null}
            </tbody>
            {report && report.rows.length ? (
              <tfoot className="bg-[#f1f5f9] text-xs font-extrabold text-[#102a43]">
                <tr>
                  <td className="sticky left-0 border-t-2 border-r border-slate-300 bg-[#f1f5f9] px-3 py-3" colSpan={5}>GRAND TOTAL · {report.totals.batches} batches · {report.totals.markedSheets} sheets marked</td>
                  <td className="border-t-2 border-slate-300 px-3 py-3 text-right tabular-nums">{report.totals.listedSeats}</td>
                  <td className="border-t-2 border-slate-300 px-3 py-3 text-right tabular-nums text-emerald-700">{report.totals.present}</td>
                  <td className="border-t-2 border-slate-300 px-3 py-3 text-right tabular-nums text-red-700">{report.totals.absent}</td>
                  <td className="border-t-2 border-slate-300 px-3 py-3 text-right tabular-nums text-amber-700">{report.totals.late}</td>
                  <td className="border-t-2 border-slate-300 px-3 py-3 text-right tabular-nums text-slate-600">{report.totals.leave}</td>
                  <td className="border-t-2 border-slate-300 px-3 py-3 text-right tabular-nums">{report.totals.unmarked}</td>
                  <td className="border-t-2 border-slate-300 px-3 py-3" colSpan={2} />
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </div>
    </div>
  );
}

function TeacherGroupRows({ teacher }: { teacher: TeacherGroup }) {
  return (
    <>
      <tr className="bg-sky-50/80 text-[11px] font-extrabold text-[#102a43]">
        <td className="sticky left-0 border-b border-r border-slate-200 bg-sky-50 px-3 py-2" colSpan={2}>
          {teacher.name}
          {teacher.designation ? <span className="ml-2 font-semibold text-slate-500">· {teacher.designation}</span> : null}
        </td>
        <td className="border-b border-slate-200 px-3 py-2" colSpan={4}>
          {teacher.rows.length} batch{teacher.rows.length === 1 ? "" : "es"}
          {teacher.department ? ` · ${teacher.department}` : ""}
        </td>
        <td className="border-b border-slate-200 px-3 py-2 text-right tabular-nums">{teacher.totals.listedSeats}</td>
        <td className="border-b border-slate-200 px-3 py-2 text-right tabular-nums text-emerald-700">{teacher.totals.present}</td>
        <td className="border-b border-slate-200 px-3 py-2 text-right tabular-nums text-red-700">{teacher.totals.absent}</td>
        <td className="border-b border-slate-200 px-3 py-2 text-right tabular-nums text-amber-700">{teacher.totals.late}</td>
        <td className="border-b border-slate-200 px-3 py-2 text-right tabular-nums">{teacher.totals.leave}</td>
        <td className="border-b border-slate-200 px-3 py-2 text-right tabular-nums">{teacher.totals.unmarked}</td>
        <td className="border-b border-slate-200 px-3 py-2" colSpan={2} />
      </tr>
      {teacher.rows.map((row) => (
        <tr key={row.batchId} className="odd:bg-white even:bg-slate-50/60 hover:bg-blue-50/40">
          <td className="sticky left-0 border-b border-r border-slate-200 bg-inherit px-3 py-2 font-semibold text-slate-700">{row.teacherName}</td>
          <td className="sticky left-[160px] border-b border-r border-slate-200 bg-inherit px-3 py-2">
            <div className="font-extrabold text-[#102a43]">{row.code}</div>
            <div className="text-[11px] text-slate-500">{row.name}</div>
          </td>
          <td className="border-b border-slate-200 px-3 py-2">
            <div className="font-semibold text-slate-700">{row.categoryLabel}</div>
            <div className="text-[11px] text-slate-500">{row.series.join(", ") || "—"}</div>
          </td>
          <td className="border-b border-slate-200 px-3 py-2 text-slate-700">{row.timeSlot}</td>
          <td className="border-b border-slate-200 px-3 py-2 text-slate-600">{row.room}</td>
          <td className="border-b border-slate-200 px-3 py-2 text-right font-bold tabular-nums">{row.listedStudents}</td>
          <td className="border-b border-slate-200 px-3 py-2 text-right font-bold tabular-nums text-emerald-700">{row.present}</td>
          <td className="border-b border-slate-200 px-3 py-2 text-right tabular-nums text-red-700">{row.absent}</td>
          <td className="border-b border-slate-200 px-3 py-2 text-right tabular-nums text-amber-700">{row.late}</td>
          <td className="border-b border-slate-200 px-3 py-2 text-right tabular-nums text-slate-600">{row.leave}</td>
          <td className="border-b border-slate-200 px-3 py-2 text-right tabular-nums text-slate-600">{row.unmarked}</td>
          <td className="border-b border-slate-200 px-3 py-2"><StatusBadge status={row.attendanceStatus} /></td>
          <td className="border-b border-slate-200 px-3 py-2 text-slate-600">{row.markedByName || "—"}</td>
        </tr>
      ))}
      {!teacher.rows.length ? (
        <tr><td colSpan={13} className="border-b border-slate-200 px-3 py-3 text-center text-slate-500">No batch sheets for this teacher on the selected date.</td></tr>
      ) : null}
    </>
  );
}
