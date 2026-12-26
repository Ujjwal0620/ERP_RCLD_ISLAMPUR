import { requireUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { todayIstDate } from "@/lib/ist-date";
import EmployeeDayBatches from "@/components/employee/EmployeeDayBatches";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export default async function MyBatchesPage() {
  const user = await requireUser();
  if (user.role !== "EMPLOYEE") redirect("/dashboard");
  if (!user.employeeId) return <div className="notice-panel"><b>Employee account not linked</b><p>Contact Super Admin.</p></div>;

  return <div style={{ display: "grid", gap: 16 }}>
    <div className="page-heading">
      <div>
        <span className="eyebrow">DAY-WISE MY BATCHES</span>
        <h1>Assigned Batches</h1>
        <p>Only batches scheduled for you on the selected IST day, with per-slot faculty precedence.</p>
      </div>
    </div>
    <EmployeeDayBatches initialDate={todayIstDate()} />
  </div>;
}
