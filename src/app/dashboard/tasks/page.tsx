import { requirePermission } from "@/lib/auth";
import EmployeeTaskCommandCenter from "@/components/tasks/EmployeeTaskCommandCenter";

export const dynamic = "force-dynamic";

export default async function TasksPage() {
  try {
    await requirePermission("tasks.assign_all");
  } catch {
    return (
      <div className="notice-panel">
        <b>Access restricted</b>
        <p>You do not have permission to assign and manage employee tasks.</p>
      </div>
    );
  }
  return <EmployeeTaskCommandCenter />;
}
