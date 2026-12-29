/**
 * Edge-safe JWT verification for middleware.
 *
 * IMPORTANT: This file must remain free of Node-only imports (`jose`, `bcryptjs`,
 * `mongoose`, `node:*`) so Next.js middleware stays Edge-compatible.
 */

export const SESSION_COOKIE = "rcld_session";

export type EdgeSessionPayload = {
  sub: string;
  role: string;
  sv: number;
  eid: string;
  name: string;
};

function normalizeRole(role: unknown) {
  const r = String(role || "").trim().toUpperCase();
  if (r === "SUPER_ADMIN" || r === "SUPERADMIN") return "SUPER_ADMIN";
  if (r === "OFFICE_ADMIN" || r === "ADMIN" || r === "OFFICE-ADMIN") return "OFFICE_ADMIN";
  return "EMPLOYEE";
}

function base64UrlToBytes(input: string): Uint8Array {
  const base64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodePart<T>(part: string): T | null {
  try {
    const bytes = base64UrlToBytes(part);
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
}

export async function verifySessionTokenEdge(token: string): Promise<EdgeSessionPayload | null> {
  try {
    const secret = process.env.AUTH_SECRET;
    if (!secret || secret.length < 32) return null;

    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [headerPart, payloadPart, signaturePart] = parts;
    if (!headerPart || !payloadPart || !signaturePart) return null;

    const header = decodePart<{ alg?: string; typ?: string }>(headerPart);
    if (!header || header.alg !== "HS256") return null;

    const key = await importHmacKey(secret);
    const data = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
    const signature = base64UrlToBytes(signaturePart);
    const signatureBuf = new ArrayBuffer(signature.byteLength);
    new Uint8Array(signatureBuf).set(signature);
    const ok = await crypto.subtle.verify("HMAC", key, signatureBuf, data);
    if (!ok) return null;

    const payload = decodePart<Record<string, unknown>>(payloadPart);
    if (!payload) return null;

    // Validate expected claims (match Node-side verifySessionToken/createSession).
    const iss = String(payload.iss || "");
    const aud = String(payload.aud || "");
    if (iss !== "rcld-islampur-erp") return null;
    // jose audience can be string/array; we issue string.
    if (aud !== "rcld-staff") return null;

    const sub = String(payload.sub || "");
    const role = normalizeRole(payload.role);
    const sv = typeof payload.sv === "number" ? payload.sv : Number(payload.sv);
    const exp = typeof payload.exp === "number" ? payload.exp : Number(payload.exp);

    if (!sub) return null;
    if (!Number.isFinite(sv)) return null;
    if (!Number.isFinite(exp)) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (exp <= nowSec) return null;
    const nbf = payload.nbf === undefined ? null : Number(payload.nbf);
    if (nbf !== null && Number.isFinite(nbf) && nbf > nowSec) return null;

    // Optional sanity: ensure role is one of ours after normalization.
    if (!["SUPER_ADMIN", "OFFICE_ADMIN", "EMPLOYEE"].includes(role)) return null;

    return {
      sub,
      role,
      sv,
      eid: typeof payload.eid === "string" ? payload.eid : "",
      name: typeof payload.name === "string" ? payload.name : "",
    };
  } catch {
    return null;
  }
}
