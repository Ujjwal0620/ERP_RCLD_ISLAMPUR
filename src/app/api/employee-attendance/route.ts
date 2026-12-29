import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { requireUser, type SessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import Employee from "@/models/Employee";
import EmployeeAttendance from "@/models/EmployeeAttendance";

export const runtime = "nodejs";

const nowDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const mins = (a?: Date | string | null, b?: Date | string | null) => (a && b ? Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000)) : 0);

type Rec = Record<string, unknown>;
function calculateTimes(record: Rec | null | undefined, at = new Date()) {
  const outs = ((record?.outTimes as Rec[]) || []);
  const breaks = ((record?.breaks as Rec[]) || []);
  const total = record?.punchIn ? (record?.punchOut ? mins(record.punchIn as Date | string, record.punchOut as Date | string) : mins(record.punchIn as Date | string, at)) : 0;
  const outMinutes = outs.reduce((n: number, x) => n + (x.end ? Number(x.minutes || 0) : mins(x.start as Date | string, at)), 0);
  const breakMinutes = breaks.reduce((n: number, x) => n + (x.end ? Number(x.minutes || 0) : mins(x.start as Date | string, at)), 0);
  return { totalMinutes: total, outMinutes, breakMinutes, workMinutes: Math.max(0, total - outMinutes - breakMinutes) };
}
function hasOpenOut(record: Rec | null | undefined) { return (((record?.outTimes as Rec[]) || []).some((x) => !x.end)); }
function hasOpenBreak(record: Rec | null | undefined) { return (((record?.breaks as Rec[]) || []).some((x) => !x.end)); }
function canManage(user: { role?: string; permissions?: string[] } | null | undefined) { return hasPermission(user as Pick<SessionUser, "role" | "permissions"> | null | undefined, "attendance.manage_all"); }
function canMarkOwn(user: { role?: string; permissions?: string[] } | null | undefined) { return canManage(user) || hasPermission(user as Pick<SessionUser, "role" | "permissions"> | null | undefined, "attendance.mark_own"); }
function canViewOwn(user: { role?: string; permissions?: string[] } | null | undefined) { return canManage(user) || hasPermission(user as Pick<SessionUser, "role" | "permissions"> | null | undefined, "attendance.view_own") || canMarkOwn(user); }

