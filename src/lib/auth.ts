import { SignJWT, jwtVerify } from "jose";
import { cache } from "react";
import { cookies } from "next/headers";
import { getEnv } from "@/lib/env";
import { connectToDatabase } from "@/lib/db";
import User from "@/models/User";

export const SESSION_COOKIE = "rcld_session";
const SESSION_TTL_SECONDS = 60 * 60 * 8;

function secretKey() {
  return new TextEncoder().encode(getEnv().AUTH_SECRET);
}

export async function createSession(user: { id: string; role: string; sessionVersion: number }) {
  const token = await new SignJWT({ role: user.role, sv: user.sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .setIssuer("rcld-islampur-erp")
    .setAudience("rcld-staff")
    .sign(secretKey());
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/", maxAge: SESSION_TTL_SECONDS
  });
}

export async function clearSession() {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
}

export async function verifySessionToken(token: string) {
  const { payload } = await jwtVerify(token, secretKey(), {
    issuer: "rcld-islampur-erp", audience: "rcld-staff", algorithms: ["HS256"]
  });
  if (!payload.sub || typeof payload.sv !== "number" || typeof payload.role !== "string") return null;
  return { userId: payload.sub, sessionVersion: payload.sv, role: payload.role };
}

// `cache` de-duplicates the session lookup inside one request. The dashboard
// layout and the page underneath both call this; without the cache that meant
// two identical User queries (and two JWT verifications) per navigation.
export const getCurrentUser = cache(async () => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const session = await verifySessionToken(token);
    if (!session) return null;
    await connectToDatabase();
    const user = await User.findById(session.userId).select("name email role status permissions sessionVersion").lean();
    if (!user || user.status !== "ACTIVE" || user.sessionVersion !== session.sessionVersion || user.role !== session.role) return null;
    return { id: String(user._id), name: user.name, email: user.email, role: user.role, permissions: user.permissions };
  } catch {
    return null;
  }
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  return user;
}

export async function requirePermission(permission: string) {
  const user = await requireUser();
  if (user.role !== "SUPER_ADMIN" && !user.permissions.includes(permission)) throw new Error("FORBIDDEN");
  return user;
}
