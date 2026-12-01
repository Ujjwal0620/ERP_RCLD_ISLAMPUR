import { NextResponse } from "next/server";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { requireUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";

export const runtime = "nodejs";

const extensions = [".jpg", ".jpeg", ".png", ".webp"];
const types: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

export async function GET(_request: Request, { params }: { params: Promise<{ registrationNo: string }> }) {
  try {
    await requireUser();
    const { registrationNo: raw } = await params;
    let code = raw;
    try { code = decodeURIComponent(raw); } catch { return NextResponse.json({ error: "Invalid registration number." }, { status: 400 }); }
    code = code.trim().replace(/\s+/g, "").toUpperCase();
    if (!code || code.includes("..") || code.includes("/") || code.includes("\\") || code.includes("\0")) return NextResponse.json({ error: "Invalid registration number." }, { status: 400 });

    await connectToDatabase();
    const identifier = await StudentIdentifier.findOne({ normalizedCode: code }).select("studentId").lean();
    if (!identifier) return NextResponse.json({ error: "Student photo not found." }, { status: 404 });
    const student = await Student.findById(identifier.studentId).select("photoUrl studentNumber").lean();
    if (!student || student.photoUrl) return NextResponse.json({ error: "Student photo not found." }, { status: 404 });

    const root = path.resolve(process.cwd(), "public", "assets", "studentphotos");
    const bases = [...new Set([code, String(student.studentNumber || "").replace(/\s+/g, "").toUpperCase()].filter(Boolean))];
    for (const base of bases) {
      for (const prefix of [base, `photo_${base}`, `${base}_photo`]) {
        if (prefix.includes("..") || prefix.includes("/") || prefix.includes("\\")) continue;
        for (const extension of extensions) {
          const filePath = path.resolve(root, prefix + extension);
          if (!filePath.startsWith(root + path.sep)) continue;
          try {
            const info = await stat(filePath);
            if (!info.isFile()) continue;
            const buffer = await readFile(filePath);
            return new NextResponse(new Uint8Array(buffer), { headers: { "Content-Type": types[extension], "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
          } catch {}
        }
      }
    }
    return NextResponse.json({ error: "Student photo not found." }, { status: 404 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: message === "UNAUTHENTICATED" ? "Authentication required." : "Unable to load the student photo." }, { status: message === "UNAUTHENTICATED" ? 401 : 500 });
  }
}
