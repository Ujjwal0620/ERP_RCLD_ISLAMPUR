import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Employee from "@/models/Employee";
import EmployeeAttendance from "@/models/EmployeeAttendance";
import EmployeeTask from "@/models/EmployeeTask";
import User from "@/models/User";
import Batch from "@/models/Batch";
import { todayIstDate } from "@/lib/ist-date";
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
import { computeNetMonthlySalary } from "@/lib/employee";

export const runtime = "nodejs";

const querySchema = z.object({
  q: z.string().trim().max(120).optional(),
  department: z.string().trim().max(120).optional(),
  designation: z.string().trim().max(120).optional(),
  status: z.string().trim().max(40).optional(),
  employmentType: z.string().trim().max(60).optional(),
  page: z.string().optional().default("1"),
  limit: z.string().optional().default("30"),
});

const PAGE_SIZES = [20, 30, 50, 100];

export async function GET(request: Request) {
  try {
    await requirePermission("employees.read");
    const params = Object.fromEntries(new URL(request.url).searchParams.entries());
    const parsed = querySchema.safeParse(params);
    if (!parsed.success) return NextResponse.json({ error: "Invalid search parameters." }, { status: 400 });

    await connectToDatabase();
    await ensureEmployeeConfig();

    const { q, department, designation, status, employmentType } = parsed.data;
    const page = Math.max(1, Math.min(10000, Number.parseInt(parsed.data.page, 10) || 1));
    const requestedLimit = Number.parseInt(parsed.data.limit, 10);
    const limit = PAGE_SIZES.includes(requestedLimit) ? requestedLimit : 30;

    const filter: Record<string, unknown> = { isDeleted: false };
    if (department) filter.department = department;
    if (designation) filter.designation = designation;
    if (status) filter.status = status;
    if (employmentType) filter.employmentType = employmentType;

    if (q) {
      const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(safe, "i");
      filter.$or = [
        { fullName: regex },
        { employeeId: regex },
        { primaryMobile: regex },
        { personalEmail: regex },
        { department: regex },
        { designation: regex },
      ];
    }

    const today = todayIstDate();
    const [rawItems, total, departments, activeCount, probationCount, salaryAgg, totalStaff, presentToday, tasksCompletedToday, portalLoginsActive] = await Promise.all([
      Employee.find(filter)
        .select("-portalAccess.passwordHash")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Employee.countDocuments(filter),
      Employee.distinct("department", { isDeleted: false, department: { $nin: ["", null] } }),
      Employee.countDocuments({ isDeleted: false, status: "Active" }),
      Employee.countDocuments({ isDeleted: false, status: "Probation" }),
      Employee.aggregate([
        { $match: { isDeleted: false, status: { $in: ["Active", "Probation", "On Leave"] } } },
        {
          $project: {
            basicSalary: { $ifNull: ["$basicSalary", 0] },
            allowanceTotal: { $sum: { $map: { input: { $ifNull: ["$allowances", []] }, as: "a", in: { $ifNull: ["$$a.amount", 0] } } } },
            deductionTotal: { $sum: { $map: { input: { $ifNull: ["$deductions", []] }, as: "d", in: { $ifNull: ["$$d.amount", 0] } } } },
          },
        },
        { $project: { net: { $max: [0, { $subtract: [{ $add: ["$basicSalary", "$allowanceTotal"] }, "$deductionTotal"] }] } } },
        { $group: { _id: null, total: { $sum: "$net" } } },
      ]),
      Employee.countDocuments({ isDeleted: false }),
      EmployeeAttendance.countDocuments({ date: today, status: { $in: ["Present", "Half Day"] } }),
      EmployeeTask.countDocuments({ taskDate: today, status: "COMPLETED", isDeleted: { $ne: true } }),
      User.countDocuments({ role: "EMPLOYEE", status: "ACTIVE" }),
    ]);

    const pageIds = (rawItems as Array<Record<string, unknown>>).map((item) => item._id);
    const [attendanceRows, users, batches] = await Promise.all([
      pageIds.length
        ? EmployeeAttendance.find({ employeeId: { $in: pageIds }, date: today }).select("employeeId status punchIn").lean()
        : Promise.resolve([]),
      User.find({ role: "EMPLOYEE" }).select("employeeId status").lean(),
      Batch.find({ active: { $ne: false }, status: { $nin: ["COMPLETED", "CANCELLED"] } })
        .select("facultyId facultyIds schedule.facultyId")
        .limit(1000)
        .lean(),
    ]);

    const attendanceByEmployee = new Map<string, string>();
    for (const row of attendanceRows as Array<Record<string, unknown>>) {
      attendanceByEmployee.set(String(row.employeeId), String(row.status || (row.punchIn ? "Present" : "Not Marked")));
    }
    const userStatusByEmployee = new Map<string, string>();
    for (const row of users as Array<Record<string, unknown>>) {
      if (row.employeeId) userStatusByEmployee.set(String(row.employeeId), String(row.status || ""));
    }
    const batchCountByEmployee = new Map<string, number>();
    for (const batch of batches as Array<Record<string, unknown>>) {
      const keys = new Set<string>();
      if (batch.facultyId) keys.add(String(batch.facultyId));
      if (Array.isArray(batch.facultyIds)) for (const id of batch.facultyIds) if (id) keys.add(String(id));
      if (Array.isArray(batch.schedule)) {
        for (const slot of batch.schedule as Array<Record<string, unknown>>) {
          if (slot?.facultyId) keys.add(String(slot.facultyId));
        }
      }
      for (const key of keys) batchCountByEmployee.set(key, (batchCountByEmployee.get(key) || 0) + 1);
    }

    const monthlyPayrollEstimate = Number(salaryAgg?.[0]?.total ?? 0);

    return NextResponse.json({
      items: (rawItems as Array<Record<string, unknown>>).map((item) => {
        const id = String(item._id ?? "");
        const pub = publicEmployee(item, { maskSensitive: true });
        const userStatus = userStatusByEmployee.get(id);
        const portalEnabled = Boolean(pub.portalAccess?.enabled);
        const portalLoginStatus = !portalEnabled
          ? "No Login"
          : userStatus === "DISABLED"
            ? "Suspended"
            : userStatus === "ACTIVE"
              ? "Active"
              : "No Login";
        return {
          ...pub,
          assignedBatchCount: batchCountByEmployee.get(id) || 0,
          attendanceToday: attendanceByEmployee.get(id) || "Not Marked",
          portalLoginStatus,
        };
      }),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
      summary: {
        totalActive: activeCount,
        totalProbation: probationCount,
        totalStaff,
        presentToday,
        tasksCompletedToday,
        portalLoginsActive,
        departmentsCount: departments.filter(Boolean).length,
        monthlyPayrollEstimate,
      },
      filters: {
        departments: departments.filter(Boolean).sort((a, b) => String(a).localeCompare(String(b))),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to view employees." }, { status: 403 });
    console.error("[employees/list]", message);
    return NextResponse.json({ error: "Unable to load employees." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("employees.write");
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid employee payload." }, { status: 400 });

    await connectToDatabase();
    const config = await ensureEmployeeConfig();

    const normalized = normalizeEmployeePayload(body as Record<string, unknown>, { allowPartial: true });
    const errors = issueMessages(normalized.issues, "error");
    if (errors.length) return NextResponse.json({ error: errors[0], issues: normalized.issues }, { status: 400 });

    const duplicate = await findEmployeeDuplicate(normalized.data);
    if (duplicate) {
      return NextResponse.json({
        error: "A matching employee already exists (Employee ID, Primary Mobile, Aadhaar, or portal email).",
        duplicate: {
          id: String((duplicate as { _id?: unknown })._id ?? ""),
          employeeId: (duplicate as { employeeId?: string }).employeeId ?? "",
          fullName: (duplicate as { fullName?: string }).fullName ?? "",
        },
      }, { status: 409 });
    }

    const employeeId = await ensureUniqueEmployeeId(normalized.data.employeeId, String(config.employeeIdPrefix || "EMP"));
    const withPassword = await applyPortalPassword({ ...normalized.data, employeeId });
    const doc = buildEmployeeWriteDoc(withPassword, null);
    doc.createdBy = actor.id;
    doc.updatedBy = actor.id;

    const created = await Employee.create(doc);

    return NextResponse.json({
      ok: true,
      id: String(created._id),
      employee: publicEmployee(created.toObject() as unknown as Record<string, unknown>, { maskSensitive: false }),
    }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to create employees." }, { status: 403 });
    if (message === "EMPLOYEE_ID_EXISTS") return NextResponse.json({ error: "Employee ID already exists." }, { status: 409 });
    console.error("[employees/create]", message);
    return NextResponse.json({ error: "Unable to create employee." }, { status: 500 });
  }
}
