import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Employee from "@/models/Employee";
import { ensureEmployeeConfig } from "@/lib/employee";
import {
  applyPortalPassword,
  buildEmployeeWriteDoc,
  ensureUniqueEmployeeId,
  findEmployeeDuplicate,
  issueMessages,
  normalizeEmployeePayload,
  publicEmployee,
} from "@/lib/employee-normalize";

export const runtime = "nodejs";

async function findEmployeeByParam(id: string) {
  if (mongoose.isValidObjectId(id)) {
    const byId = await Employee.findOne({ _id: id, isDeleted: false }).lean();
    if (byId) return byId;
  }
  const code = id.trim().toUpperCase();
  if (code) {
    return Employee.findOne({ employeeId: code, isDeleted: false }).lean();
  }
  return null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission("employees.read");
    const { id } = await params;
    await connectToDatabase();
    const employee = await findEmployeeByParam(id);
    if (!employee) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    return NextResponse.json({ employee: publicEmployee(employee as unknown as Record<string, unknown>, { maskSensitive: false }) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to view this employee." }, { status: 403 });
    return NextResponse.json({ error: "Unable to load employee." }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission("employees.write");
    const { id } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid employee payload." }, { status: 400 });

    await connectToDatabase();
    const existing = await findEmployeeByParam(id);
    if (!existing) return NextResponse.json({ error: "Employee not found." }, { status: 404 });

    const config = await ensureEmployeeConfig();
    const normalized = normalizeEmployeePayload(body as Record<string, unknown>, { allowPartial: true, existing: existing as unknown as Record<string, unknown> });
    // Preserve employeeId unless explicitly changed to a non-empty new one
    if (!normalized.data.employeeId) normalized.data.employeeId = String((existing as { employeeId?: string }).employeeId || "");

    const errors = issueMessages(normalized.issues, "error");
    if (errors.length) return NextResponse.json({ error: errors[0], issues: normalized.issues }, { status: 400 });

    // If employeeId changed (rare), ensure unique
    const existingId = String((existing as { employeeId?: string }).employeeId || "");
    if (normalized.data.employeeId && normalized.data.employeeId !== existingId) {
      normalized.data.employeeId = await ensureUniqueEmployeeId(normalized.data.employeeId, String(config.employeeIdPrefix || "EMP"));
    }

    const duplicate = await findEmployeeDuplicate(normalized.data, String((existing as { _id?: unknown })._id));
    if (duplicate) {
      return NextResponse.json({
        error: "Another employee already uses this Employee ID, mobile, Aadhaar, or portal email.",
        duplicate: { id: String((duplicate as { _id?: unknown })._id ?? ""), employeeId: (duplicate as { employeeId?: string }).employeeId ?? "", fullName: (duplicate as { fullName?: string }).fullName ?? "" },
      }, { status: 409 });
    }

    const withPassword = await applyPortalPassword(normalized.data, existing as unknown as Record<string, unknown>);
    const doc = buildEmployeeWriteDoc(withPassword, existing as unknown as Record<string, unknown>);

    // preserve immutable/system fields
    delete doc.createdBy;
    delete doc.isDeleted;
    delete doc.deletedAt;
    delete doc.deletedBy;
    doc.updatedBy = actor.id;

    const updated = await Employee.findByIdAndUpdate(
      (existing as { _id: unknown })._id,
      { $set: doc },
      { new: true, runValidators: true },
    ).lean();

    if (!updated) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    return NextResponse.json({ ok: true, employee: publicEmployee(updated as unknown as Record<string, unknown>, { maskSensitive: false }) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to update employees." }, { status: 403 });
    if (message === "EMPLOYEE_ID_EXISTS") return NextResponse.json({ error: "Employee ID already exists." }, { status: 409 });
    console.error("[employees/update]", message);
    return NextResponse.json({ error: "Unable to update employee." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission("employees.write");
    const { id } = await params;
    await connectToDatabase();
    const existing = await findEmployeeByParam(id);
    if (!existing) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    if ((existing as { isDeleted?: boolean }).isDeleted) return NextResponse.json({ ok: true, alreadyDeleted: true });

    await Employee.updateOne(
      { _id: (existing as { _id: unknown })._id },
      { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: actor.id, updatedBy: actor.id } },
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to delete employees." }, { status: 403 });
    return NextResponse.json({ error: "Unable to delete employee." }, { status: 500 });
  }
}
