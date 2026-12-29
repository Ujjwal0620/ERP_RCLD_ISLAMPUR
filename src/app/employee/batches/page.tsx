import { requireUser } from "@/lib/auth";
import mongoose from "mongoose";
import { redirect } from "next/navigation";
import { todayIstDate } from "@/lib/ist-date";
import { CalendarDays } from "lucide-react";
import EmployeeDayBatches from "@/components/employee/EmployeeDayBatches";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export default async function MyBatchesPage() {
  const user = await requireUser();
  if (user.role !== "EMPLOYEE") redirect("/dashboard");
  if (!user.employeeId || !mongoose.isValidObjectId(user.employeeId)) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900 shadow-sm">
        <h1 className="text-lg font-extrabold">Employee account not linked</h1>
        <p className="mt-1 text-sm">Contact Super Admin to link your employee account.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200 bg-gradient-to-r from-[#102a43] to-[#1e4976] px-5 py-5 text-white shadow-sm">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-sky-200"><CalendarDays size={13} /> Day-wise Schedule · IST</div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Assigned Batches</h1>
          <p className="mt-1 text-xs text-sky-100">Only batches scheduled for you on the selected IST day, with per-slot faculty precedence.</p>
        </div>
      </div>
      <EmployeeDayBatches initialDate={todayIstDate()} />
    </div>
  );
}
