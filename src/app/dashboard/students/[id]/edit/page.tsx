import { notFound, redirect } from "next/navigation";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { studentPhotoUrl } from "@/lib/student-photo";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";
import StudentEditPanel from "@/components/students/profile/StudentEditPanel";

export const dynamic = "force-dynamic";

export default async function EditStudentPage({ params }: { params: Promise<{ id: string }> }) {
  try { await requirePermission("students.update"); }
  catch (error) { if (error instanceof Error && error.message === "UNAUTHENTICATED") redirect("/login"); return <div className="notice-panel"><b>Access restricted</b><p>You do not have permission to edit student records.</p></div>; }
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) notFound();
  await connectToDatabase();
  const raw = await Student.findById(id).lean();
  if (!raw) notFound();
  const [identifier, enrollment] = await Promise.all([
    StudentIdentifier.findOne({ studentId: raw._id, isPrimary: true }).sort({ createdAt: 1 }).lean(),
    Enrollment.findOne({ studentId: raw._id, status: "ACTIVE" }).sort({ createdAt: -1 }).lean()
  ]);
  const photoUrl = studentPhotoUrl(raw as Record<string, unknown>, identifier?.code);
  return <section>
    <div className="page-heading"><div><span className="eyebrow">STUDENT 360 / EDIT</span><h1>Edit Student Profile</h1><p>All registration fields, address details, qualifications and enclosures.</p></div></div>
    <StudentEditPanel
      studentId={id}
      student={JSON.parse(JSON.stringify(raw))}
      enrollment={enrollment ? JSON.parse(JSON.stringify(enrollment)) : null}
      photoUrl={photoUrl}
      photoVersion={Number((raw as Record<string, unknown>).photoVersion || 0)}
    />
  </section>;
}
