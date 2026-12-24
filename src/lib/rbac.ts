import "server-only";

import type { SessionUser } from "@/lib/auth";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import AccessControlPolicy from "@/models/AccessControlPolicy";
import User from "@/models/User";

export const ROLES = ["SUPER_ADMIN", "OFFICE_ADMIN", "EMPLOYEE"] as const;
export type AppRole = (typeof ROLES)[number];

export const PERMISSION_KEYS = [
  "dashboard.view",
  "students.view",
  "students.create",
  "students.edit",
  "students.delete",
  "students.export",
  "students.import",
  "batches.view_all",
  "batches.view_assigned",
  "batches.create",
  "batches.edit",
  "batches.delete",
  "batches.attendance",
  "batches.progress",
  "fees.view",
  "fees.collect",
  "fees.edit",
  "fees.delete",
  "fees.export",
  "academics.view",
  "academics.manage",
  "dropouts.view",
  "dropouts.manage",
  "marketing.view",
  "marketing.manage",
  "referrals.view",
  "referrals.manage",
  "reports.synoptic",
  "reports.daily",
  "employees.view",
  "employees.manage",
  "payroll.view",
  "payroll.manage",
  "attendance.view_own",
  "attendance.mark_own",
  "attendance.manage_all",
  "tasks.view_own",
  "tasks.update_own",
  "tasks.assign_all",
  "tasks.manage_all",
  "icards.view",
  "icards.manage",
  "photos.manage",
  "voice.use",
  "access_control.manage",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const PERMISSION_GROUPS: { label: string; items: { key: PermissionKey; label: string }[] }[] = [
  { label: "Dashboard & Reports", items: [
    { key: "dashboard.view", label: "View dashboard" },
    { key: "reports.daily", label: "Daily reports" },
    { key: "reports.synoptic", label: "Synoptic report" },
  ]},
  { label: "Students & Admissions", items: [
    { key: "students.view", label: "View students" },
    { key: "students.create", label: "Create/register students" },
    { key: "students.edit", label: "Edit students" },
    { key: "students.delete", label: "Delete students" },
    { key: "students.export", label: "Export students" },
    { key: "students.import", label: "Bulk import students" },
  ]},
  { label: "Batches & Academics", items: [
    { key: "batches.view_all", label: "View all batches" },
    { key: "batches.view_assigned", label: "View assigned/own batches" },
    { key: "batches.create", label: "Create batches" },
    { key: "batches.edit", label: "Edit batches" },
    { key: "batches.delete", label: "Delete batches" },
    { key: "batches.attendance", label: "Mark batch attendance/progress" },
    { key: "batches.progress", label: "Update course content progress" },
    { key: "academics.view", label: "View courses/subjects" },
    { key: "academics.manage", label: "Manage courses/subjects/content" },
  ]},
  { label: "Fees & Finance", items: [
    { key: "fees.view", label: "View fees" },
    { key: "fees.collect", label: "Collect fees" },
    { key: "fees.edit", label: "Edit fees" },
    { key: "fees.delete", label: "Delete fees" },
    { key: "fees.export", label: "Export fees/payment list" },
  ]},
  { label: "Marketing & Dropouts", items: [
    { key: "marketing.view", label: "View marketing CRM" },
    { key: "marketing.manage", label: "Manage marketing CRM" },
    { key: "referrals.view", label: "View referrals" },
    { key: "referrals.manage", label: "Manage referrals" },
    { key: "dropouts.view", label: "View dropouts" },
    { key: "dropouts.manage", label: "Manage dropouts" },
  ]},
  { label: "Employees & Payroll", items: [
    { key: "employees.view", label: "View employees" },
    { key: "employees.manage", label: "Manage employees/payroll" },
    { key: "payroll.view", label: "View payroll" },
    { key: "payroll.manage", label: "Manage payroll" },
  ]},
  { label: "Attendance & Tasks", items: [
    { key: "attendance.view_own", label: "View own attendance" },
    { key: "attendance.mark_own", label: "Self check-in/out" },
    { key: "attendance.manage_all", label: "Manage all employee attendance" },
    { key: "tasks.view_own", label: "View own tasks" },
    { key: "tasks.update_own", label: "Update own tasks" },
    { key: "tasks.assign_all", label: "Assign tasks to employees" },
    { key: "tasks.manage_all", label: "Manage/verify all tasks" },
  ]},
  { label: "Other Modules", items: [
    { key: "icards.view", label: "View ID cards" },
    { key: "icards.manage", label: "Manage ID cards" },
    { key: "photos.manage", label: "Photo manager" },
    { key: "voice.use", label: "Use Hey ERP voice assistant" },
    { key: "access_control.manage", label: "Access Control (Super Admin only)" },
  ]},
];

export const OFFICE_ADMIN_DEFAULTS: PermissionKey[] = PERMISSION_KEYS.filter((k) => k !== "access_control.manage");
export const EMPLOYEE_DEFAULTS: PermissionKey[] = [
  "dashboard.view",
  "batches.view_assigned",
  "batches.attendance",
  "batches.progress",
  "attendance.view_own",
  "attendance.mark_own",
  "tasks.view_own",
  "tasks.update_own",
];

export const EMPLOYEE_PRESETS: Record<string, PermissionKey[]> = {
  FACULTY: [
    "dashboard.view", "batches.view_assigned", "batches.attendance", "batches.progress",
    "attendance.view_own", "attendance.mark_own", "tasks.view_own", "tasks.update_own",
    "students.view", "academics.view",
  ],
  MARKETING: [
    "dashboard.view", "attendance.view_own", "attendance.mark_own", "tasks.view_own", "tasks.update_own",
    "marketing.view", "marketing.manage", "referrals.view", "referrals.manage", "students.view",
  ],
  BACK_OFFICE: [
    "dashboard.view", "attendance.view_own", "attendance.mark_own", "tasks.view_own", "tasks.update_own",
    "students.view", "students.create", "students.edit", "fees.view", "fees.collect", "reports.daily",
  ],
  COUNSELOR: [
    "dashboard.view", "attendance.view_own", "attendance.mark_own", "tasks.view_own", "tasks.update_own",
    "students.view", "students.create", "students.edit", "marketing.view", "referrals.view", "fees.view",
  ],
};

export function normalizeRole(role: unknown): AppRole {
  const r = String(role || "").trim().toUpperCase();
  if (r === "SUPER_ADMIN" || r === "SUPERADMIN") return "SUPER_ADMIN";
  if (r === "OFFICE_ADMIN" || r === "ADMIN" || r === "OFFICE-ADMIN") return "OFFICE_ADMIN";
  return "EMPLOYEE";
}

export function isSuperAdminRole(role: unknown) {
  return normalizeRole(role) === "SUPER_ADMIN";
}
export function isAdminLikeRole(role: unknown) {
  const r = normalizeRole(role);
  return r === "SUPER_ADMIN" || r === "OFFICE_ADMIN";
}

export function legacyPermissionsForRole(role: unknown): string[] {
  const r = normalizeRole(role);
  if (r === "SUPER_ADMIN") return [...PERMISSION_KEYS];
  if (r === "OFFICE_ADMIN") return [...OFFICE_ADMIN_DEFAULTS];
  return ["dashboard.read"]; // legacy minimal; real defaults come from policy/overrides
}

export type PermissionOverrides = { allow: string[]; deny: string[] };

export function normalizeOverrides(raw: unknown): PermissionOverrides {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const clean = (v: unknown) => Array.isArray(v) ? [...new Set(v.map((x) => String(x || "").trim()).filter(Boolean))] : [];
  return { allow: clean(o.allow), deny: clean(o.deny) };
}

export async function getAccessPolicy() {
  await connectToDatabase();
  let policy = await AccessControlPolicy.findOne({ key: "default" }).lean();
  if (!policy) {
    try {
      const created = await AccessControlPolicy.create({ key: "default" });
      policy = created.toObject();
    } catch {
      policy = await AccessControlPolicy.findOne({ key: "default" }).lean();
    }
  }
  return policy as { officeAdminPermissions?: string[]; employeeDefaultPermissions?: string[]; departmentPresets?: Record<string, string[]> } | null;
}

export function resolveEffectivePermissions(args: {
  role: unknown;
  legacyPermissions?: unknown;
  overrides?: unknown;
  policy?: { officeAdminPermissions?: string[]; employeeDefaultPermissions?: string[] } | null;
}): string[] {
  const role = normalizeRole(args.role);
  if (role === "SUPER_ADMIN") return ["*", ...PERMISSION_KEYS];

  const overrides = normalizeOverrides(args.overrides);
  let base: string[];
  if (role === "OFFICE_ADMIN") {
    const policyPerms = Array.isArray(args.policy?.officeAdminPermissions) && args.policy!.officeAdminPermissions!.length
      ? args.policy!.officeAdminPermissions!.map(String)
      : OFFICE_ADMIN_DEFAULTS;
    // Office admin always gets full operational access except access_control.manage.
    base = [...new Set([...policyPerms, ...OFFICE_ADMIN_DEFAULTS])].filter((k) => k !== "access_control.manage");
  } else {
    const policyPerms = Array.isArray(args.policy?.employeeDefaultPermissions) && args.policy!.employeeDefaultPermissions!.length
      ? args.policy!.employeeDefaultPermissions!.map(String)
      : EMPLOYEE_DEFAULTS;
    // Backward compat: if employee has legacy fine-grained permissions and no overrides, honor them as additive.
    const legacy = Array.isArray(args.legacyPermissions) ? args.legacyPermissions.map(String) : [];
    base = [...new Set([...policyPerms, ...legacy])];
  }

  const allow = new Set(overrides.allow);
  const deny = new Set(overrides.deny);
  for (const p of base) allow.add(p);
  // Never allow non-super-admin to gain access_control.manage unless SUPER_ADMIN explicitly allowed AND it's not denied.
  // (Super Admin manages this; allow list may contain it but we still guard server-side with requireSuperAdmin.)
  for (const d of deny) allow.delete(d);
  allow.delete("access_control.manage"); // only SUPER_ADMIN bypass returns earlier

  return [...allow];
}

export function hasPermission(user: Pick<SessionUser, "role" | "permissions"> | null | undefined, permission: string): boolean {
  if (!user) return false;
  if (normalizeRole(user.role) === "SUPER_ADMIN") return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.includes("*") || perms.includes(permission);
}

export function hasAnyPermission(user: Pick<SessionUser, "role" | "permissions"> | null | undefined, permissions: string[]): boolean {
  return permissions.some((p) => hasPermission(user, p));
}

export async function requirePermissionAny(permissions: string[]) {
  const user = await requireUser();
  if (!hasAnyPermission(user, permissions)) throw new Error("FORBIDDEN");
  return user;
}

export async function requireSuperAdmin() {
  const user = await requireUser();
  if (!isSuperAdminRole(user.role)) throw new Error("FORBIDDEN");
  return user;
}

export async function requireAdminLike() {
  const user = await requireUser();
  if (!isAdminLikeRole(user.role)) throw new Error("FORBIDDEN");
  return user;
}

export async function getSessionContext() {
  const user = await getCurrentUser();
  if (!user) return null;
  return user;
}

export async function assertEmployeeScope(user: Pick<SessionUser, "role" | "employeeId" | "id">, targetEmployeeId: string | null | undefined) {
  if (isAdminLikeRole(user.role)) return;
  const target = String(targetEmployeeId || "").trim();
  const self = String(user.employeeId || "").trim();
  if (!self || !target || self !== target) throw new Error("FORBIDDEN");
}

export async function findUserByIdentifier(identifier: string) {
  await connectToDatabase();
  const raw = identifier.trim();
  const lower = raw.toLowerCase();
  const upper = raw.toUpperCase();
  const mobile = raw.replace(/[^\d]/g, "").slice(-10);
  const ors: Record<string, unknown>[] = [{ email: lower }, { employeeCode: upper }];
  if (mobile.length >= 10) {
    // mobile login is resolved via linked Employee record
    const Employee = (await import("@/models/Employee")).default;
    const emp = await Employee.findOne({ $or: [{ primaryMobile: mobile }, { alternateMobile: mobile }] }).select("_id").lean();
    if (emp?._id) ors.push({ employeeId: emp._id });
  }
  return User.findOne({ $or: ors }).select("+passwordHash name email role status sessionVersion permissions permissionOverrides employeeId employeeCode tokenVersion isActive mustChangePassword lastLoginAt").lean();
}
