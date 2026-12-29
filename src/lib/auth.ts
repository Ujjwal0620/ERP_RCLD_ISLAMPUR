import "server-only";

import { SignJWT, jwtVerify } from "jose";
import { cache } from "react";
import { cookies } from "next/headers";
import { getEnv } from "@/lib/env";
import { connectToDatabase } from "@/lib/db";
import User from "@/models/User";
import { getAccessPolicy, normalizeRole, resolveEffectivePermissions, type AppRole } from "@/lib/rbac";

export const SESSION_COOKIE = "rcld_session";
const SESSION_TTL_SECONDS = 60 * 60 * 8;

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  permissions: string[];
  employeeId: string;
  employeeCode: string;
  mustChangePassword: boolean;
};

function secretKey() {
  return new TextEncoder().encode(getEnv().AUTH_SECRET);
}

export async function createSession(user: { id: string; role: string; sessionVersion?: number; tokenVersion?: number; employeeId?: string; name?: string }) {
  const token = await new SignJWT({
    role: normalizeRole(user.role),
    sv: typeof user.tokenVersion === "number" ? user.tokenVersion : (user.sessionVersion ?? 0),
    eid: user.employeeId || "",
    name: user.name || "",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .setIssuer("rcld-islampur-erp")
    .setAudience("rcld-staff")
    .sign(secretKey());
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/", maxAge: SESSION_TTL_SECONDS
  });
}

export async function clearSession() {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
}

export async function verifySessionToken(token: string) {
  const { payload } = await jwtVerify(token, secretKey(), {
    issuer: "rcld-islampur-erp", audience: "rcld-staff", algorithms: ["HS256"]
  });
  if (!payload.sub || typeof payload.sv !== "number" || typeof payload.role !== "string") return null;
  return {
    userId: payload.sub,
    sessionVersion: payload.sv,
    role: normalizeRole(payload.role),
    employeeId: typeof payload.eid === "string" ? payload.eid : "",
  };
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const session = await verifySessionToken(token);
    if (!session) return null;
    await connectToDatabase();
    const user = await User.findById(session.userId)
      .select("name email role status permissions sessionVersion tokenVersion permissionOverrides employeeId employeeCode isActive mustChangePassword")
      .lean();
    if (!user) return null;
    const role = normalizeRole(user.role);
    const active = (user as { isActive?: boolean }).isActive !== false && user.status === "ACTIVE";
    const tokenVersion = typeof (user as { tokenVersion?: number }).tokenVersion === "number"
      ? (user as { tokenVersion?: number }).tokenVersion as number
      : (typeof user.sessionVersion === "number" ? user.sessionVersion : 0);
    if (!active || tokenVersion !== session.sessionVersion || role !== session.role) return null;
    const policy = await getAccessPolicy().catch(() => null);
    const permissions = resolveEffectivePermissions({
      role,
      legacyPermissions: user.permissions,
      overrides: (user as { permissionOverrides?: unknown }).permissionOverrides,
      policy,
    });

    let employeeId = (user as { employeeId?: unknown }).employeeId ? String((user as { employeeId?: unknown }).employeeId) : "";
    let employeeCode = String((user as { employeeCode?: string }).employeeCode || "").trim().toUpperCase();

    // Fallback for legacy/partially-linked employee users: resolve Employee by
    // email/code so self-attendance and assigned-batch access never fail with
    // "Employee profile not linked" when the link exists in Employee records.
    if (role === "EMPLOYEE" && (!employeeId || !employeeCode)) {
      try {
        const Employee = (await import("@/models/Employee")).default;
        const email = String((user as { email?: string }).email || "").trim().toLowerCase();
        const ors: Record<string, unknown>[] = [];
        if (employeeId) {
          const mongoose = (await import("mongoose")).default;
          if (mongoose.isValidObjectId(employeeId)) ors.push({ _id: employeeId });
        }
        if (employeeCode) ors.push({ employeeId: employeeCode });
        if (email) ors.push({ personalEmail: email }, { "portalAccess.loginEmail": email });
        if (ors.length) {
          const emp = await Employee.findOne({ $or: ors, isDeleted: { $ne: true } }).select("_id employeeId fullName").lean() as { _id?: unknown; employeeId?: string } | null;
          if (emp?._id) {
            employeeId = employeeId || String(emp._id);
            employeeCode = employeeCode || String(emp.employeeId || "").trim().toUpperCase();
          }
        }
      } catch {
        // Read-only fallback; ignore and continue with available session fields.
      }
    }

    return {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role,
      permissions,
      employeeId,
      employeeCode,
      mustChangePassword: Boolean((user as { mustChangePassword?: boolean }).mustChangePassword),
    };
  } catch {
    return null;
  }
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  return user;
}

const LEGACY_PERMISSION_MAP: Record<string, string[]> = {
  "dashboard.read": ["dashboard.view"],
  "students.read": ["students.view"],
  "students.create": ["students.create"],
  "students.update": ["students.edit"],
  "students.delete": ["students.delete"],
  "students.export": ["students.export"],
  "courses.read": ["academics.view","batches.view_all","batches.view_assigned"],
  "courses.manage": ["academics.manage","batches.create","batches.edit","batches.delete","batches.view_all","batches.attendance","batches.progress"],
  "employees.read": ["employees.view"],
  "employees.write": ["employees.manage"],
  "attendance.read": ["attendance.manage_all","attendance.view_own"],
  "attendance.write": ["attendance.manage_all","attendance.mark_own"],
  "fees.read": ["fees.view"],
  "fees.write": ["fees.collect","fees.edit"],
  "reports.read": ["reports.daily","reports.synoptic"],
  "settings.manage": ["access_control.manage"],
};

export async function requirePermission(permission: string) {
  const user = await requireUser();
  if (user.role === "SUPER_ADMIN") return user;
  const perms = user.permissions || [];
  if (perms.includes("*")) return user;
  if (perms.includes(permission)) return user;
  const mapped = LEGACY_PERMISSION_MAP[permission] || [];
  if (mapped.some((p) => perms.includes(p))) return user;
  // Backward compat: OFFICE_ADMIN should retain full operational access.
  if (user.role === "OFFICE_ADMIN" && permission !== "settings.manage" && permission !== "access_control.manage") return user;
  throw new Error("FORBIDDEN");
}
