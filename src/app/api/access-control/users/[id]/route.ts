import { NextResponse } from "next/server";
import { z } from "zod";
import { hash } from "bcryptjs";
import { connectToDatabase } from "@/lib/db";
import { requireSuperAdmin, normalizeRole } from "@/lib/rbac";
import User from "@/models/User";
import AuditLog from "@/models/AuditLog";

export const runtime = "nodejs";

const patchSchema = z.object({
  role: z.enum(["SUPER_ADMIN", "OFFICE_ADMIN", "EMPLOYEE"]).optional(),
  isActive: z.boolean().optional(),
  resetPassword: z.string().min(8).max(200).optional(),
  mustChangePassword: z.boolean().optional(),
  permissionOverrides: z.object({
    allow: z.array(z.string()).optional().default([]),
    deny: z.array(z.string()).optional().default([]),
  }).optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireSuperAdmin();
    const { id } = await params;
    const body = patchSchema.safeParse(await request.json().catch(() => ({})));
    if (!body.success) return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
    await connectToDatabase();

    const target = await User.findById(id);
    if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });

    const targetRole = normalizeRole((target as unknown as { role?: unknown }).role);
    // Protect Super Admin accounts from demotion/suspension by non-super-admin flows (this endpoint is super-admin only already).
    // Also prevent demoting/deactivating the last active SUPER_ADMIN.
    if (targetRole === "SUPER_ADMIN") {
      if (body.data.role && body.data.role !== "SUPER_ADMIN") {
        const otherSuperAdmins = await User.countDocuments({ _id: { $ne: target._id }, role: "SUPER_ADMIN", status: "ACTIVE", $or: [{ isActive: true }, { isActive: { $exists: false } }] });
        if (otherSuperAdmins < 1) return NextResponse.json({ error: "Cannot demote the last active Super Admin." }, { status: 409 });
      }
      if (body.data.isActive === false) {
        const otherSuperAdmins = await User.countDocuments({ _id: { $ne: target._id }, role: "SUPER_ADMIN", status: "ACTIVE", $or: [{ isActive: true }, { isActive: { $exists: false } }] });
        if (otherSuperAdmins < 1) return NextResponse.json({ error: "Cannot suspend the last active Super Admin." }, { status: 409 });
      }
    }

    const t = target as unknown as { status?: string; isActive?: boolean; permissionOverrides?: unknown };
    const before = { role: targetRole, status: t.status, isActive: t.isActive, permissionOverrides: t.permissionOverrides };
    const updates: Record<string, unknown> = {};
    let bumpToken = false;

    if (body.data.role) {
      // Never allow assigning SUPER_ADMIN via this screen except keeping existing super admin; but role enum allows it.
      // Also prevent making someone SUPER_ADMIN casually? Super admin only endpoint so it's allowed, but keep safe.
      updates.role = body.data.role;
      if (body.data.role !== targetRole) bumpToken = true;
    }
    if (typeof body.data.isActive === "boolean") {
      updates.isActive = body.data.isActive;
      updates.status = body.data.isActive ? "ACTIVE" : "DISABLED";
      if (body.data.isActive === false) bumpToken = true;
    }
    if (typeof body.data.mustChangePassword === "boolean") {
      updates.mustChangePassword = body.data.mustChangePassword;
    }
    if (body.data.permissionOverrides) {
      const clean = (arr: string[]) => [...new Set(arr.map((x) => String(x || "").trim()).filter(Boolean))].slice(0, 500);
      updates.permissionOverrides = {
        allow: clean(body.data.permissionOverrides.allow || []),
        deny: clean(body.data.permissionOverrides.deny || []),
      };
      // permission override change should take effect quickly; bump token to force refresh on next login/request cycle where needed
      bumpToken = true;
    }
    if (body.data.resetPassword) {
      updates.passwordHash = await hash(body.data.resetPassword, 12);
      bumpToken = true;
      updates.mustChangePassword = body.data.mustChangePassword ?? true;
    }

    if (bumpToken) {
      const tt = target as unknown as { tokenVersion?: number; sessionVersion?: number };
      const currentTv = typeof tt.tokenVersion === "number" ? tt.tokenVersion : (tt.sessionVersion || 0);
      updates.tokenVersion = currentTv + 1;
      updates.sessionVersion = currentTv + 1;
    }

    await User.updateOne({ _id: target._id }, { $set: updates });

    await AuditLog.create({
      actorId: actor.id, actorName: actor.name, actorRole: actor.role,
      action: "access_control.account_updated",
      entityType: "User", entityId: String(target._id),
      summary: `Updated access for ${String((target as unknown as { name?: string; email?: string }).name || (target as unknown as { email?: string }).email || "user")}`,
      previousValues: before,
      newValues: { ...updates, passwordHash: body.data.resetPassword ? "[RESET]" : undefined },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 });
    return NextResponse.json({ error: "Unable to update account." }, { status: 500 });
  }
}
