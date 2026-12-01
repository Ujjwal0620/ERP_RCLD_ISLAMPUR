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
const MAX_FILE_BYTES = 5 * 1024 * 1024;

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

const safePublicId = (value: string) => value.trim().replace(/\s+/g, "").toUpperCase().replace(/[^A-Z0-9/_-]/g, "") || "PHOTO";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission("students.update");
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Invalid student ID." }, { status: 400 });
    const env = getEnv();
    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
      return NextResponse.json({ error: "Student photo storage is not configured." }, { status: 503 });
    }
    let form: FormData;
    try { form = await request.formData(); } catch { return NextResponse.json({ error: "Upload the photo as multipart form data." }, { status: 400 }); }
    const file = form.get("photo");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose an image to upload." }, { status: 400 });
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return NextResponse.json({ error: "Use a JPG, PNG or WebP image." }, { status: 400 });
    if (file.size > MAX_FILE_BYTES) return NextResponse.json({ error: "The image must be 5 MB or smaller." }, { status: 400 });
    await connectToDatabase();
    const student = await Student.findById(id).select("fullName studentNumber").lean();
    if (!student) return NextResponse.json({ error: "Student not found." }, { status: 404 });
    const identifier = await StudentIdentifier.findOne({ studentId: new mongoose.Types.ObjectId(id), isPrimary: true }).sort({ createdAt: 1 }).lean();
    const publicId = safePublicId(identifier?.code || String(student.studentNumber || "") || id);
    cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET, secure: true });
    const uploadUrl = await uploadImage(Buffer.from(await file.arrayBuffer()), publicId);
    const photoVersion = Date.now();
    const photoUrl = `${uploadUrl}${uploadUrl.includes("?") ? "&" : "?"}v=${photoVersion}`;
    await Student.updateOne({ _id: id }, { $set: { photoUrl, photoPublicId: publicId, photoVersion, hasPhoto: true, updatedBy: new mongoose.Types.ObjectId(actor.id) } });
    await IdCardIssue.updateOne({ studentId: new mongoose.Types.ObjectId(id) }, { $set: { photoUrl, photoVersion } });
    return NextResponse.json({ photoUrl, photoVersion, photoPublicId: publicId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to update student records." }, { status: 403 });
    console.error("[students/photo]", message);
    return NextResponse.json({ error: "The photo could not be saved. Retry the upload." }, { status: 500 });
  }
}
