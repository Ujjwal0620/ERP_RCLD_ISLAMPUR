import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Batch from "@/models/Batch";
import Course from "@/models/Course";
import Employee from "@/models/Employee";
import { type BatchLike, countBatchStudentsForMany } from "@/lib/academics/student-batches";
import BatchManager, { type BatchRow } from "@/components/academics/BatchManager";

export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export default async function Page() {
  await requirePermission("courses.manage");
  await connectToDatabase();

  const [batches, courses, employees] = await Promise.all([
    Batch.find({}).sort({ active: -1, status: 1, createdAt: -1 }).limit(500).lean(),
    Course.find({ active: { $ne: false } }).select("code name").sort({ name: 1 }).lean(),
    Employee.find({ status: { $ne: "ARCHIVED" } }).select("fullName status").sort({ fullName: 1 }).limit(500).lean().catch(() => []),
  ]);

  const counts = await countBatchStudentsForMany(batches as unknown as BatchLike[]);

  const initialBatches: BatchRow[] = batches.map((b) => {
    return {
      id: String(b._id),
      code: String(b.code || ""),
      name: String(b.name || ""),
      courseCode: String(b.courseCode || ""),
      courseName: String(b.courseName || ""),
      facultyId: b.facultyId ? String(b.facultyId) : "",
      facultyName: String(b.facultyName || ""),
      startDate: b.startDate ? new Date(b.startDate).toISOString().slice(0, 10) : "",
      endDate: b.endDate ? new Date(b.endDate).toISOString().slice(0, 10) : "",
      capacity: Number(b.capacity || 0),
      status: String(b.status || "PLANNED"),
      room: String(b.room || ""),
      notes: String(b.notes || ""),
      schedule: Array.isArray(b.schedule) ? (b.schedule as unknown as Array<Record<string, unknown>>).map((s) => ({ day: String(s.day || ""), startTime: String(s.startTime || ""), endTime: String(s.endTime || ""), room: String(s.room || ""), note: String(s.note || ""), workArea: String(s.workArea || ""), series: String(s.series || ""), facultyId: String(s.facultyId || ""), facultyName: String(s.facultyName || "") })) : [],
      active: b.active !== false,
      students: counts.get(String(b._id)) ?? 0,
    };
  });

  return <BatchManager
    initialBatches={initialBatches}
    courses={courses.map((c) => ({ code: String(c.code || ""), name: String(c.name || "") }))}
    faculty={(employees as Array<Record<string, unknown>>).map((e) => ({ id: String(e._id), name: String(e.fullName || "Unnamed") }))}
  />;
}
