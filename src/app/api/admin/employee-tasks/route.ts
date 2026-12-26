import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requireAdminLike } from "@/lib/rbac";
import Employee from "@/models/Employee";
import EmployeeTask from "@/models/EmployeeTask";
import AuditLog from "@/models/AuditLog";
import { todayIstDate } from "@/lib/ist-date";

export const runtime = "nodejs";

const createSchema = z.object({
  title: z.string().trim().min(2).max(300),
  description: z.string().trim().max(4000).optional().default(""),
  category: z.string().trim().max(120).optional().default("General"),
  priority: z.enum(["LOW","MEDIUM","HIGH","URGENT"]).optional().default("MEDIUM"),
  assignmentScope: z.enum(["INDIVIDUAL","DEPARTMENT","ALL_EMPLOYEES"]).optional().default("INDIVIDUAL"),
  employeeIds: z.array(z.string().trim()).optional().default([]),
  department: z.string().trim().optional().default(""),
  taskDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  allDay: z.boolean().optional().default(true),
  startTime: z.string().trim().max(20).optional().default(""),
  endTime: z.string().trim().max(20).optional().default(""),
  recurrence: z.enum(["NONE","DAILY","WEEKLY","MONTHLY"]).optional().default("NONE"),
  checklist: z.array(z.string().trim().min(1).max(300)).optional().default([]),
  adminRemark: z.string().trim().max(2000).optional().default(""),
});

function uniq<T>(arr: T[]) { return [...new Set(arr)]; }

