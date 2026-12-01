import { writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { requirePermission } from "@/lib/auth";
import { buildStudentQuality, normalizeStCode } from "@/lib/import/canonical";
import { extractStCodeFromFilename } from "@/lib/import/photo-name";
import IdCardIssue from "@/models/IdCardIssue";
import Student from "@/models/Student";

export const runtime = "nodejs";
export const maxDuration = 300;

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

type Result = {
  filename: string;
  status: "MATCHED" | "UNMATCHED" | "FAILED";
  stCode: string | null;
  photoUrl: string | null;
  message: string;
};

async function storePhoto(stCode: string, input: Buffer): Promise<string> {
  const optimized = await sharp(input).rotate().resize(600, 600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (cloudName && apiKey && apiSecret) {
    const { v2: cloudinary } = await import("cloudinary");
    cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
    const uploaded = await cloudinary.uploader.upload(`data:image/webp;base64,${optimized.toString("base64")}`, {
      public_id: `rcld/students/${stCode}`,
      folder: "",
      overwrite: true,
      invalidate: true,
      resource_type: "image"
    });
    return String(uploaded.secure_url).split("?")[0];
  }
  const target = path.join(process.cwd(), "public", "uploads", "students", `${stCode}.webp`);
  await writeFile(target, optimized);
  return `/uploads/students/${stCode}.webp`;
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.update");
    const formData = await request.formData();
    const files = formData.getAll("files").filter((item): item is File => typeof item !== "string");
    if (!files.length || files.length > 20) return NextResponse.json({ ok: false, error: "Provide 1 to 20 files per batch" }, { status: 400 });

    const candidateCodes = await Student.find({ stCode: { $ne: "" } }).select("stCode").lean();
    const knownCodes = new Set(candidateCodes.map((student) => normalizeStCode(student.stCode)));
    const results: Result[] = [];

    for (const file of files) {
      const filename = file.name || "photo";
      const stCode = extractStCodeFromFilename(filename, knownCodes);
      if (!stCode) {
        results.push({ filename, status: "UNMATCHED", stCode: null, photoUrl: null, message: "No matching student registration number found" });
        continue;
      }
      if (!ALLOWED.has(file.type) || file.size > 10 * 1024 * 1024) {
        results.push({ filename, status: "FAILED", stCode, photoUrl: null, message: "Invalid image type or size" });
        continue;
      }
      try {
        const buffer = Buffer.from(await file.arrayBuffer());
        const baseUrl = await storePhoto(stCode, buffer);
        const version = Date.now();
        const studentQuery = { $or: [{ stCode }, { normalizedStCode: stCode }, { studentNumber: stCode }] };
        const student = await Student.findOne(studentQuery);
        if (!student) {
          results.push({ filename, status: "UNMATCHED", stCode, photoUrl: null, message: "Student not found" });
          continue;
        }
        const quality = buildStudentQuality({
          dob: student.dob ?? null,
          fatherName: student.fatherName ?? null,
          address: student.address ?? null,
          primaryPhone: student.primaryPhone || student.studentMobile || null,
          qualification: student.qualification ?? null,
          formNo: student.formNo ?? null,
          gender: student.gender || null,
          photoUrl: baseUrl,
          hasPhoto: true,
          feePaymentsCount: Number(student.feePaymentsCount ?? 0),
          dataIssues: Array.isArray(student.dataIssues) ? student.dataIssues.filter((issue) => issue !== "NO_FEES_MAPPED") : []
        });
        const photoUrl = `${baseUrl}?v=${version}`;
        await Student.updateOne(
          studentQuery,
          {
            $set: {
              photoUrl,
              photoPublicId: baseUrl.includes("cloudinary") ? `rcld/students/${stCode}` : "",
              photoVersion: version,
              hasPhoto: true,
              missingFields: quality.missingFields,
              dataIssues: quality.dataIssues,
              isProfileComplete: quality.isProfileComplete,
              dataStatus: quality.isProfileComplete ? "COMPLETE" : "INCOMPLETE",
              updatedBy: actor.id
            }
          }
        );
        await IdCardIssue.updateMany({ studentId: student._id }, { $set: { photoUrl } });
        results.push({ filename, status: "MATCHED", stCode, photoUrl, message: "Photo linked to student profile" });
      } catch (error) {
        results.push({ filename, status: "FAILED", stCode, photoUrl: null, message: error instanceof Error ? error.message : "PHOTO_PROCESSING_FAILED" });
      }
    }

    const summary = {
      total: results.length,
      matched: results.filter((result) => result.status === "MATCHED").length,
      unmatched: results.filter((result) => result.status === "UNMATCHED").length,
      failed: results.filter((result) => result.status === "FAILED").length
    };
    return NextResponse.json({ ok: true, summary, results });
  } catch (error) {
    const message = error instanceof Error ? error.message : "PHOTO_UPLOAD_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
