import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

const contentTypes: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png"
};

export async function GET(_request: Request, { params }: { params: Promise<{ filename: string }> }) {
  try {
    await requireUser();
    const { filename: raw } = await params;
    let filename = raw;
    try { filename = decodeURIComponent(raw); } catch { return NextResponse.json({ error: "Invalid template filename." }, { status: 400 }); }
    if (!filename || filename.includes("..") || filename.includes("/") || filename.includes("\\") || filename.includes("\0") || !/\.(jpe?g|png)$/i.test(filename)) {
      return NextResponse.json({ error: "Invalid template filename." }, { status: 400 });
    }
    const directory = path.resolve(process.cwd(), "public", "assets", "icardtemplates");
    const filePath = path.resolve(directory, filename);
    if (!filePath.startsWith(directory + path.sep)) return NextResponse.json({ error: "Invalid template filename." }, { status: 400 });
    const buffer = await readFile(filePath);
    const extension = path.extname(filename).toLowerCase();
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": contentTypes[extension] || "application/octet-stream",
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: message === "UNAUTHENTICATED" ? "Authentication required." : "Template image not found." }, { status: message === "UNAUTHENTICATED" ? 401 : 404 });
  }
}
