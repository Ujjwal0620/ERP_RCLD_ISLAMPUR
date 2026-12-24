import { NextResponse } from "next/server";
import { z } from "zod";
import { compare, hash } from "bcryptjs";
import { createHash } from "node:crypto";
import { connectToDatabase } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import User from "@/models/User";
import LoginAttempt, { type LoginAttemptDocument } from "@/models/LoginAttempt";
import { getAccessPolicy, normalizeRole, resolveEffectivePermissions } from "@/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

const schema = z.object({
  identifier: z.string().trim().min(1).max(160),
  password: z.string().min(1).max(200),
  portal: z.enum(["admin", "employee", "auto"]).optional().default("auto"),
});
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;

type EmployeeLookup = {
  _id: unknown;
  employeeId?: unknown;
  fullName?: unknown;
  personalEmail?: unknown;
  primaryMobile?: unknown;
  alternateMobile?: unknown;
  isDeleted?: unknown;
};

function redirectForRole(role: string) {
  return role === "EMPLOYEE" ? "/employee" : "/dashboard";
}

function digits(value: unknown) {
  return String(value ?? "").replace(/[^\d]/g, "").slice(-10);
}

function codeVariants(raw: string) {
  const compact = raw.replace(/[^a-z0-9]/gi, "").toUpperCase();
  return Array.from(new Set([raw, raw.toUpperCase(), raw.toLowerCase(), compact])).filter(Boolean);
}

function matchesMobile(employee: EmployeeLookup, password: string) {
  const entered = digits(password);
  if (entered.length < 8) return false;
  return [employee.primaryMobile, employee.alternateMobile]
    .map((value) => digits(value))
    .some((value) => value.length >= 8 && value === entered);
}

function isProvisionableEmployee(employee: EmployeeLookup) {
  return employee.isDeleted !== true;
}

