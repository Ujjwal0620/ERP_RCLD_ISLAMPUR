import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Batch from "@/models/Batch";
import Course from "@/models/Course";
import Employee from "@/models/Employee";
import BatchWorkspace, { type BatchWorkspaceData } from "@/components/academics/BatchWorkspace";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export default async function Page({ params }: Params) {
  await requirePermission("courses.manage");
  const { id } = await params;
  await connectToDatabase();

  const [batch, courses, employees] = await Promise.all([
    Batch.findById(id).lean(),
    Course.find({ active: { $ne: false } }).select("code name").sort({ name: 1 }).lean(),
    Employee.find({ status: { $ne: "ARCHIVED" } }).select("fullName").sort({ fullName: 1 }).limit(500).lean().catch(() => []),
  ]);

  if (!batch) {
    return <div className="notice-panel"><b>Batch not found</b><p>The requested batch does not exist.</p></div>;
  }

  const data: BatchWorkspaceData = {
    id: String(batch._id),
    code: String(batch.code || ""),
    name: String(batch.name || ""),
    courseCode: String(batch.courseCode || ""),
    courseName: String(batch.courseName || ""),
    facultyId: batch.facultyId ? String(batch.facultyId) : "",
    facultyName: String(batch.facultyName || ""),
    startDate: batch.startDate ? new Date(batch.startDate).toISOString().slice(0, 10) : "",
    endDate: batch.endDate ? new Date(batch.endDate).toISOString().slice(0, 10) : "",
    capacity: Number(batch.capacity || 0),
    status: String(batch.status || "PLANNED"),
    room: String(batch.room || ""),
    notes: String(batch.notes || ""),
    schedule: Array.isArray(batch.schedule) ? (batch.schedule as unknown as Array<Record<string, unknown>>).map((s) => ({ day: String(s.day || ""), startTime: String(s.startTime || ""), endTime: String(s.endTime || ""), room: String(s.room || ""), note: String(s.note || ""), workArea: String(s.workArea || ""), series: String(s.series || ""), facultyId: String(s.facultyId || ""), facultyName: String(s.facultyName || "") })) : [],
    active: batch.active !== false,
  };

  return <BatchWorkspace
    batch={data}
    courses={courses.map((c) => ({ code: String(c.code || ""), name: String(c.name || "") }))}
    faculty={(employees as Array<Record<string, unknown>>).map((e) => ({ id: String(e._id), name: String(e.fullName || "Unnamed") }))}
  />;
}
