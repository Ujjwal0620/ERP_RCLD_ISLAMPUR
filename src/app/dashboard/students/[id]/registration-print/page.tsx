import { notFound, redirect } from "next/navigation";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { studentPhotoUrl } from "@/lib/student-photo";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";
import { RegistrationPrintPageView, type RegistrationPrintStudent } from "@/components/students/StudentRegistrationFormPrint";

export const dynamic = "force-dynamic";

export default async function RegistrationPrintPage({ params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission("students.read");
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") redirect("/login");
    return <p>Access restricted.</p>;
  }

  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) notFound();
  await connectToDatabase();

  const student = await Student.findById(id).lean();
  if (!student) notFound();

  const [identifier, enrollment] = await Promise.all([
    StudentIdentifier.findOne({ studentId: student._id, isPrimary: true }).sort({ createdAt: 1 }).lean(),
    Enrollment.findOne({ studentId: student._id, status: "ACTIVE" }).sort({ createdAt: -1 }).lean()
  ]);

  const printStudent = JSON.parse(JSON.stringify(student)) as RegistrationPrintStudent;
  const printEnrollment = enrollment ? JSON.parse(JSON.stringify(enrollment)) : null;
  const photoUrl = studentPhotoUrl(student as Record<string, unknown>, identifier?.code);

  return (
    <RegistrationPrintPageView
      studentId={id}
      student={printStudent}
      enrollment={printEnrollment}
      identifierCode={identifier?.code || ""}
      photoUrl={photoUrl}
    />
  );
}
