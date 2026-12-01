export type StudentUploadPurpose = "photo" | "signature";

export async function uploadStudentPhoto(file: File, purpose: StudentUploadPurpose, studentId?: string) {
  const body = new FormData();
  body.append("file", file);
  body.append("purpose", purpose);
  if (studentId) body.append("studentId", studentId);
  const response = await fetch("/api/uploads/student-photo", { method: "POST", body });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "The image could not be uploaded.");
  return String(data.url || "");
}
