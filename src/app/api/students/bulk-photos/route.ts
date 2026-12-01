import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { v2 as cloudinary } from "cloudinary";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { getEnv } from "@/lib/env";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import IdCardIssue from "@/models/IdCardIssue";

export const runtime = "nodejs";
export const maxDuration = 60;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_FILES = 100;
const normalizeCode = (value: string) => value.trim().replace(/\s+/g, "").toUpperCase();
function uploadImage(buffer: Buffer, publicId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    cloudinary.uploader.upload_stream({
      folder: "rcld/students",
      public_id: publicId,
      resource_type: "image",
      overwrite: true,
      invalidate: true,
      transformation: [{ width: 1200, height: 1200, crop: "limit" }]
    }, (error, result) => {
      if (error || !result?.secure_url) return reject(error ?? new Error("Image storage failed."));
      resolve(result.secure_url);
    }).end(buffer);
  });
}
export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.update");
    const env = getEnv();
    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
      return NextResponse.json({ error: "Student photo storage is not configured. Add the Cloudinary credentials in the deployment environment." }, { status: 503 });
    }
    cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET, secure: true });
    const form = await request.formData();
    const files = form.getAll("files").filter((item): item is File => item instanceof File);
    if (!files.length || files.length > MAX_FILES) return NextResponse.json({ error: `Select between 1 and ${MAX_FILES} images per upload.` }, { status: 400 });
    await connectToDatabase();
    const results: Array<{ filename: string; code: string; status: "MATCHED" | "UNMATCHED" | "ERROR"; studentName?: string; message?: string }> = [];
    for (const file of files) {
      const code = normalizeCode(file.name.replace(/\.[^.]+$/, ""));
      if (!code || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > MAX_FILE_BYTES) {
        results.push({ filename: file.name, code, status: "ERROR", message: "Use JPG, PNG or WebP images up to 2 MB. The filename must be the student's code." });
        continue;
      }
      try {
        const identifiers = await StudentIdentifier.find({ normalizedCode: code }).select("studentId").limit(2).lean();
        if (identifiers.length !== 1) {
          results.push({ filename: file.name, code, status: "UNMATCHED", message: identifiers.length ? "More than one matching identifier was found; no photo was changed." : "No student has this registration/student code." });
          continue;
        }
        const student = await Student.findById(identifiers[0].studentId).select("fullName").lean();
        if (!student) {
          results.push({ filename: file.name, code, status: "UNMATCHED", message: "The linked student record no longer exists." });
          continue;
        }
        const buffer = Buffer.from(await file.arrayBuffer());
        const photoUrl = await uploadImage(buffer, code);
        const photoVersion = Date.now();
        await Student.updateOne({ _id: identifiers[0].studentId }, { $set: { photoUrl, photoPublicId: code, photoVersion, hasPhoto: true, updatedBy: new mongoose.Types.ObjectId(actor.id) } });
        await IdCardIssue.updateOne({ studentId: identifiers[0].studentId }, { $set: { photoUrl: `${photoUrl}?v=${photoVersion}`, photoVersion } });
        results.push({ filename: file.name, code, status: "MATCHED", studentName: student.fullName, message: `Saved as ${code} · linked to profile and ID card.` });
      } catch {
        results.push({ filename: file.name, code, status: "ERROR", message: "The image could not be stored. Retry this file." });
      }
    }
    return NextResponse.json({
      success: true,
      summary: { total: results.length, matched: results.filter(x => x.status === "MATCHED").length, unmatched: results.filter(x => x.status === "UNMATCHED").length, errors: results.filter(x => x.status === "ERROR").length },
      results
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to update student records." }, { status: 403 });
    console.error("[students/bulk-photos]", message);
    return NextResponse.json({ error: "Bulk photo upload failed." }, { status: 500 });
  }
}
