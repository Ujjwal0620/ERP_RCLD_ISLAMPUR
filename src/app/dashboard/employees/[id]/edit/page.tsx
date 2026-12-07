import mongoose from "mongoose";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Employee from "@/models/Employee";
import { publicEmployee } from "@/lib/employee-normalize";
import EmployeeForm from "@/components/employees/EmployeeForm";
import { employeeToFormState } from "@/components/employees/employee-form-data";

export const dynamic = "force-dynamic";

async function findEmployee(identifier: string) {
  const decoded = decodeURIComponent(identifier);
  if (mongoose.isValidObjectId(decoded)) {
    const byId = await Employee.findOne({ _id: decoded, isDeleted: false }).lean();
    if (byId) return byId;
  }
  return Employee.findOne({ employeeId: decoded.trim().toUpperCase(), isDeleted: false }).lean();
}

export default async function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission("employees.write");
  } catch {
    return (
      <div className="notice-panel">
        <b>Access restricted</b>
        <p>You do not have permission to edit employees.</p>
      </div>
    );
  }

  const { id } = await params;
  await connectToDatabase();
  const employee = await findEmployee(id);
  if (!employee) notFound();

  const record = publicEmployee(employee as unknown as Record<string, unknown>, { maskSensitive: false });

  return (
    <section className="space-y-4">
      <Link
        href={`/dashboard/employees/${encodeURIComponent(record.id)}`}
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft size={15} /> Back to employee profile
      </Link>
      <EmployeeForm mode="edit" employeeId={String(record.id)} initial={employeeToFormState(record)} />
    </section>
  );
}
