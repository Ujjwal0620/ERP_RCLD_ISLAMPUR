import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import Batch from "@/models/Batch";
import Course from "@/models/Course";
import Employee from "@/models/Employee";
import Student from "@/models/Student";
import BatchManager, { type BatchRow } from "@/components/academics/BatchManager";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requirePermission("courses.manage");
  await connectToDatabase();

  const [batches, courses, employees] = await Promise.all([
    Batch.find({}).sort({ active: -1, status: 1, createdAt: -1 }).limit(500).lean(),
    Course.find({ active: { $ne: false } }).select("code name").sort({ name: 1 }).lean(),
    Employee.find({ status: { $ne: "ARCHIVED" } }).select("fullName status").sort({ fullName: 1 }).limit(500).lean().catch(() => []),
  ]);

  const batchIds = batches.map((b) => b._id);
  const names = batches.map((b) => String(b.name || "").trim()).filter(Boolean);
  const codes = batches.map((b) => String(b.code || "").trim()).filter(Boolean);
  const [studentCounts, enrollmentCounts] = await Promise.all([
    Student.aggregate([
      { $match: { $or: [{ batch: { $in: [...new Set([...names, ...codes])] } }, { batchCode: { $in: [...new Set([...names, ...codes])] } }, { batchCodes: { $in: [...new Set([...names, ...codes])] } }, { batchIds: { $in: batchIds } }] } },
      { $project: { keys: { $setUnion: [
        { $cond: [{ $isArray: "$batchCodes" }, "$batchCodes", []] },
        { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ["$batch", ""] } }, 0] }, ["$batch"], []] },
        { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ["$batchCode", ""] } }, 0] }, ["$batchCode"], []] }
      ] } } },
      { $unwind: "$keys" },
      { $group: { _id: "$keys", count: { $sum: 1 } } }
    ]).catch(() => []),
    Batch.db.collection("enrollments").aggregate([{ $match: { batchId: { $in: batchIds } } }, { $group: { _id: "$batchId", count: { $sum: 1 } } }]).toArray().catch(() => []),
  ]);
  const byName = new Map<string, number>();
  for (const row of studentCounts as Array<{ _id: string; count: number }>) byName.set(String(row._id), Number(row.count || 0));
  const byId = new Map<string, number>();
  for (const row of enrollmentCounts as Array<{ _id: unknown; count: number }>) byId.set(String(row._id), Number(row.count || 0));

  const initialBatches: BatchRow[] = batches.map((b) => {
    const nameKey = String(b.name || "").trim();
    const codeKey = String(b.code || "").trim();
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
      schedule: Array.isArray(b.schedule) ? (b.schedule as unknown as Array<Record<string, unknown>>).map((s) => ({ day: String(s.day || ""), startTime: String(s.startTime || ""), endTime: String(s.endTime || ""), room: String(s.room || ""), note: String(s.note || ""), workArea: String(s.workArea || ""), series: String(s.series || "") })) : [],
      active: b.active !== false,
      students: byId.get(String(b._id)) ?? byName.get(nameKey) ?? byName.get(codeKey) ?? 0,
    };
  });

  return <BatchManager
    initialBatches={initialBatches}
    courses={courses.map((c) => ({ code: String(c.code || ""), name: String(c.name || "") }))}
    faculty={(employees as Array<Record<string, unknown>>).map((e) => ({ id: String(e._id), name: String(e.fullName || "Unnamed") }))}
  />;
}
