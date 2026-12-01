import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { v2 as cloudinary } from "cloudinary";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { getEnv } from "@/lib/env";
import Student from "@/models/Student";
import StudentMaster from "@/models/StudentMaster";
import StudentIdentifier from "@/models/StudentIdentifier";
import IdCardIssue from "@/models/IdCardIssue";

export const runtime = "nodejs";
export const maxDuration = 60;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

function uploadImage(buffer: Buffer, publicId: string) {
  return new Promise<string>((resolve, reject) => {
    cloudinary.uploader.upload_stream({
      folder: "rcld/students",
      public_id: publicId,
      resource_type: "image",
      overwrite: true,
      invalidate: true,
      transformation: [{ width: 1400, height: 1400, crop: "limit" }]
    }, (error, result) => {
      if (error || !result?.secure_url) return reject(error ?? new Error("Image storage failed."));
      resolve(result.secure_url);
    }).end(buffer);
  });
}

const safePublicId = (value: string) => value.trim().replace(/\s+/g, "").toUpperCase().replace(/[^A-Z0-9/_-]/g, "") || "STUDENT";

export async function POST(request: Request) {
  try {
    let form: FormData;
    try { form = await request.formData(); } catch { return NextResponse.json({ error: "Upload the image as multipart form data." }, { status: 400 }); }
    const studentId = String(form.get("studentId") || "").trim();
    try {
      await requirePermission(studentId ? "students.update" : "students.create");
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
      return NextResponse.json({ error: "You do not have permission to upload images." }, { status: 403 });
    }
    const purpose = form.get("purpose") === "signature" ? "signature" : "photo";
    const file = form.get("file") || form.get("photo") || form.get("signature");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose an image to upload." }, { status: 400 });
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return NextResponse.json({ error: "Use a JPG, PNG or WebP image." }, { status: 400 });
    if (file.size > MAX_FILE_BYTES) return NextResponse.json({ error: "The image must be 5 MB or smaller." }, { status: 400 });

    const env = getEnv();
    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
      return NextResponse.json({ error: "Image storage is not configured." }, { status: 503 });
    }

    let code = `NEW-${purpose.toUpperCase()}-${randomUUID().slice(0, 8)}`;
    let objectId: mongoose.Types.ObjectId | null = null;
    if (studentId) {
      if (!mongoose.isValidObjectId(studentId)) return NextResponse.json({ error: "Invalid student ID." }, { status: 400 });
      await connectToDatabase();
      const student = await Student.findById(studentId).select("studentNumber masterId").lean();
      if (!student) return NextResponse.json({ error: "Student not found." }, { status: 404 });
      const identifier = await StudentIdentifier.findOne({ studentId: new mongoose.Types.ObjectId(studentId), isPrimary: true }).sort({ createdAt: 1 }).lean();
      code = identifier?.code || String(student.studentNumber || "") || studentId;
      objectId = new mongoose.Types.ObjectId(studentId);
    }
    const publicId = `${safePublicId(code)}${purpose === "signature" ? "_SIGNATURE" : ""}`;
    cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET, secure: true });
    const uploaded = await uploadImage(Buffer.from(await file.arrayBuffer()), publicId);
    const url = `${uploaded}${uploaded.includes("?") ? "&" : "?"}v=${Date.now()}`;

    if (objectId && purpose === "photo") {
      const photoVersion = Date.now();
      const linked = await Student.findById(objectId).select("masterId").lean();
      const masterId = linked?.masterId ? new mongoose.Types.ObjectId(String(linked.masterId)) : null;
      const masterFilter = masterId ? { $or: [{ studentId: objectId }, { _id: masterId }] } : { studentId: objectId };
      await StudentMaster.updateMany(masterFilter, { $set: { photoUrl: url, hasPhoto: true, photoVersion } });
      await IdCardIssue.updateOne({ studentId: objectId }, { $set: { photoUrl: url, photoVersion } });
    }

    return NextResponse.json({ url, publicId, purpose });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error("[uploads/student-photo]", message);
    return NextResponse.json({ error: "The image could not be uploaded. Retry the upload." }, { status: 500 });
  }
}
