import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { requirePermission } from "@/lib/auth";
import { getEnv } from "@/lib/env";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_DOC_BYTES = 10 * 1024 * 1024;

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DOC_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

function safeName(value: string) {
  return value.trim().replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 120) || "document";
}

function uploadBuffer(buffer: Buffer, options: { folder: string; publicId: string; resourceType: "image" | "raw" }) {
  return new Promise<{ secure_url: string; public_id: string }>((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: options.folder,
          public_id: options.publicId,
          resource_type: options.resourceType,
          overwrite: false,
          ...(options.resourceType === "image" ? { transformation: [{ width: 1600, height: 1600, crop: "limit" }] } : {}),
        },
        (error, result) => {
          if (error || !result?.secure_url) return reject(error ?? new Error("Upload failed"));
          resolve({ secure_url: result.secure_url, public_id: result.public_id });
        },
      )
      .end(buffer);
  });
}

export async function POST(request: Request) {
  try {
    await requirePermission("employees.write");
    const form = await request.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: "Upload the file as multipart form data." }, { status: 400 });

    const purpose = cleanPurpose(String(form.get("purpose") || "document"));
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });

    const isImage = IMAGE_TYPES.has(file.type);
    const isDoc = DOC_TYPES.has(file.type);
    if (!isImage && !isDoc) {
      return NextResponse.json({ error: "Supported files: JPG, PNG, WEBP, PDF, DOC, DOCX." }, { status: 400 });
    }

    const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_DOC_BYTES;
    if (file.size > maxBytes) {
      return NextResponse.json({ error: `File is too large. Max ${maxBytes / (1024 * 1024)} MB.` }, { status: 400 });
    }

    const env = getEnv();
    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
      return NextResponse.json({ error: "Cloudinary is not configured. Add CLOUDINARY_* env vars to enable uploads." }, { status: 503 });
    }

    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });

    const buffer = Buffer.from(await file.arrayBuffer());
    const baseName = safeName(file.name || purpose);
    const publicId = `${purpose}-${Date.now()}-${randomUUID().slice(0, 8)}`;
    const folder = purpose === "profile-photo" ? "rcld/employees/photos" : "rcld/employees/documents";
    const resourceType = isImage ? "image" : "raw";

    const uploaded = await uploadBuffer(buffer, { folder, publicId, resourceType });
    return NextResponse.json({
      ok: true,
      file: {
        url: uploaded.secure_url,
        publicId: uploaded.public_id,
        fileName: baseName,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to upload employee files." }, { status: 403 });
    console.error("[employees/upload]", message);
    return NextResponse.json({ error: "Unable to upload file. Please retry." }, { status: 500 });
  }
}

function cleanPurpose(value: string) {
  const cleaned = value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || "document";
}
