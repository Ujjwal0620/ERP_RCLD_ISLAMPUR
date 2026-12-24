import { NextResponse } from "next/server";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requireAdminLike } from "@/lib/rbac";
import EmployeeTask from "@/models/EmployeeTask";
import AuditLog from "@/models/AuditLog";

export const runtime = "nodejs";

const patchSchema = z.object({
  title: z.string().trim().min(2).max(300).optional(),
  description: z.string().trim().max(4000).optional(),
  priority: z.enum(["LOW","MEDIUM","HIGH","URGENT"]).optional(),
  status: z.enum(["PENDING","IN_PROGRESS","COMPLETED","ON_HOLD","CANCELLED"]).optional(),
  adminRemark: z.string().trim().max(2000).optional(),
  taskDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAdminLike();
    const { id } = await params;
    const body = patchSchema.safeParse(await request.json().catch(() => ({})));
    if (!body.success) return NextResponse.json({ error: "Invalid update." }, { status: 400 });
    await connectToDatabase();
    const task = await EmployeeTask.findById(id);
    if (!task) return NextResponse.json({ error: "Task not found." }, { status: 404 });

    const td = task as unknown as Record<string, unknown>;
    const before = { status: td.status, title: td.title, adminRemark: td.adminRemark, taskDate: td.taskDate };
    for (const [k, v] of Object.entries(body.data)) {
      if (typeof v !== "undefined") (td as Record<string, unknown>)[k] = v;
    }
    if (body.data.status === "COMPLETED" && !td.completedAt) td.completedAt = new Date();
    if (body.data.status && body.data.status !== "COMPLETED") td.completedAt = null;
    td.activityLog = [...((Array.isArray(td.activityLog) ? td.activityLog : []) as unknown[]), { at: new Date(), actorUserId: actor.id, actorName: actor.name, action: "admin_updated", note: body.data.adminRemark || "" }].slice(-100);
    await task.save();

    await AuditLog.create({
      actorId: actor.id, actorName: actor.name, actorRole: actor.role,
      action: "tasks.admin_updated", entityType: "EmployeeTask", entityId: String(task._id),
      summary: `Updated task \"${String(td.title || "")}\"`, previousValues: before, newValues: body.data,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    return NextResponse.json({ error: "Unable to update task." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireAdminLike();
    const { id } = await params;
    await connectToDatabase();
    const task = await EmployeeTask.findById(id).lean();
    if (!task) return NextResponse.json({ error: "Task not found." }, { status: 404 });
    await EmployeeTask.updateOne({ _id: id }, { $set: { isDeleted: true } });
    const td = task as unknown as Record<string, unknown>;
    await AuditLog.create({
      actorId: actor.id, actorName: actor.name, actorRole: actor.role,
      action: "tasks.deleted", entityType: "EmployeeTask", entityId: id,
      summary: `Deleted task \"${String(td.title || "")}\" for ${String(td.assignedToName || "employee")}`,
      previousValues: task,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    return NextResponse.json({ error: "Unable to delete task." }, { status: 500 });
  }
}
