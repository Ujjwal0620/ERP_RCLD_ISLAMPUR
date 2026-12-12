import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Referral from "@/models/Referral";
import Employee from "@/models/Employee";
import Student from "@/models/Student";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };
const normName = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ");

async function findReferral(id: string) {
  if (!mongoose.isValidObjectId(id)) return null;
  return Referral.findById(id);
}

export async function GET(_req: Request, { params }: Ctx) {
  try {
    await requirePermission("students.read");
    await connectToDatabase();
    const { id } = await params;
    const referral = await findReferral(id);
    if (!referral) return NextResponse.json({ ok: false, error: "Referral not found." }, { status: 404 });
    const studentCount = await Student.countDocuments({ $or: [{ referralId: String(referral._id) }, { referralName: referral.name }] });
    return NextResponse.json({ ok: true, referral: { id: String(referral._id), name: referral.name, marketingEmployeeId: referral.marketingEmployeeId, marketingEmployeeName: referral.marketingEmployeeName, phone: referral.phone, status: referral.status, notes: referral.notes, studentCount } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "REFERRAL_LOAD_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

async function update(req: Request, { params }: Ctx) {
  try {
    const actor = await requirePermission("students.update");
    await connectToDatabase();
    const { id } = await params;
    const referral = await findReferral(id);
    if (!referral) return NextResponse.json({ ok: false, error: "Referral not found." }, { status: 404 });
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;

    if (body.name !== undefined) {
      const name = normName(body.name);
      if (!name) return NextResponse.json({ ok: false, error: "Referral name is required." }, { status: 400 });
      referral.name = name;
      referral.normalizedName = name.toLowerCase();
    }
    if (body.phone !== undefined) referral.phone = String(body.phone ?? "").trim();
    if (body.notes !== undefined) referral.notes = String(body.notes ?? "").trim();
    if (body.status !== undefined) referral.status = String(body.status) === "Inactive" ? "Inactive" : "Active";

    if (body.marketingEmployeeId !== undefined) {
      const marketingEmployeeId = String(body.marketingEmployeeId || "").trim();
      if (!marketingEmployeeId) return NextResponse.json({ ok: false, error: "Marketing employee is required." }, { status: 400 });
      const employee = mongoose.isValidObjectId(marketingEmployeeId)
        ? await Employee.findById(marketingEmployeeId).lean()
        : await Employee.findOne({ employeeId: marketingEmployeeId.toUpperCase() }).lean();
      if (!employee) return NextResponse.json({ ok: false, error: "Selected marketing employee was not found." }, { status: 400 });
      referral.marketingEmployeeId = String(employee._id);
      referral.marketingEmployeeObjectId = employee._id as never;
      referral.marketingEmployeeName = String((employee as { fullName?: string }).fullName || "");
    }

    const dup = await Referral.findOne({ _id: { $ne: referral._id }, marketingEmployeeId: referral.marketingEmployeeId, normalizedName: referral.normalizedName }).lean();
    if (dup) return NextResponse.json({ ok: false, error: "This referral already exists for the selected marketing employee." }, { status: 409 });

    referral.updatedBy = actor.id;
    await referral.save();

    // Keep denormalized student snapshots in sync (additive/safe field updates only).
    await Student.updateMany(
      { $or: [{ referralId: String(referral._id) }, { referralName: referral.name }] },
      { $set: { referralId: String(referral._id), referralName: referral.name, marketingEmployeeId: referral.marketingEmployeeId, marketingEmployeeName: referral.marketingEmployeeName, reference: referral.name } },
    ).catch(() => undefined);

    return NextResponse.json({ ok: true, referral: { id: String(referral._id), name: referral.name, marketingEmployeeId: referral.marketingEmployeeId, marketingEmployeeName: referral.marketingEmployeeName, phone: referral.phone, status: referral.status, notes: referral.notes } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "REFERRAL_UPDATE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.includes("E11000") ? 409 : 400;
    return NextResponse.json({ ok: false, error: message.includes("E11000") ? "Referral already exists for this marketing employee." : message }, { status });
  }
}

export async function PATCH(req: Request, ctx: Ctx) { return update(req, ctx); }
export async function PUT(req: Request, ctx: Ctx) { return update(req, ctx); }

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    await requirePermission("students.update");
    await connectToDatabase();
    const { id } = await params;
    const referral = await findReferral(id);
    if (!referral) return NextResponse.json({ ok: false, error: "Referral not found." }, { status: 404 });
    const linked = await Student.countDocuments({ $or: [{ referralId: String(referral._id) }, { referralName: referral.name }] });
    if (linked > 0) {
      return NextResponse.json({ ok: false, error: `Referral is linked to ${linked} student(s) and cannot be deleted. Mark it Inactive instead.` }, { status: 409 });
    }
    // Safe to delete only when no students reference it (no data loss).
    await Referral.deleteOne({ _id: referral._id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "REFERRAL_DELETE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
