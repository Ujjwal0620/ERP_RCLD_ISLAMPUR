import { requirePermission } from "@/lib/auth";
import EmployeeImportWizard from "@/components/employees/EmployeeImportWizard";

export const dynamic = "force-dynamic";

export default async function EmployeeImportPage() {
  try {
    await requirePermission("employees.write");
  } catch {
    return (
      <div className="notice-panel">
        <b>Access restricted</b>
        <p>You do not have permission to import employee records.</p>
      </div>
    );
  }

  return <EmployeeImportWizard />;
}
