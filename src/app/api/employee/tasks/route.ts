import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import EmployeeTask from "@/models/EmployeeTask";
import { todayIstDate } from "@/lib/ist-date";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (user.role !== "EMPLOYEE") return NextResponse.json({ error: "Employee access required." }, { status: 403 });
    if (!user.employeeId || !mongoose.isValidObjectId(user.employeeId)) return NextResponse.json({ error: "Employee account not linked." }, { status: 403 });
    await connectToDatabase();
    const url = new URL(request.url);
    const tab = (url.searchParams.get("tab") || "today").toLowerCase();
    const today = todayIstDate();
    const filter: Record<string, unknown> = { assignedToEmployeeId: user.employeeId, isDeleted: { $ne: true } };

    if (tab === "today") filter.taskDate = today;
    else if (tab === "upcoming") {
      filter.taskDate = { $gt: today };
      filter.status = { $in: ["PENDING", "IN_PROGRESS", "ON_HOLD"] };
    } else if (tab === "overdue") {
      filter.taskDate = { $lt: today };
      filter.status = { $in: ["PENDING", "IN_PROGRESS", "ON_HOLD"] };
    } else if (tab === "completed") {
      filter.status = "COMPLETED";
    }

    const items = await EmployeeTask.find(filter).sort({ taskDate: tab === "upcoming" ? 1 : -1, createdAt: -1 }).limit(500).lean();
    return NextResponse.json({ items });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    return NextResponse.json({ error: "Unable to load tasks." }, { status: 500 });
  }
}
