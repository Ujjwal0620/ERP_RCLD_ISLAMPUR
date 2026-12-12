import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Referral from "@/models/Referral";
import Employee from "@/models/Employee";
import Student from "@/models/Student";

export const runtime = "nodejs";

function normName(value: unknown) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export async function GET(request: Request) {
  try {
    await requirePermission("students.read");
    await connectToDatabase();
    const url = new URL(request.url);
    const q = normName(url.searchParams.get("q")).toLowerCase();
    const activeOnly = url.searchParams.get("activeOnly") === "1";
    const status = String(url.searchParams.get("status") || "").trim();
    const marketingEmployeeId = String(url.searchParams.get("marketingEmployeeId") || "").trim();

    const filter: Record<string, unknown> = {};
    if (activeOnly) filter.status = "Active";
    else if (status === "Active" || status === "Inactive") filter.status = status;
    if (marketingEmployeeId) filter.marketingEmployeeId = marketingEmployeeId;
    if (q) {
      const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name: new RegExp(safe, "i") },
        { marketingEmployeeName: new RegExp(safe, "i") },
        { phone: new RegExp(safe, "i") },
      ];
    }

    const [referrals, employees, counts] = await Promise.all([
      Referral.find(filter).sort({ status: 1, name: 1 }).lean(),
      Employee.find({ isDeleted: false, status: { $in: ["Active", "Probation", "On Leave"] } })
        .select("_id employeeId fullName department designation status")
        .sort({ fullName: 1 })
        .lean(),
      Student.aggregate([
        { $match: { $or: [{ referralId: { $exists: true, $ne: "" } }, { referralName: { $exists: true, $nin: ["", null] } }] } },
        { $group: { _id: { referralId: "$referralId", referralName: { $toLower: { $ifNull: ["$referralName", ""] } } }, count: { $sum: 1 } } },
      ]),
    ]);

    const countById = new Map<string, number>();
    const countByName = new Map<string, number>();
    for (const row of counts as Array<{ _id: { referralId?: string; referralName?: string }; count: number }>) {
      const id = String(row._id?.referralId || "");
      const name = String(row._id?.referralName || "");
      if (id) countById.set(id, (countById.get(id) || 0) + Number(row.count || 0));
      if (name) countByName.set(name, (countByName.get(name) || 0) + Number(row.count || 0));
    }

    const items = (referrals as Array<Record<string, unknown>>).map((r) => {
      const id = String(r._id);
      const nameKey = String(r.normalizedName || "").toLowerCase();
      return {
        id,
        name: String(r.name || ""),
        marketingEmployeeId: String(r.marketingEmployeeId || ""),
        marketingEmployeeObjectId: r.marketingEmployeeObjectId ? String(r.marketingEmployeeObjectId) : "",
        marketingEmployeeName: String(r.marketingEmployeeName || ""),
        phone: String(r.phone || ""),
        status: String(r.status || "Active"),
        notes: String(r.notes || ""),
        studentCount: countById.get(id) || countByName.get(nameKey) || 0,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    });

    return NextResponse.json({
      ok: true,
      items,
      employees: (employees as Array<Record<string, unknown>>).map((e) => ({
        id: String(e._id),
        employeeId: String(e.employeeId || ""),
        fullName: String(e.fullName || ""),
        department: String(e.department || ""),
        designation: String(e.designation || ""),
        status: String(e.status || ""),
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "REFERRAL_LIST_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.update");
    await connectToDatabase();
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const name = normName(body.name);
    const marketingEmployeeId = String(body.marketingEmployeeId || "").trim();
    const phone = String(body.phone || "").trim();
    const notes = String(body.notes || "").trim();
    const status = String(body.status || "Active").trim() === "Inactive" ? "Inactive" : "Active";
    if (!name) return NextResponse.json({ ok: false, error: "Referral name is required." }, { status: 400 });
    if (!marketingEmployeeId) return NextResponse.json({ ok: false, error: "Marketing employee is required." }, { status: 400 });

    const employee = mongoose.isValidObjectId(marketingEmployeeId)
      ? await Employee.findById(marketingEmployeeId).lean()
      : await Employee.findOne({ employeeId: marketingEmployeeId.toUpperCase() }).lean();
    if (!employee) return NextResponse.json({ ok: false, error: "Selected marketing employee was not found." }, { status: 400 });

    const normalizedName = name.toLowerCase();
    const existing = await Referral.findOne({ marketingEmployeeId: String(employee._id), normalizedName }).lean();
    if (existing) return NextResponse.json({ ok: false, error: "This referral already exists for the selected marketing employee." }, { status: 409 });

    const referral = await Referral.create({
      name,
      normalizedName,
      marketingEmployeeId: String(employee._id),
      marketingEmployeeObjectId: employee._id,
      marketingEmployeeName: String((employee as { fullName?: string }).fullName || ""),
      phone,
      status,
      notes,
      createdBy: actor.id,
      updatedBy: actor.id,
    });
    return NextResponse.json({ ok: true, referral: { id: String(referral._id), name: referral.name, marketingEmployeeId: referral.marketingEmployeeId, marketingEmployeeName: referral.marketingEmployeeName, phone: referral.phone, status: referral.status, notes: referral.notes, studentCount: 0 } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "REFERRAL_CREATE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 400;
    return NextResponse.json({ ok: false, error: message.includes("E11000") ? "Referral already exists for this marketing employee." : message }, { status });
  }
}