export async function POST(request: Request) {
  let stage = "configuration";
  try {
    getEnv();
    const body = schema.safeParse(await request.json().catch(() => ({})));
    if (!body.success) return NextResponse.json({ error: "Enter your login ID and password." }, { status: 400 });
    stage = "database";
    await connectToDatabase();
    stage = "lookup";
    const raw = body.data.identifier.trim();
    const identifier = raw.toLowerCase();
    const upper = raw.toUpperCase();
    const mobile = digits(raw);
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const key = createHash("sha256").update(ip + ":" + identifier).digest("hex");
    const attempt = await LoginAttempt.findOne({ key }).lean<LoginAttemptDocument | null>();
    if (attempt?.lockedUntil && new Date(attempt.lockedUntil).getTime() > Date.now()) {
      return NextResponse.json({ error: "Too many unsuccessful attempts. Wait 15 minutes and try again.", code: "LOGIN_RATE_LIMITED" }, { status: 429 });
    }

    // Employee portal accepts Employee ID (e.g. CW/ISL/022), registered email, or registered mobile as the login ID.
    const Employee = (await import("@/models/Employee")).default;
    const employeeQuery: Record<string, unknown>[] = [
      { employeeId: { $in: codeVariants(raw) } },
      { personalEmail: identifier },
    ];
    if (mobile.length >= 10) {
      employeeQuery.push({ primaryMobile: { $in: [raw, mobile] } }, { alternateMobile: { $in: [raw, mobile] } });
    }
    const employees = await Employee.find({ $or: employeeQuery })
      .select("_id employeeId fullName personalEmail primaryMobile alternateMobile isDeleted")
      .limit(20)
      .lean() as EmployeeLookup[];

    const ors: Record<string, unknown>[] = [{ email: identifier }, ...codeVariants(raw).map((code) => ({ employeeCode: code }))];
    for (const employee of employees) ors.push({ employeeId: employee._id });

    let user = await User.findOne({ $or: ors }).select("+passwordHash name email role status sessionVersion tokenVersion permissions permissionOverrides employeeId employeeCode isActive mustChangePassword");
    const linkedEmployee = employees.find((employee) => String(employee._id) === String((user as unknown as { employeeId?: unknown } | null)?.employeeId || ""));
    const employee = linkedEmployee || employees[0] || null;
    const roleFromUser = user ? normalizeRole((user as unknown as { role?: unknown }).role) : "EMPLOYEE";

    stage = "password";
    let passwordOk = user ? await compare(body.data.password, user.passwordHash) : false;
    // Requested employee rule: mobile number is the password. Accept it for employee logins,
    // whether the identifier is Employee ID, registered email, or mobile number.
    if (!passwordOk && employee && matchesMobile(employee, body.data.password) && (roleFromUser === "EMPLOYEE" || !user)) {
      passwordOk = true;
    }

    // If the employee has no login account yet, create one on first valid employee login.
    // This is additive only: no existing User or Employee record is overwritten.
    if (!user && employee && passwordOk && isProvisionableEmployee(employee)) {
      stage = "lookup";
      const employeeMongoId = String(employee._id);
      const employeeCode = String(employee.employeeId ?? "").toUpperCase();
      const realEmail = String(employee.personalEmail ?? "").trim().toLowerCase();
      let loginEmail = realEmail || `employee-${employeeMongoId}@rcld.local`;
      if (realEmail && await User.exists({ email: realEmail })) {
        loginEmail = `employee-${employeeMongoId}@rcld.local`;
      }
      const passwordHash = await hash(digits(employee.primaryMobile ?? employee.alternateMobile ?? ""), 12);
      user = await User.findOneAndUpdate(
        { employeeId: employee._id },
        { $setOnInsert: {
          name: String(employee.fullName ?? "Employee").trim() || "Employee",
          email: loginEmail,
          employeeCode: employeeCode || undefined,
          passwordHash,
          role: "EMPLOYEE",
          status: "ACTIVE",
          isActive: true,
          mustChangePassword: false,
          permissions: [],
          permissionOverrides: { allow: [], deny: [] },
          tokenVersion: 0,
          sessionVersion: 0,
        } },
        { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
      ).select("name email role status sessionVersion tokenVersion permissions permissionOverrides employeeId employeeCode isActive mustChangePassword");
      if (!user) {
        // Rare upsert race: load the account created by the concurrent request.
        user = await User.findOne({ employeeId: employee._id }).select("name email role status sessionVersion tokenVersion permissions permissionOverrides employeeId employeeCode isActive mustChangePassword");
      }
    }

    const role = user ? normalizeRole((user as unknown as { role?: unknown }).role) : roleFromUser;
    const active = user ? ((user as { isActive?: boolean }).isActive !== false && user.status === "ACTIVE") : false;
    const portal = body.data.portal;
    const portalMismatch = !!user && ((portal === "admin" && role === "EMPLOYEE") || (portal === "employee" && role !== "EMPLOYEE"));

    if (!user || !passwordOk || !active || portalMismatch) {
      const now = new Date();
      const sameWindow = attempt && now.getTime() - new Date(attempt.windowStartedAt).getTime() < WINDOW_MS;
      const failures = sameWindow ? attempt.failures + 1 : 1;
      await LoginAttempt.findOneAndUpdate(
        { key },
        { $set: { failures, windowStartedAt: sameWindow ? attempt.windowStartedAt : now, lockedUntil: failures >= MAX_FAILURES ? new Date(now.getTime() + WINDOW_MS) : null, expiresAt: new Date(now.getTime() + 86400000) } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      const msg = portalMismatch
        ? (role === "EMPLOYEE" ? "This is an employee account. Please use Employee Login." : "This is an admin/office account. Please use Admin / Office Login.")
        : (portal === "employee"
            ? "Incorrect Employee ID/email or mobile-number password, or the account is disabled."
            : "The email/employee ID or password is incorrect, or the account is disabled.");
      return NextResponse.json({ error: msg, code: portalMismatch ? "WRONG_PORTAL" : "INVALID_CREDENTIALS" }, { status: 401 });
    }

    stage = "session";
    const tokenVersion = typeof (user as { tokenVersion?: number }).tokenVersion === "number"
      ? (user as { tokenVersion?: number }).tokenVersion as number
      : (typeof user.sessionVersion === "number" ? user.sessionVersion : 0);
    const policy = await getAccessPolicy().catch(() => null);
    const permissions = resolveEffectivePermissions({ role, legacyPermissions: user.permissions, overrides: (user as { permissionOverrides?: unknown }).permissionOverrides, policy });

    await createSession({
      id: String(user._id),
      role,
      sessionVersion: tokenVersion,
      tokenVersion,
      employeeId: (user as { employeeId?: unknown }).employeeId ? String((user as { employeeId?: unknown }).employeeId) : "",
      name: user.name,
    });
    user.lastLoginAt = new Date();
    // Keep legacy sessionVersion in sync for old code paths.
    if (typeof (user as { sessionVersion?: number }).sessionVersion !== "number") (user as { sessionVersion?: number }).sessionVersion = tokenVersion;
    await user.save();
    await LoginAttempt.deleteOne({ key });
    return NextResponse.json({
      ok: true,
      redirectTo: redirectForRole(role),
      role,
      mustChangePassword: Boolean((user as { mustChangePassword?: boolean }).mustChangePassword),
      permissions,
    });
  } catch (error) {
    console.error("[auth/login]", { stage, message: error instanceof Error ? error.message : "unknown_error" });
    if (stage === "configuration") return NextResponse.json({ error: "Server sign-in configuration is incomplete. Set MONGODB_URI and AUTH_SECRET (at least 32 characters) in the deployment environment, then redeploy.", code: "AUTH_CONFIGURATION_ERROR" }, { status: 503 });
    if (stage === "database" || stage === "lookup" || stage === "password") return NextResponse.json({ error: "The ERP database is unavailable. Check MongoDB URI, network access and database-user permissions.", code: "DATABASE_UNAVAILABLE" }, { status: 503 });
    return NextResponse.json({ error: "The account could not be signed in because the session could not be created. Check AUTH_SECRET and try again.", code: "SESSION_CREATION_ERROR" }, { status: 503 });
  }
}
