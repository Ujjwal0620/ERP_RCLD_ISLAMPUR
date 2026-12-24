import { NextResponse } from "next/server";
import { z } from "zod";
import { hash } from "bcryptjs";
import { connectToDatabase } from "@/lib/db";
import { requireSuperAdmin, normalizeRole } from "@/lib/rbac";
import User from "@/models/User";
import Employee from "@/models/Employee";
import AuditLog from "@/models/AuditLog";

export const runtime = "nodejs";

const createSchema = z.object({
  employeeId: z.string().trim().min(1),
  role: z.enum(["OFFICE_ADMIN", "EMPLOYEE"]),
  email: z.string().trim().email().optional().or(z.literal("")),
  // For EMPLOYEE accounts, password defaults to the employee's registered mobile number when omitted.
  password: z.string().max(200).optional().or(z.literal("")),
  mustChangePassword: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

export async function GET() {
  try {
    await requireSuperAdmin();
    await connectToDatabase();

    const [employees, users] = await Promise.all([
      Employee.find({ isDeleted: false }).select("_id employeeId fullName personalEmail primaryMobile alternateMobile department designation status").sort({ fullName: 1 }).lean(),
      User.find({}).select("name email role status isActive employeeId employeeCode lastLoginAt permissionOverrides mustChangePassword tokenVersion sessionVersion createdAt").lean(),
    ]);

    const usersByEmployeeId = new Map<string, Record<string, unknown>>();
    for (const u of users as Array<Record<string, unknown>>) {
      const eid = u.employeeId ? String(u.employeeId) : "";
      if (eid) usersByEmployeeId.set(eid, u);
    }

    const items = (employees as Array<Record<string, unknown>>).map((e) => {
      const u = usersByEmployeeId.get(String(e._id));
      return {
        employeeMongoId: String(e._id),
        employeeId: e.employeeId || "",
        fullName: e.fullName || "",
        department: e.department || "",
        designation: e.designation || "",
        employeeStatus: e.status || "",
        email: e.personalEmail || "",
        mobile: e.primaryMobile || e.alternateMobile || "",
        account: u ? {
          userId: String(u._id),
          email: u.email || "",
          role: normalizeRole(u.role),
          status: u.status || "ACTIVE",
          isActive: u.isActive !== false && u.status === "ACTIVE",
          lastLoginAt: u.lastLoginAt || null,
          mustChangePassword: Boolean(u.mustChangePassword),
          permissionOverrides: u.permissionOverrides || { allow: [], deny: [] },
        } : null,
      };
    });

    const adminAccounts = (users as Array<Record<string, unknown>>)
      .filter((u) => !u.employeeId)
      .map((u) => ({
        userId: String(u._id),
        name: u.name,
        email: u.email,
        role: normalizeRole(u.role),
        status: u.status,
        isActive: u.isActive !== false && u.status === "ACTIVE",
        lastLoginAt: u.lastLoginAt || null,
        mustChangePassword: Boolean(u.mustChangePassword),
        permissionOverrides: u.permissionOverrides || { allow: [], deny: [] },
      }));

    return NextResponse.json({ items, adminAccounts });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
    return NextResponse.json({ error: "Unable to load access control users." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireSuperAdmin();
    const body = createSchema.safeParse(await request.json().catch(() => ({})));
    if (!body.success) return NextResponse.json({ error: "Invalid account payload." }, { status: 400 });
    await connectToDatabase();

    const employee = await Employee.findOne({ _id: body.data.employeeId, isDeleted: false }).lean();
    if (!employee) return NextResponse.json({ error: "Employee not found." }, { status: 404 });

    const existing = await User.findOne({ employeeId: employee._id }).lean();
    if (existing) return NextResponse.json({ error: "This employee already has a login account. Use reset/manage instead." }, { status: 409 });

    const emp = employee as Record<string, unknown>;
    const realEmail = (body.data.email || String(emp.personalEmail || "") || "").trim().toLowerCase();
    const employeeCode = String(emp.employeeId || "").trim().toUpperCase();
    if (!employeeCode && !realEmail) return NextResponse.json({ error: "Employee must have an Employee ID or email to create login." }, { status: 400 });

    // Keep User.email required/unique (existing schema). Use real email when available; otherwise deterministic internal login email.
    const email = realEmail || `${employeeCode.toLowerCase()}@employee.rcld.local`;

    const emailOwner = await User.findOne({ email }).select("_id").lean();
    if (emailOwner) return NextResponse.json({ error: "This email is already used by another login account." }, { status: 409 });

    // Employee portal rule: default password is the registered mobile number (digits only).
    const mobilePassword = String(emp.primaryMobile || emp.alternateMobile || "").replace(/[^\d]/g, "").slice(-10);
    const requestedPassword = String(body.data.password || "").trim();
    const passwordPlain = requestedPassword || (body.data.role === "EMPLOYEE" ? mobilePassword : "");
    if (!passwordPlain || passwordPlain.length < 8) {
      return NextResponse.json({
        error: body.data.role === "EMPLOYEE"
          ? "Employee password must be the registered mobile number (or set a manual password of at least 8 characters). Add a mobile number to the employee record first."
          : "Password must be at least 8 characters.",
      }, { status: 400 });
    }

    const passwordHash = await hash(passwordPlain, 12);
    const user = await User.create({
      name: String(emp.fullName || "Employee").trim() || "Employee",
      email,
      employeeCode: employeeCode || undefined,
      passwordHash,
      role: body.data.role,
      status: body.data.isActive ? "ACTIVE" : "DISABLED",
      isActive: body.data.isActive !== false,
      mustChangePassword: body.data.mustChangePassword === true,
      permissions: [],
      permissionOverrides: { allow: [], deny: [] },
      employeeId: emp._id,
      tokenVersion: 0,
      sessionVersion: 0,
      createdBy: actor.id,
    });

    await AuditLog.create({
      actorId: actor.id, actorName: actor.name, actorRole: actor.role,
      action: "access_control.account_created",
      entityType: "User", entityId: String(user._id),
      summary: `Created ${body.data.role} login for ${String((employee as Record<string, unknown>).fullName || (employee as Record<string, unknown>).employeeId || "")}`,
      newValues: { employeeId: String((employee as Record<string, unknown>)._id), role: body.data.role, email, isActive: body.data.isActive !== false },
    });

    return NextResponse.json({ ok: true, userId: String(user._id) }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
    return NextResponse.json({ error: "Unable to create employee login." }, { status: 500 });
  }
}
