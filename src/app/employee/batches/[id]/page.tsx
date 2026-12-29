import { requireUser } from "@/lib/auth";
import mongoose from "mongoose";
import { redirect, notFound } from "next/navigation";
import { connectToDatabase } from "@/lib/db";
import Batch from "@/models/Batch";
import Link from "next/link";
import { ArrowLeft, FileSpreadsheet, CalendarDays, Clock3, DoorOpen, Layers, UserRound } from "lucide-react";
import EmployeeBatchAttendancePanel from "./EmployeeBatchAttendancePanel";
import { canEmployeeAccessBatch } from "@/lib/employee/day-batches";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function formatTime(value: unknown) {
  if (!value) return "—";
  const s = String(value).trim();
  const m = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return s;
  let h = Number(m[1]);
  const min = m[2];
  const ampm = m[3]?.toUpperCase();
  if (ampm === "PM" && h < 12) h += 12;
  if (ampm === "AM" && h === 12) h = 0;
  return new Date(2000, 0, 1, h, Number(min)).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
}

export default async function MyBatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user.role !== "EMPLOYEE") redirect("/dashboard");
  if (!user.employeeId || !mongoose.isValidObjectId(user.employeeId)) {
    return <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900 shadow-sm">
      <h1 className="text-lg font-extrabold">Employee account not linked</h1>
      <p className="mt-1 text-sm">Contact Super Admin to link your employee account.</p>
    </div>;
  }
  const { id } = await params;
  await connectToDatabase();
  if (!mongoose.isValidObjectId(id)) notFound();
  const batch = await Batch.findById(id).lean() as Record<string, unknown> | null;
  if (!batch) notFound();

  const allowed = canEmployeeAccessBatch(
    {
      id: String(user.id),
      employeeId: String(user.employeeId || ""),
      employeeCode: String(user.employeeCode || ""),
      name: String(user.name || ""),
      role: user.role,
      permissions: user.permissions,
    },
    batch
  );

  if (!allowed) {
    return <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900 shadow-sm">
      <h1 className="text-lg font-extrabold">Access denied</h1>
      <p className="mt-1 text-sm">You can only view batches assigned to you.</p>
    </div>;
  }

  const schedule = Array.isArray(batch.schedule) ? (batch.schedule as Array<Record<string, unknown>>) : [];
  const status = String(batch.status || "").replace(/_/g, " ");
  const course = String(batch.courseName || batch.courseCode || "—");

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-200 bg-gradient-to-r from-[#102a43] to-[#1e4976] px-5 py-5 text-white shadow-sm">
      <div className="min-w-0">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-sky-200"><CalendarDays size={13} /> My Batch · {status || "Active"}</div>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{String(batch.code || "Batch")} — {String(batch.name || "")}</h1>
        <p className="mt-1 text-xs text-sky-100">{course} · Room: {String(batch.room || "—")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={`/dashboard/batches/${String(batch._id)}/sheet`} target="_blank" className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-extrabold text-[#102a43] hover:bg-sky-50"><FileSpreadsheet size={14} /> Printable Batch Sheet</Link>
        <Link href="/employee/batches" className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"><ArrowLeft size={14} /> Back to My Batches</Link>
      </div>
    </div>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
        <h2 className="text-base font-extrabold text-[#102a43]">Weekly Schedule</h2>
        <p className="mt-0.5 text-xs font-semibold text-slate-500">Batch timetable slots · All times in IST</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="bg-[#eaf1f8] text-[11px] font-extrabold uppercase tracking-wider text-[#102a43]">
            <tr>
              <th className="px-4 py-3"><span className="inline-flex items-center gap-1"><CalendarDays size={12} /> Day</span></th>
              <th className="px-4 py-3"><span className="inline-flex items-center gap-1"><Clock3 size={12} /> Start</span></th>
              <th className="px-4 py-3">End</th>
              <th className="px-4 py-3"><span className="inline-flex items-center gap-1"><DoorOpen size={12} /> Room / Area</span></th>
              <th className="px-4 py-3"><span className="inline-flex items-center gap-1"><Layers size={12} /> Series</span></th>
              <th className="px-4 py-3"><span className="inline-flex items-center gap-1"><UserRound size={12} /> Faculty</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {schedule.map((s, i) => <tr key={i} className="hover:bg-slate-50">
              <td className="px-4 py-3 font-bold text-[#102a43]">{String(s.day || "")}</td>
              <td className="px-4 py-3 font-semibold tabular-nums text-slate-700">{formatTime(s.startTime)}</td>
              <td className="px-4 py-3 font-semibold tabular-nums text-slate-700">{formatTime(s.endTime)}</td>
              <td className="px-4 py-3 text-slate-700">{String(s.room || s.workArea || batch.room || "—")}</td>
              <td className="px-4 py-3"><span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">{String(s.series || "—")}</span></td>
              <td className="px-4 py-3 text-slate-700">{String(s.facultyName || batch.facultyName || "—")}</td>
            </tr>)}
            {!schedule.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-sm font-semibold text-slate-500">No schedule slots found for this batch.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>

    <EmployeeBatchAttendancePanel batchId={String(batch._id)} />
  </div>;
}
