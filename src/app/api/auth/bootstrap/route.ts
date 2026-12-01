import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { hash } from "bcryptjs";
import { connectToDatabase } from "@/lib/db";
import User from "@/models/User";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request, expected: string) {
  const header = request.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice(7) : "";
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  return left.length > 0 && left.length === right.length && timingSafeEqual(left, right);
}

function configuration() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.SUPER_ADMIN_NAME?.trim();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const token = process.env.SUPER_ADMIN_BOOTSTRAP_TOKEN;
  if (!email || !name || !password || password.length < 8 || !token) return null;
  return { email, name, password, token };
}

/**
 * Temporary, bearer-token protected initial-admin setup and diagnosis.
 * Remove all SUPER_ADMIN_* variables and redeploy immediately after use.
 */
export async function GET(request: Request) {
  const config = configuration();
  if (!config) return NextResponse.json({ code: "BOOTSTRAP_NOT_CONFIGURED" }, { status: 503 });
  if (!authorized(request, config.token)) return NextResponse.json({ code: "UNAUTHORIZED" }, { status: 401 });
  try {
    await connectToDatabase();
    const account = await User.findOne({ email: config.email }).select("email role status").lean();
    const superAdminCount = await User.countDocuments({ role: "SUPER_ADMIN" });
    return NextResponse.json({
      database: "connected",
      configuredEmail: config.email,
      accountFound: Boolean(account),
      accountRole: account?.role ?? null,
      accountStatus: account?.status ?? null,
      superAdminCount,
      setupAllowed: superAdminCount === 0 || account?.role === "SUPER_ADMIN"
    });
  } catch (error) {
    console.error("[auth/bootstrap:diagnostic]", error instanceof Error ? error.message : "unknown_error");
    return NextResponse.json({ code: "DATABASE_UNAVAILABLE" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const config = configuration();
  if (!config) return NextResponse.json({ error: "Set SUPER_ADMIN_NAME, SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD (8+ characters), and SUPER_ADMIN_BOOTSTRAP_TOKEN in the deployment environment.", code: "BOOTSTRAP_NOT_CONFIGURED" }, { status: 503 });
  if (!authorized(request, config.token)) return NextResponse.json({ error: "Bootstrap authorization failed. Check the bearer token.", code: "UNAUTHORIZED" }, { status: 401 });

  try {
    await connectToDatabase();
    const existingAdmin = await User.findOne({ role: "SUPER_ADMIN" }).select("email").lean();
    const target = await User.findOne({ email: config.email }).select("_id email role").lean();

    // Never overwrite a different administrator. Re-running is allowed only
    // for the configured administrator so a failed first setup can be repaired.
    if (existingAdmin && existingAdmin.email !== config.email) {
      return NextResponse.json({ error: "A different Super Admin already exists. Contact the database owner; this endpoint will not replace that account.", code: "OTHER_SUPER_ADMIN_EXISTS" }, { status: 409 });
    }

    const passwordHash = await hash(config.password, 12);
    if (target) {
      await User.updateOne(
        { _id: target._id },
        {
          $set: {
            name: config.name,
            email: config.email,
            passwordHash,
            role: "SUPER_ADMIN",
            status: "ACTIVE",
            permissions: []
          },
          $inc: { sessionVersion: 1 }
        },
        { runValidators: true }
      );
    } else {
      await User.create({
        name: config.name,
        email: config.email,
        passwordHash,
        role: "SUPER_ADMIN",
        status: "ACTIVE",
        permissions: [],
        sessionVersion: 1
      });
    }

    return NextResponse.json({
      ok: true,
      action: target ? "administrator_repaired" : "administrator_created",
      email: config.email,
      message: "Super Admin is active and password hash has been refreshed. Remove all SUPER_ADMIN_* environment variables and redeploy immediately."
    }, { status: target ? 200 : 201 });
  } catch (error) {
    console.error("[auth/bootstrap]", error instanceof Error ? error.message : "unknown_error");
    return NextResponse.json({ error: "Setup failed. Check database connectivity, the email's unique index, and MongoDB permissions.", code: "BOOTSTRAP_FAILED" }, { status: 503 });
  }
}
