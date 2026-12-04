import { notFound, redirect } from "next/navigation";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { studentPhotoUrl } from "@/lib/student-photo";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";
import { RegistrationPrintPageView, type RegistrationPrintStudent } from "@/components/students/StudentRegistrationFormPrint";
import { firstStCode } from "@/lib/import/canonical";

async function findStudentByCode(code: string) {
  if (!code) return null;
  const pattern = new RegExp(`^${code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
  const direct = await Student.findOne({
    $or: [
      { stCode: pattern },
      { normalizedStCode: pattern },
      { studentNumber: pattern },
    ],
  }).lean();
  if (direct) return direct;
  const identifier = await StudentIdentifier.findOne({ code: pattern }).lean();
  if (!identifier?.studentId) return null;
  return Student.findById(identifier.studentId).lean();
}

export const dynamic = "force-dynamic";

export default async function RegistrationPrintPage({ params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission("students.read");
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") redirect("/login");
    return <p>Access restricted.</p>;
  }

  const { id } = await params;
  await connectToDatabase();

  // Accept either the Mongo id or the registration number so a shared profile
  // URL always prints the right form.
  const code = firstStCode(id);
  const student = mongoose.isValidObjectId(id)
    ? (await Student.findById(id).lean()) ?? (await findStudentByCode(code))
    : await findStudentByCode(code);
  if (!student) notFound();
  const studentId = String(student._id);

  const [identifier, enrollment] = await Promise.all([
    StudentIdentifier.findOne({ studentId: student._id, isPrimary: true }).sort({ createdAt: 1 }).lean(),
    Enrollment.findOne({ studentId: student._id, status: "ACTIVE" }).sort({ createdAt: -1 }).lean()
  ]);

  const printStudent = JSON.parse(JSON.stringify(student)) as RegistrationPrintStudent;
  const printEnrollment = enrollment ? JSON.parse(JSON.stringify(enrollment)) : null;
  const registrationCode = firstStCode(
    identifier?.code,
    enrollment?.registrationCode,
    student.stCode,
    student.normalizedStCode,
    student.studentNumber,
    student.regnNo,
  );
  const photoUrl = studentPhotoUrl(student as Record<string, unknown>, registrationCode);

  return (
    <RegistrationPrintPageView
      studentId={studentId}
      student={printStudent}
      enrollment={printEnrollment}
      identifierCode={registrationCode}
      photoUrl={photoUrl}
    />
  );
}
