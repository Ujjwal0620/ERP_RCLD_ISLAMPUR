import { requireUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { connectToDatabase } from "@/lib/db";
import Employee from "@/models/Employee";
import ProfilePasswordForm from "./ProfilePasswordForm";

export const runtime = "nodejs";

export default async function EmployeeProfilePage() {
  const user = await requireUser();
  if (user.role !== "EMPLOYEE") redirect("/dashboard");
  await connectToDatabase();
  const employee = user.employeeId
    ? await Employee.findById(user.employeeId).select("fullName employeeId department designation personalEmail primaryMobile dateOfJoining status employmentType").lean() as Record<string, unknown> | null
    : null;

  return <div style={{ display: "grid", gap: 16 }}>
    <div className="page-heading">
      <div>
        <span className="eyebrow">MY PROFILE</span>
        <h1>{String(employee?.fullName || user.name)}</h1>
        <p>Personal details are read-only. Password change is available below.</p>
      </div>
    </div>

    <section className="panel">
      <div className="panel-head"><div><h3>Profile Details</h3><p>Linked employee record.</p></div></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
        {[
          ["Name", String(employee?.fullName || user.name)],
          ["Employee ID", String(employee?.employeeId || user.employeeCode || "—")],
          ["Department", String(employee?.department || "—")],
          ["Designation", String(employee?.designation || "—")],
          ["Email", String(employee?.personalEmail || user.email || "—")],
          ["Mobile", String(employee?.primaryMobile || "—")],
          ["Status", String(employee?.status || "—")],
          ["Employment Type", String(employee?.employmentType || "—")],
          ["Date of Joining", employee?.dateOfJoining ? new Date(employee.dateOfJoining as string | Date).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "—"],
        ].map(([label, value]) => <div key={String(label)} className="metric-card"><span>{label}</span><strong style={{ fontSize: 16 }}>{String(value || "—")}</strong></div>)}
      </div>
    </section>

    <section className="panel">
      <div className="panel-head"><div><h3>Change Password</h3><p>Changing password will refresh your session and invalidate old sessions.</p></div></div>
      <ProfilePasswordForm />
    </section>
  </div>;
}
