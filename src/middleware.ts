import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

const COOKIE = "rcld_session";

type SessionPayload = { role?: string; sv?: number; sub?: string; eid?: string };

async function readSession(request: NextRequest): Promise<SessionPayload | null> {
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const secret = process.env.AUTH_SECRET;
    if (!secret || secret.length < 32) return null;
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      issuer: "rcld-islampur-erp",
      audience: "rcld-staff",
      algorithms: ["HS256"],
    });
    return payload as SessionPayload;
  } catch {
    return null;
  }
}

function normalizeRole(role: unknown) {
  const r = String(role || "").trim().toUpperCase();
  if (r === "SUPER_ADMIN" || r === "SUPERADMIN") return "SUPER_ADMIN";
  if (r === "OFFICE_ADMIN" || r === "ADMIN" || r === "OFFICE-ADMIN") return "OFFICE_ADMIN";
  return "EMPLOYEE";
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = await readSession(request);
  const isEmployeeArea = pathname.startsWith("/employee");
  const isDashboardArea = pathname.startsWith("/dashboard") || pathname.startsWith("/students");

  if (!session) {
    const loginPath = isEmployeeArea ? "/employee/login" : "/login";
    const url = new URL(loginPath, request.url);
    url.searchParams.set("next", pathname);
    const res = NextResponse.redirect(url);
    res.cookies.delete(COOKIE);
    return res;
  }

  const role = normalizeRole(session.role);

  // Employees use /employee portal by default. Block sensitive admin areas always.
  if (role === "EMPLOYEE" && isDashboardArea) {
    if (
      pathname === "/dashboard" ||
      pathname === "/dashboard/" ||
      pathname.startsWith("/dashboard/access-control") ||
      pathname.startsWith("/dashboard/settings")
    ) {
      return NextResponse.redirect(new URL("/employee", request.url));
    }
    // Allow other dashboard routes only as granted-module deep links; server/page/API guards enforce.
  }

  // Admins visiting employee login page can go to dashboard.
  if ((role === "SUPER_ADMIN" || role === "OFFICE_ADMIN") && pathname === "/employee/login") {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return NextResponse.next();
}

export const config = { matcher: ["/dashboard", "/dashboard/:path*", "/students", "/students/:path*", "/employee", "/employee/:path*"] };
