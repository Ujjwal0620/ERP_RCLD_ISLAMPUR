import { NextResponse } from "next/server";
import { z } from "zod";
import { compare, hash } from "bcryptjs";
import { connectToDatabase } from "@/lib/db";
import { requireUser, createSession } from "@/lib/auth";
import User from "@/models/User";

export const runtime = "nodejs";
const schema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8).max(200),
});

export async function POST(request: Request) {
  try {
    const session = await requireUser();
    const body = schema.safeParse(await request.json().catch(() => ({})));
    if (!body.success) return NextResponse.json({ error: "Current password and a new password (min 8 chars) are required." }, { status: 400 });
    await connectToDatabase();
    const user = await User.findById(session.id).select("+passwordHash role sessionVersion tokenVersion employeeId name status isActive");
    if (!user || user.status !== "ACTIVE" || (user as { isActive?: boolean }).isActive === false) {
      return NextResponse.json({ error: "Account not found or inactive." }, { status: 401 });
    }
    const ok = await compare(body.data.currentPassword, user.passwordHash);
    if (!ok) return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
    const same = await compare(body.data.newPassword, user.passwordHash);
    if (same) return NextResponse.json({ error: "New password must be different from the current password." }, { status: 400 });

    const nextTokenVersion = (typeof (user as { tokenVersion?: number }).tokenVersion === "number" ? (user as { tokenVersion?: number }).tokenVersion as number : (user.sessionVersion || 0)) + 1;
    user.passwordHash = await hash(body.data.newPassword, 12);
    (user as { tokenVersion?: number }).tokenVersion = nextTokenVersion;
    user.sessionVersion = nextTokenVersion;
    (user as { mustChangePassword?: boolean }).mustChangePassword = false;
    await user.save();

    await createSession({
      id: String(user._id),
      role: String(user.role),
      sessionVersion: nextTokenVersion,
      tokenVersion: nextTokenVersion,
      employeeId: (user as { employeeId?: unknown }).employeeId ? String((user as { employeeId?: unknown }).employeeId) : "",
      name: user.name,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    return NextResponse.json({ error: "Unable to change password." }, { status: 500 });
  }
}
