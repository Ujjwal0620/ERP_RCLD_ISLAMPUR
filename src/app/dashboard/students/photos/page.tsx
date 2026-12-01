import { requirePermission } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ImagePlus } from "lucide-react";
import BulkStudentPhotoUpload from "@/components/students/BulkStudentPhotoUpload";
export default async function StudentPhotosPage() {
  try { await requirePermission("students.update"); }
  catch (error) { if (error instanceof Error && error.message === "UNAUTHENTICATED") redirect("/login"); return <div className="notice-panel"><b>Access restricted</b><p>You do not have permission to update student photos.</p></div>; }
  return <section>
    <div className="page-heading"><div><span className="eyebrow">STUDENT MANAGEMENT / PHOTO LIBRARY</span><h1>Bulk student photo upload</h1><p>Upload a folder or multiple photos and automatically link each image to the matching student code.</p></div><Link href="/dashboard/students" className="date-chip profile-back"><ArrowLeft size={14}/> Back to students</Link></div>
    <div className="welcome-banner"><div className="welcome-icon"><ImagePlus size={22}/></div><div><b>Exact filename matching</b><p>For example, 21634.jpeg is matched against the normalized student identifier 21634. Unmatched images are reported and never attached to a different student.</p></div></div>
    <BulkStudentPhotoUpload/>
  </section>;
}
