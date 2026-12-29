import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import EmployeeTask from "@/models/EmployeeTask";

export const runtime = "nodejs";

const patchSchema = z.object({
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "ON_HOLD"]).optional(),
  employeeRemark: z.string().trim().max(2000).optional(),
  checklist: z.array(z.object({ _id: z.string().optional(), text: z.string().trim().min(1).max(300), done: z.boolean() })).optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    if (user.role !== "EMPLOYEE") return NextResponse.json({ error: "Employee access required." }, { status: 403 });
    if (!user.employeeId || !mongoose.isValidObjectId(user.employeeId)) return NextResponse.json({ error: "Employee account not linked." }, { status: 403 });
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Invalid task id." }, { status: 400 });
    const body = patchSchema.safeParse(await request.json().catch(() => ({})));
    if (!body.success) return NextResponse.json({ error: "Invalid task update." }, { status: 400 });
    await connectToDatabase();

    const task = await EmployeeTask.findOne({ _id: id, assignedToEmployeeId: user.employeeId, isDeleted: { $ne: true } });
    if (!task) return NextResponse.json({ error: "Task not found." }, { status: 404 });

    const now = new Date();
    const log: Record<string, unknown> = { at: now, actorUserId: user.id, actorName: user.name, action: "updated", note: "" };

    if (body.data.status) {
      (task as unknown as Record<string, unknown>).status = body.data.status;
      const td = task as unknown as Record<string, unknown>; if (body.data.status === "IN_PROGRESS" && !td.startedAt) td.startedAt = now;
      (task as unknown as Record<string, unknown>).completedAt = body.data.status === "COMPLETED" ? now : null;

      log.action = `status:${body.data.status}`;
    }
    if (typeof body.data.employeeRemark === "string") {
      (task as unknown as Record<string, unknown>).employeeRemark = body.data.employeeRemark;
      if (!log.note) log.note = "Remark updated";
    }
    if (Array.isArray(body.data.checklist)) {
      const td2 = task as unknown as Record<string, unknown>; const existing = Array.isArray(td2.checklist) ? (td2.checklist as Array<Record<string, unknown>>) : [];
      td2.checklist = body.data.checklist.map((item) => {
        const prev = existing.find((x) => String(x._id) === String(item._id));
        return {
          ...(item._id ? { _id: item._id } : {}),
          text: item.text,
          done: item.done,
          doneAt: item.done ? (prev?.doneAt || now) : null,
        };
      });
      log.action = "checklist_updated";
    }

    const td3 = task as unknown as Record<string, unknown>; td3.activityLog = [...(Array.isArray(td3.activityLog) ? (td3.activityLog as unknown[]) : []), log].slice(-100);
    await task.save();
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    return NextResponse.json({ error: "Unable to update task." }, { status: 500 });
  }
}
