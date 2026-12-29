import { requireUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { connectToDatabase } from "@/lib/db";
import Employee from "@/models/Employee";
import { UserRound, ShieldCheck, KeyRound, BadgeCheck, Building2, BriefcaseBusiness, Mail, Phone, CalendarDays } from "lucide-react";
import ProfilePasswordForm from "./ProfilePasswordForm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function EmployeeProfilePage() {
  const user = await requireUser();
  if (user.role !== "EMPLOYEE") redirect("/dashboard");
  await connectToDatabase();
  const employee = user.employeeId
    ? await Employee.findById(user.employeeId).select("fullName employeeId department designation personalEmail primaryMobile dateOfJoining status employmentType").lean() as Record<string, unknown> | null
    : null;

  const fields = [
    { label: "Full Name", value: String(employee?.fullName || user.name), icon: UserRound },
    { label: "Employee Code", value: String(employee?.employeeId || user.employeeCode || "—"), icon: BadgeCheck },
    { label: "Department", value: String(employee?.department || "—"), icon: Building2 },
    { label: "Designation", value: String(employee?.designation || "—"), icon: BriefcaseBusiness },
    { label: "Personal Email", value: String(employee?.personalEmail || user.email || "—"), icon: Mail },
    { label: "Primary Mobile", value: String(employee?.primaryMobile || "—"), icon: Phone },
    { label: "Employment Status", value: String(employee?.status || "—").replace(/_/g, " "), icon: ShieldCheck },
    { label: "Employment Type", value: String(employee?.employmentType || "—").replace(/_/g, " "), icon: BriefcaseBusiness },
    { label: "Date of Joining", value: employee?.dateOfJoining ? new Date(employee.dateOfJoining as string | Date).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "—", icon: CalendarDays },
  ];

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-gradient-to-r from-[#102a43] to-[#1e4976] px-5 py-5 text-white shadow-sm">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-xl font-extrabold ring-1 ring-white/30">
        {String(employee?.fullName || user.name).slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-200">My Profile</div>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight">{String(employee?.fullName || user.name)}</h1>
        <p className="mt-0.5 text-xs text-sky-100">Personal details are read-only. Password change is available below.</p>
      </div>
    </div>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
        <h2 className="text-base font-extrabold text-[#102a43]">Profile Details</h2>
        <p className="mt-0.5 text-xs font-semibold text-slate-500">Linked employee record · RCLD Islampur</p>
      </div>
      <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {label}<Icon size={14} className="text-blue-600" />
            </div>
            <div className="mt-1.5 break-words text-sm font-extrabold text-[#102a43]">{value}</div>
          </div>
        ))}
      </div>
    </section>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
        <span className="rounded-xl bg-blue-50 p-2 text-blue-700"><KeyRound size={18} /></span>
        <div>
          <h2 className="text-base font-extrabold text-[#102a43]">Change Password</h2>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">Changing your password refreshes your session and invalidates older sessions.</p>
        </div>
      </div>
      <div className="p-5"><ProfilePasswordForm /></div>
    </section>
  </div>;
}
