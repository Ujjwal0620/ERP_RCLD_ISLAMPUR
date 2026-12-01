"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, LoaderCircle } from "lucide-react";
import { uploadStudentPhoto } from "@/lib/student-upload";

type Props = { studentId: string; name: string; photoUrl: string; photoVersion?: number; compact?: boolean };

export default function StudentPhotoUploader({ studentId, name, photoUrl, photoVersion = 0, compact = false }: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState(photoUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { setPreview(photoUrl); }, [photoUrl, photoVersion]);

  async function upload(file: File) {
    setError("");
    setBusy(true);
    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    try {
      const url = await uploadStudentPhoto(file, "photo", studentId);
      const response = await fetch(`/api/students/${encodeURIComponent(studentId)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ photoUrl: url, hasPhoto: true, photoVersion: Date.now() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save the photo.");
      setPreview(url);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save the photo.");
      setPreview(photoUrl);
    } finally {
      setBusy(false);
      URL.revokeObjectURL(objectUrl);
    }
  }

  return <div className={"student-photo-uploader" + (compact ? " compact" : "")}>
    <div className="profile-avatar photo-upload-avatar">
      {preview ? <img src={preview} alt={name} className="profile-photo" /> : <Camera size={compact ? 24 : 28} />}
      {busy && <span className="photo-upload-busy"><LoaderCircle className="spin" size={22} /></span>}
    </div>
    <label className="secondary-action photo-upload-label">
      {busy ? "Saving photo…" : preview ? "Change photo" : "Upload photo"}
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={event => {
        const file = event.target.files?.[0];
        if (file) void upload(file);
        event.target.value = "";
      }} />
    </label>
    <small className="photo-upload-hint">JPG, PNG or WebP up to 5 MB. Updates the profile, ID card and issue register immediately.</small>
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
