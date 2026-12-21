import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import {
  DEFAULT_LATE_FINE_AMOUNT_PER_MONTH,
  DEFAULT_LATE_FINE_CUTOFF_DAY,
  OTHER_FEE_HEADS,
  normalizeFeeSettings,
} from "@/lib/fees/fee-ledger";
import FeeSettings from "@/models/FeeSettings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

async function loadSettings() {
  const existing = await FeeSettings.findOne({ key: "default" }).lean();
  if (existing) return existing;
  const created = await FeeSettings.findOneAndUpdate(
    { key: "default" },
    {
      $setOnInsert: {
        key: "default",
        lateFineAmountPerMonth: DEFAULT_LATE_FINE_AMOUNT_PER_MONTH,
        lateFineCutoffDay: DEFAULT_LATE_FINE_CUTOFF_DAY,
        otherFeeHeads: OTHER_FEE_HEADS.map((head, index) => ({
          key: head.key,
          label: head.label,
          active: true,
          order: index + 1,
        })),
      },
    },
    { new: true, upsert: true },
  ).lean();
  return created;
}

export async function GET() {
  try {
    await requirePermission("students.read");
    await connectToDatabase();
    const settings = await loadSettings();
    return NextResponse.json({ ok: true, settings: normalizeFeeSettings(settings) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "FEE_SETTINGS_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function PATCH(request: Request) {
  try {
    await requirePermission("settings.update");
    await connectToDatabase();
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const amount = Number(body.lateFineAmountPerMonth);
    const cutoff = Math.floor(Number(body.lateFineCutoffDay));
    if (!Number.isFinite(amount) || amount < 0) {
      return NextResponse.json({ ok: false, error: "INVALID_LATE_FINE_AMOUNT" }, { status: 400 });
    }
    if (!Number.isFinite(cutoff) || cutoff < 1 || cutoff > 31) {
      return NextResponse.json({ ok: false, error: "INVALID_CUTOFF_DAY" }, { status: 400 });
    }
    await loadSettings();
    const settings = await FeeSettings.findOneAndUpdate(
      { key: "default" },
      {
        $set: {
          lateFineAmountPerMonth: Math.round(amount * 100) / 100,
          lateFineCutoffDay: cutoff,
        },
      },
      { new: true },
    ).lean();
    return NextResponse.json({ ok: true, settings: normalizeFeeSettings(settings) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "FEE_SETTINGS_SAVE_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
