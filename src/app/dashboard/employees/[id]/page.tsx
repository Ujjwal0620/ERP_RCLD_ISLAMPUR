import mongoose from "mongoose";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Employee from "@/models/Employee";
import { publicEmployee } from "@/lib/employee-normalize";
import EmployeeProfile from "@/components/employees/EmployeeProfile";

export const dynamic = "force-dynamic";

async function findEmployee(identifier: string) {
  const decoded = decodeURIComponent(identifier);
  if (mongoose.isValidObjectId(decoded)) {
    const byId = await Employee.findOne({ _id: decoded, isDeleted: false }).lean();
    if (byId) return byId;
  }
  return Employee.findOne({ employeeId: decoded.trim().toUpperCase(), isDeleted: false }).lean();
}

export default async function EmployeeProfilePage({ params }: { params: Promise<{ id: string }> }) {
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

  const { id } = await params;
  await connectToDatabase();
  const employee = await findEmployee(id);
  if (!employee) notFound();

  return <EmployeeProfile employee={publicEmployee(employee as unknown as Record<string, unknown>, { maskSensitive: false })} />;
}