export async function GET(request: Request) {
  try {
    await requireAdminLike();
    await connectToDatabase();
    const url = new URL(request.url);
    const date = (url.searchParams.get("date") || todayIstDate()).trim();
    const status = (url.searchParams.get("status") || "").trim().toUpperCase();
    const priority = (url.searchParams.get("priority") || "").trim().toUpperCase();
    const department = (url.searchParams.get("department") || "").trim();
    const employeeId = (url.searchParams.get("employeeId") || "").trim();
    const q = (url.searchParams.get("q") || "").trim();
    const from = (url.searchParams.get("from") || "").trim();
    const to = (url.searchParams.get("to") || "").trim();

    const filter: Record<string, unknown> = { isDeleted: { $ne: true } };
    if (/^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      filter.taskDate = { $gte: from, $lte: to };
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      filter.taskDate = date;
    }
    if (status) filter.status = status;
    if (priority) filter.priority = priority;
    if (department) filter.department = department;
    if (employeeId) filter.assignedToEmployeeId = employeeId;
    if (q) {
      const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(safe, "i");
      filter.$or = [{ title: regex }, { description: regex }, { assignedToName: regex }, { category: regex }];
    }

    const [tasks, employees, overdue] = await Promise.all([
      EmployeeTask.find(filter).sort({ priority: -1, createdAt: -1 }).limit(1000).lean(),
      Employee.find({ isDeleted: false }).select("_id employeeId fullName department designation status").sort({ fullName: 1 }).lean(),
      EmployeeTask.countDocuments({ isDeleted: { $ne: true }, taskDate: { $lt: todayIstDate() }, status: { $in: ["PENDING", "IN_PROGRESS", "ON_HOLD"] } }),
    ]);

    const byEmployee: Record<string, { employeeId: string; employeeMongoId: string; name: string; department: string; designation: string; total: number; completed: number; inProgress: number; pending: number; tasks: unknown[] }> = {};
    for (const e of employees as unknown as Record<string, unknown>[]) {
      byEmployee[String(e._id)] = {
        employeeId: String(e.employeeId || ""),
        employeeMongoId: String(e._id),
        name: String(e.fullName || ""),
        department: String(e.department || ""),
        designation: String(e.designation || ""),
        total: 0, completed: 0, inProgress: 0, pending: 0, tasks: [],
      };
    }

    for (const row of tasks as Array<Record<string, unknown>>) {
      const key = row.assignedToEmployeeId ? String(row.assignedToEmployeeId) : "";
      if (!key) continue;
      if (!byEmployee[key]) {
        byEmployee[key] = { employeeId: String(row.assignedToEmployeeCode || ""), employeeMongoId: key, name: String(row.assignedToName || "Employee"), department: "", designation: "", total: 0, completed: 0, inProgress: 0, pending: 0, tasks: [] };
      }
      const rec = byEmployee[key];
      rec.total += 1;
      if (row.status === "COMPLETED") rec.completed += 1;
      else if (row.status === "IN_PROGRESS") rec.inProgress += 1;
      else if (row.status === "PENDING" || row.status === "ON_HOLD") rec.pending += 1;
      if (rec.tasks.length < 40) rec.tasks.push({
        id: String(row._id), title: String(row.title || ""), description: String(row.description || ""),
        category: String(row.category || "General"), status: String(row.status || ""), priority: String(row.priority || ""),
        allDay: Boolean(row.allDay), startTime: String(row.startTime || ""), endTime: String(row.endTime || ""),
        checklist: Array.isArray(row.checklist) ? row.checklist : [],
        employeeRemark: String(row.employeeRemark || ""), adminRemark: String(row.adminRemark || ""),
        taskDate: String(row.taskDate || ""),
      });
    }

    const taskRows = tasks as Array<Record<string, unknown>>;
    const summary = {
      total: taskRows.length,
      completed: taskRows.filter((t) => t.status === "COMPLETED").length,
      inProgress: taskRows.filter((t) => t.status === "IN_PROGRESS").length,
      pending: taskRows.filter((t) => t.status === "PENDING").length,
      onHold: taskRows.filter((t) => t.status === "ON_HOLD").length,
      overdue,
    };

    return NextResponse.json({
      date,
      summary,
      matrix: Object.values(byEmployee).sort((a, b) => a.name.localeCompare(b.name)),
      tasks,
      employees: (employees as Array<Record<string, unknown>>).map((e) => ({ id: String(e._id), employeeId: String(e.employeeId || ""), name: String(e.fullName || ""), department: String(e.department || ""), designation: String(e.designation || ""), status: String(e.status || "") })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    return NextResponse.json({ error: "Unable to load task board." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAdminLike();
    const body = createSchema.safeParse(await request.json().catch(() => ({})));
    if (!body.success) return NextResponse.json({ error: "Invalid task payload." }, { status: 400 });
    await connectToDatabase();

    const payload = body.data;
    let targets: unknown[] = [];
    if (payload.assignmentScope === "ALL_EMPLOYEES") {
      targets = await Employee.find({ isDeleted: false, status: { $ne: "Terminated" } }).select("_id employeeId fullName department").lean();
    } else if (payload.assignmentScope === "DEPARTMENT") {
      if (!payload.department.trim()) return NextResponse.json({ error: "Department is required for department assignment." }, { status: 400 });
      targets = await Employee.find({ isDeleted: false, department: payload.department.trim() }).select("_id employeeId fullName department").lean();
    } else {
      const ids = uniq(payload.employeeIds.filter(Boolean));
      if (!ids.length) return NextResponse.json({ error: "Select at least one employee." }, { status: 400 });
      targets = await Employee.find({ _id: { $in: ids }, isDeleted: false }).select("_id employeeId fullName department").lean();
    }
    if (!targets.length) return NextResponse.json({ error: "No matching active employees found for this assignment." }, { status: 400 });

    const recurrenceGroupId = payload.recurrence !== "NONE" ? `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` : "";
    const checklist = payload.checklist.map((text) => ({ text, done: false, doneAt: null }));
    const now = new Date();
    const docs = targets.map((emp) => {
      const e = emp as Record<string, unknown>;
      return {
      title: payload.title,
      description: payload.description || "",
      category: payload.category || "General",
      priority: payload.priority || "MEDIUM",
      assignedToEmployeeId: e._id,
      assignedToName: String(e.fullName || ""),
      assignedToEmployeeCode: String(e.employeeId || ""),
      assignedByUserId: actor.id,
      assignedByName: actor.name,
      assignmentScope: payload.assignmentScope,
      department: payload.assignmentScope === "DEPARTMENT" ? payload.department : String(e.department || ""),
      taskDate: payload.taskDate,
      allDay: payload.allDay !== false,
      startTime: payload.allDay ? "" : (payload.startTime || ""),
      endTime: payload.allDay ? "" : (payload.endTime || ""),
      recurrence: payload.recurrence || "NONE",
      recurrenceGroupId,
      status: "PENDING",
      checklist,
      adminRemark: payload.adminRemark || "",
      activityLog: [{ at: now, actorUserId: actor.id, actorName: actor.name, action: "assigned", note: `Assigned (${payload.assignmentScope})` }],
    }; });

    const created = await EmployeeTask.insertMany(docs, { ordered: false });

    await AuditLog.create({
      actorId: actor.id, actorName: actor.name, actorRole: actor.role,
      action: "tasks.assigned",
      entityType: "EmployeeTask",
      entityId: recurrenceGroupId || payload.taskDate,
      summary: `Assigned \"${payload.title}\" to ${created.length} employee(s) for ${payload.taskDate}`,
      newValues: { title: payload.title, count: created.length, scope: payload.assignmentScope, taskDate: payload.taskDate },
    });

    return NextResponse.json({ ok: true, created: created.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    return NextResponse.json({ error: "Unable to assign tasks." }, { status: 500 });
  }
}
