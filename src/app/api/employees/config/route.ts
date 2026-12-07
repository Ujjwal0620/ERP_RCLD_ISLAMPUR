import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import EmployeeConfig from "@/models/EmployeeConfig";
import { ensureEmployeeConfig, sanitizeEmployeeConfigPayload } from "@/lib/employee";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requirePermission("employees.read");
    await connectToDatabase();
    const config = await ensureEmployeeConfig();
    return NextResponse.json({ config });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to view employee settings." }, { status: 403 });
    return NextResponse.json({ error: "Unable to load employee settings." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const actor = await requirePermission("employees.manage");
    const body = await request.json().catch(() => ({}));
    const payload = sanitizeEmployeeConfigPayload(body);
    await connectToDatabase();
    const config = await EmployeeConfig.findOneAndUpdate(
      { key: "default" },
      { $set: { ...payload, updatedBy: actor.id } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
    return NextResponse.json({ ok: true, config });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "Only authorized admins can update employee settings." }, { status: 403 });
    return NextResponse.json({ error: "Unable to update employee settings." }, { status: 500 });
  }
}