async function resolveEmployeeId(user: { employeeId?: string; employeeCode?: string; email?: string; role?: string }) {
  const direct = String(user.employeeId || "").trim();
  if (direct && mongoose.isValidObjectId(direct)) return direct;
  const code = String(user.employeeCode || "").trim().toUpperCase();
  const email = String(user.email || "").trim().toLowerCase();
  const ors: Record<string, unknown>[] = [];
  if (direct && mongoose.isValidObjectId(direct)) ors.push({ _id: direct });
  if (code) ors.push({ employeeId: code });
  if (email) ors.push({ personalEmail: email }, { "portalAccess.loginEmail": email });
  if (!ors.length) return "";
  const emp = await Employee.findOne({ $or: ors, isDeleted: { $ne: true } }).select("_id employeeId fullName").lean() as Rec | null;
  return emp?._id ? String(emp._id) : "";
}

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    await connectToDatabase();
    const url = new URL(request.url);
    const date = (url.searchParams.get("date") || nowDate()).trim();
    const isManager = canManage(user);
    if (!isManager && !canViewOwn(user)) return NextResponse.json({ error: "Permission denied." }, { status: 403 });

    if (isManager && !url.searchParams.get("employeeId")) {
      const employees = await Employee.find({ isDeleted: false }).select("_id fullName employeeId status designation department").sort({ fullName: 1 }).lean();
      const records = await EmployeeAttendance.find({ date, employeeId: { $in: (employees as Rec[]).map((e) => e._id) } }).lean();
      const byEmployee = new Map((records as Rec[]).map((r) => [String(r.employeeId), r]));
      const teamAttendance = (employees as Rec[]).map((employee) => {
        const record = (byEmployee.get(String(employee._id)) || null) as Rec | null;
        return { employee, record: record ? { ...record, ...calculateTimes(record) } : null, marked: !!record, status: String(record?.status || "Not Marked") };
      });
      return NextResponse.json({
        date, teamAttendance,
        summary: {
          total: employees.length,
          marked: records.length,
          notMarked: employees.length - records.length,
          present: (records as Rec[]).filter((r) => r.status === "Present" || r.status === "Half Day").length,
          absent: (records as Rec[]).filter((r) => r.status === "Absent").length,
          leave: (records as Rec[]).filter((r) => r.status === "Leave").length,
        },
        canManage: true,
      });
    }

    const ownEmployeeId = String(user.employeeId || "") || await resolveEmployeeId(user);

    if (url.searchParams.get("history") === "1") {
      const month = String(url.searchParams.get("month") || nowDate().slice(0, 7));
      if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Month must use YYYY-MM format." }, { status: 400 });
      const targetEmpId = isManager && url.searchParams.get("employeeId") ? String(url.searchParams.get("employeeId")).trim() : ownEmployeeId;
      if (!targetEmpId) return NextResponse.json({ error: "Employee account not linked. Contact Super Admin." }, { status: 403 });
      if (!mongoose.isValidObjectId(targetEmpId)) return NextResponse.json({ error: "Invalid employee id." }, { status: 400 });
      const history = await EmployeeAttendance.find({ employeeId: targetEmpId, date: new RegExp(`^${month}`) }).sort({ date: -1 }).lean();
      return NextResponse.json({ month, history: (history as Rec[]).map((record) => ({ ...record, ...calculateTimes(record as Rec) })) });
    }

    const target = isManager && url.searchParams.get("employeeId") ? String(url.searchParams.get("employeeId")).trim() : ownEmployeeId;
    if (!target) return NextResponse.json({ error: "Employee account not linked. Contact Super Admin." }, { status: 403 });
    if (!mongoose.isValidObjectId(target)) return NextResponse.json({ error: "Invalid employee id." }, { status: 400 });
    if (!isManager && ownEmployeeId !== target) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

    const employee = await Employee.findById(target).select("_id fullName employeeId department designation").lean();
    const record = await EmployeeAttendance.findOne({ employeeId: target, date }).lean();
    return NextResponse.json({ date, employee, record: record ? { ...(record as Rec), ...calculateTimes(record as Rec) } : null, canManage: isManager });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    return NextResponse.json({ error: "Unable to load attendance.", detail: e instanceof Error ? e.message : "unknown" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    await connectToDatabase();
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");
    const isManager = canManage(user);
    const ownEmployeeId = String(user.employeeId || "") || await resolveEmployeeId(user);
    const date = isManager ? String(body.date || nowDate()) : nowDate();
    const target = isManager && body.employeeId ? String(body.employeeId).trim() : ownEmployeeId;
    if (!target) return NextResponse.json({ error: "Employee account not linked. Contact Super Admin." }, { status: 403 });
    if (!mongoose.isValidObjectId(target)) return NextResponse.json({ error: "Invalid employee id." }, { status: 400 });
    if (!isManager && target !== ownEmployeeId) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    if (!isManager && !canMarkOwn(user)) return NextResponse.json({ error: "Permission denied. Missing attendance.mark_own." }, { status: 403 });
    if (!isManager && !["punchIn","punchOut","startOut","endOut","startBreak","endBreak"].includes(action)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const employee = await Employee.findById(target).select("_id fullName employeeId").lean();
    if (!employee) return NextResponse.json({ error: "Employee not found." }, { status: 404 });

    let record = await EmployeeAttendance.findOne({ employeeId: target, date }) as unknown as Rec | null;
    const actor = user.name || user.email || "system";

    if (action === "punchIn") {
      // Idempotent: if already punched in, return current record instead of hard error.
      if (!record?.punchIn) {
        record = await EmployeeAttendance.findOneAndUpdate(
          { employeeId: target, date },
          { $set: { punchIn: new Date(), status: "Present", updatedBy: actor, employeeCode: String((employee as Rec).employeeId || ""), employeeName: String((employee as Rec).fullName || ""), source: isManager ? "ADMIN" : "SELF" }, $setOnInsert: { employeeId: target, date, createdBy: actor, outTimes: [], breaks: [] } },
          { upsert: true, new: true }
        );
      }
    } else if (action === "punchOut") {
      if (!record?.punchIn) return NextResponse.json({ error: "Punch in is required first." }, { status: 400 });
      // Idempotent: if already punched out, return current record.
      if (!record.punchOut) {
        if (hasOpenOut(record) || hasOpenBreak(record)) return NextResponse.json({ error: "Close the active break or out-time before punching out." }, { status: 409 });
        const punchOut = new Date();
        const times = calculateTimes(record, punchOut);
        record = await EmployeeAttendance.findByIdAndUpdate(String((record as Rec)._id), { $set: { punchOut, totalMinutes: times.totalMinutes, workMinutes: times.workMinutes, updatedBy: actor } }, { new: true }) as unknown as Rec | null;
      }
    } else if (action === "startOut") {
      if (!record?.punchIn || record.punchOut) return NextResponse.json({ error: "You must be punched in and not punched out." }, { status: 400 });
      if (hasOpenOut(record) || hasOpenBreak(record)) return NextResponse.json({ error: "Close the active break or out-time before starting another out-time." }, { status: 409 });
      const reason = String(body.reason || "").trim();
      if (!reason) return NextResponse.json({ error: "Reason is mandatory." }, { status: 400 });
      record = await EmployeeAttendance.findByIdAndUpdate(String((record as Rec)._id), { $push: { outTimes: { start: new Date(), reason, type: body.type === "Official" ? "Official" : "Personal", minutes: 0 } }, $set: { updatedBy: actor } }, { new: true }) as unknown as Rec | null;
    } else if (action === "endOut") {
      if (!record?.punchIn) return NextResponse.json({ error: "Punch in is required." }, { status: 400 });
      const activeIndex = (((record as Rec).outTimes as Rec[]) || []).findIndex((x) => !x.end);
      if (activeIndex < 0) return NextResponse.json({ error: "No active out-time." }, { status: 400 });
      const returnTime = new Date();
      const outs = ((record as Rec).outTimes as Rec[]);
      outs[activeIndex].end = returnTime;
      outs[activeIndex].minutes = mins(outs[activeIndex].start as Date | string, returnTime);
      const times = calculateTimes(record, returnTime);
      (record as Rec).totalMinutes = times.totalMinutes; (record as Rec).workMinutes = times.workMinutes; (record as Rec).updatedBy = actor;
      record = await (record as unknown as { save: () => Promise<Rec> }).save();
    } else if (action === "startBreak") {
      if (!record?.punchIn || record.punchOut) return NextResponse.json({ error: "You must be punched in and not punched out." }, { status: 400 });
      if (hasOpenBreak(record) || hasOpenOut(record)) return NextResponse.json({ error: "Close the active break or out-time before starting a break." }, { status: 409 });
      record = await EmployeeAttendance.findByIdAndUpdate(String((record as Rec)._id), { $push: { breaks: { start: new Date(), reason: "Break", minutes: 0 } }, $set: { updatedBy: actor } }, { new: true }) as unknown as Rec | null;
    } else if (action === "endBreak") {
      if (!record?.punchIn) return NextResponse.json({ error: "Punch in is required." }, { status: 400 });
      const activeIndex = (((record as Rec).breaks as Rec[]) || []).findIndex((x) => !x.end);
      if (activeIndex < 0) return NextResponse.json({ error: "No active break." }, { status: 400 });
      const returnTime = new Date();
      const br = ((record as Rec).breaks as Rec[]);
      br[activeIndex].end = returnTime;
      br[activeIndex].minutes = mins(br[activeIndex].start as Date | string, returnTime);
      const times = calculateTimes(record, returnTime);
      (record as Rec).totalMinutes = times.totalMinutes; (record as Rec).workMinutes = times.workMinutes; (record as Rec).updatedBy = actor;
      record = await (record as unknown as { save: () => Promise<Rec> }).save();
    } else if (action === "setStatus") {
      if (!isManager) return NextResponse.json({ error: "Access denied." }, { status: 403 });
      const status = String(body.status || "");
      if (!["Present", "Absent", "Leave", "Half Day", "Holiday"].includes(status)) return NextResponse.json({ error: "Select a valid attendance status." }, { status: 400 });
      record = await EmployeeAttendance.findOneAndUpdate(
        { employeeId: target, date },
        { $set: { status, remarks: String(body.remarks || "").trim(), employeeId: target, date, updatedBy: actor, employeeCode: String((employee as Rec).employeeId || ""), employeeName: String((employee as Rec).fullName || ""), source: "ADMIN" }, $setOnInsert: { createdBy: actor, outTimes: [], breaks: [] } },
        { upsert: true, new: true }
      );
    } else {
      return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
    }

    const fresh = await EmployeeAttendance.findById(String((record as Rec)._id)).lean() as Rec | null;
    return NextResponse.json({ record: fresh ? { ...fresh, ...calculateTimes(fresh) } : null });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    return NextResponse.json({ error: "Attendance action failed.", detail: e instanceof Error ? e.message : "unknown" }, { status: 500 });
  }
}
