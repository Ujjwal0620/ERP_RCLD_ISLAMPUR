import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import SeedCatalogButton from "@/components/courses/SeedCatalogButton";
import SubjectManager, { type SubjectRow } from "@/components/courses/SubjectManager";
import Subject from "@/models/Subject";
import CourseContent from "@/models/CourseContent";

export const dynamic = "force-dynamic";

export default async function SubjectsPage() {
  try {
    await requirePermission("courses.read");
  } catch {
    return <div className="notice-panel"><b>Access restricted</b><p>Your account does not have permission to view subjects.</p></div>;
  }
  await connectToDatabase();
  const subjects = await Subject.find({ branchId: "ISLAMPUR" }).sort({ courseCode: 1, name: 1 }).lean();
  const codes = subjects.map((s) => String((s as Record<string, unknown>).code || "").toUpperCase()).filter(Boolean);
  const syllabi = codes.length
    ? await CourseContent.aggregate([{ $match: { branchId: "ISLAMPUR", subjectCode: { $in: codes } } }, { $group: { _id: "$subjectCode", count: { $sum: 1 } } }])
    : [];
  const syllabusByCode = new Map((syllabi as Array<{ _id: string; count: number }>).map((r) => [String(r._id || "").toUpperCase(), r.count]));

  const rows: SubjectRow[] = subjects.map((subject) => {
    const code = String(subject.code ?? "").toUpperCase();
    return {
      id: String(subject._id),
      code,
      name: String(subject.name ?? ""),
      courseCode: String(subject.courseCode ?? ""),
      description: String(subject.description ?? ""),
      chapters: Array.isArray(subject.chapters)
        ? subject.chapters.map((chapter) => ({
            title: String(chapter.title ?? ""),
            sequence: Number(chapter.sequence ?? 0),
            description: String(chapter.description ?? ""),
            topics: Array.isArray(chapter.topics) ? chapter.topics.map(String) : [],
            estimatedHours: Number(chapter.estimatedHours ?? 0)
          }))
        : [],
      requiredSkills: Array.isArray(subject.requiredSkills) ? subject.requiredSkills.map(String) : [],
      active: subject.active !== false,
      syllabusCount: syllabusByCode.get(code) ?? 0
    };
  });

  return <section className="page-stack">
    <div className="page-heading">
      <div><span className="eyebrow">ACADEMIC MASTER DATA</span><h1>Subjects</h1><p>Subject catalogue, course mapping, chapters and teaching hours.</p></div>
      <div className="id-row-action"><SeedCatalogButton /><span className="date-chip">{rows.length} subjects</span></div>
    </div>
    <SubjectManager subjects={rows} />
  </section>;
}
