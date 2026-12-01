export function studentPhotoUrl(student: {
  photoUrl?: string | null;
  photoPublicId?: string | null;
  normalizedStCode?: string | null;
  regnNo?: string | null;
  studentNumber?: string | null;
  photoVersion?: number | string | null;
}, fallbackCode?: string | null) {
  const version = student.photoVersion === null || student.photoVersion === undefined || student.photoVersion === "" ? "" : String(student.photoVersion);
  const withVersion = (url: string) => version ? `${url}${url.includes("?") ? "&" : "?"}v=${encodeURIComponent(version)}` : url;
  if (student.photoUrl) return withVersion(student.photoUrl);
  const publicId = student.photoPublicId || fallbackCode || student.normalizedStCode || student.regnNo || student.studentNumber;
  if (!publicId) return "";
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloud) return "";
  const path = publicId
    .trim()
    .split("/")
    .map(part => encodeURIComponent(part.replace(/\s+/g, "").toUpperCase()))
    .join("/");
  return withVersion(`https://res.cloudinary.com/${encodeURIComponent(cloud)}/image/upload/rcld/students/${path}`);
}
