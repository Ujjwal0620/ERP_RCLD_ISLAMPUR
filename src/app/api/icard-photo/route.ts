import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

function badRequest(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: Request) {
  try {
    await requireUser();
    const raw = new URL(request.url).searchParams.get("url") || "";
    if (!raw) return badRequest("A photo URL is required.");

    if (raw.startsWith("/")) {
      if (raw.startsWith("//") || raw.includes("..") || raw.includes("\\") || raw.includes("\0")) return badRequest("Invalid local photo path.");
      const root = path.resolve(process.cwd(), "public");
      const filePath = path.resolve(root, "." + raw);
      if (!filePath.startsWith(root + path.sep)) return badRequest("Invalid local photo path.");
      const buffer = await readFile(filePath);
      const extension = path.extname(filePath).toLowerCase();
      const type = extension === ".png" ? "image/png" : extension === ".webp" ? "image/webp" : "image/jpeg";
      return new NextResponse(new Uint8Array(buffer), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff" } });
    }

    let target: URL;
    try { target = new URL(raw); } catch { return badRequest("Invalid photo URL."); }
    if (!/^https?:$/.test(target.protocol)) return badRequest("Only HTTP image URLs are allowed.");
    const host = target.hostname.toLowerCase();
    if (host !== "res.cloudinary.com" && !host.endsWith(".cloudinary.com")) return badRequest("This image host is not allowed.", 403);

    const response = await fetch(target, { signal: AbortSignal.timeout(10000), cache: "no-store" });
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok || !contentType.startsWith("image/")) return badRequest("The photo could not be loaded.", 502);
    const buffer = Buffer.from(await response.arrayBuffer());
    return new NextResponse(new Uint8Array(buffer), { headers: { "Content-Type": contentType, "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return badRequest("Authentication required.", 401);
    return badRequest("Unable to load the student photo.", 502);
  }
}
