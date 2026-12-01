import { notFound, redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { toIdCardStudent } from "@/lib/id-card-data";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";
import StudentICardRenderer from "./renderer";
export const dynamic = "force-dynamic";
export default async function StudentICardPage({ params }: { params: Promise<{ id: string }> }) {
  try { await requirePermission("students.read"); } catch (error) { if (error instanceof Error && error.message === "UNAUTHENTICATED") redirect("/login"); return <p>Access restricted.</p>; }
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  await connectToDatabase();
  const student = await Student.findById(id).lean();
  if (!student) notFound();
  const [identifier, enrollment] = await Promise.all([
    StudentIdentifier.findOne({ studentId: student._id, isPrimary: true }).sort({ createdAt: 1 }).lean(),
    Enrollment.findOne({ studentId: student._id, status: "ACTIVE" }).sort({ createdAt: -1 }).lean()
  ]);
  return <StudentICardRenderer student={toIdCardStudent(student, identifier, enrollment)} />;
}
