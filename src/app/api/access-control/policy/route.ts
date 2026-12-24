import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/rbac";
import AccessControlPolicy from "@/models/AccessControlPolicy";
import AuditLog from "@/models/AuditLog";
import { EMPLOYEE_DEFAULTS, OFFICE_ADMIN_DEFAULTS, PERMISSION_KEYS } from "@/lib/rbac";

export const runtime = "nodejs";

const schema = z.object({
  officeAdminPermissions: z.array(z.string()).optional().default([]),
  employeeDefaultPermissions: z.array(z.string()).optional().default([]),
  departmentPresets: z.record(z.string(), z.array(z.string())).optional().default({}),
});

function cleanPerms(list: string[]) {
  const allowed = new Set<string>(PERMISSION_KEYS as unknown as string[]);
  return [...new Set(list.map((x) => String(x || "").trim()).filter((x) => allowed.has(x)))];
}

export async function GET() {
  try {
    await requireSuperAdmin();
    await connectToDatabase();
    let policy = await AccessControlPolicy.findOne({ key: "default" }).lean();
    if (!policy) {
      const created = await AccessControlPolicy.create({ key: "default", officeAdminPermissions: OFFICE_ADMIN_DEFAULTS, employeeDefaultPermissions: EMPLOYEE_DEFAULTS, departmentPresets: {} });
      policy = created.toObject();
    }
    const p = policy as Record<string, unknown>;
    return NextResponse.json({
      policy: {
        officeAdminPermissions: Array.isArray(p.officeAdminPermissions) && (p.officeAdminPermissions as unknown[]).length ? p.officeAdminPermissions : OFFICE_ADMIN_DEFAULTS,
        employeeDefaultPermissions: Array.isArray(p.employeeDefaultPermissions) && (p.employeeDefaultPermissions as unknown[]).length ? p.employeeDefaultPermissions : EMPLOYEE_DEFAULTS,
        departmentPresets: (p.departmentPresets as Record<string, unknown>) || {},
      },
      permissionKeys: PERMISSION_KEYS,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
    return NextResponse.json({ error: "Unable to load access policy." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const actor = await requireSuperAdmin();
    const body = schema.safeParse(await request.json().catch(() => ({})));
    if (!body.success) return NextResponse.json({ error: "Invalid policy payload." }, { status: 400 });
    await connectToDatabase();
    const officeAdminPermissions = cleanPerms(body.data.officeAdminPermissions).filter((p) => p !== "access_control.manage");
    const employeeDefaultPermissions = cleanPerms(body.data.employeeDefaultPermissions).filter((p) => p !== "access_control.manage");
    const departmentPresets: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(body.data.departmentPresets || {})) {
      departmentPresets[k] = cleanPerms(Array.isArray(v) ? v : []).filter((p) => p !== "access_control.manage");
    }

    const before = await AccessControlPolicy.findOne({ key: "default" }).lean();
    const policy = await AccessControlPolicy.findOneAndUpdate(
      { key: "default" },
      { $set: { officeAdminPermissions, employeeDefaultPermissions, departmentPresets, updatedBy: actor.id, updatedByName: actor.name } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    await AuditLog.create({
      actorId: actor.id, actorName: actor.name, actorRole: actor.role,
      action: "access_control.policy_updated",
      entityType: "AccessControlPolicy", entityId: "default",
      summary: "Updated role permission defaults/presets",
      previousValues: before ? { officeAdminPermissions: (before as Record<string, unknown>).officeAdminPermissions, employeeDefaultPermissions: (before as Record<string, unknown>).employeeDefaultPermissions, departmentPresets: (before as Record<string, unknown>).departmentPresets } : null,
      newValues: { officeAdminPermissions, employeeDefaultPermissions, departmentPresets },
    });

    return NextResponse.json({ ok: true, policy });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
    return NextResponse.json({ error: "Unable to save access policy." }, { status: 500 });
  }
}
