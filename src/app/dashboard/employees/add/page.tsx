import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import EmployeeForm from "@/components/employees/EmployeeForm";

export const dynamic = "force-dynamic";

export default async function AddEmployeePage() {
  try {
    await requirePermission("employees.write");
  } catch {
    return (
      <div className="notice-panel">
        <b>Access restricted</b>
        <p>You do not have permission to add employees.</p>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <Link href="/dashboard/employees" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900">
        <ArrowLeft size={15} /> Back to employees
      </Link>
      <EmployeeForm mode="create" />
    </section>
  );
}
