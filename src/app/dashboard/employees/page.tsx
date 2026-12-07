import { requirePermission } from "@/lib/auth";
import EmployeeDirectory from "@/components/employees/EmployeeDirectory";

export const dynamic = "force-dynamic";

export default async function EmployeesPage() {
  try {
    await requirePermission("employees.read");
  } catch {
    return (
      <div className="notice-panel">
        <b>Access restricted</b>
        <p>You do not have permission to view employee records.</p>
      </div>
    );
  }

  return <EmployeeDirectory />;
}
