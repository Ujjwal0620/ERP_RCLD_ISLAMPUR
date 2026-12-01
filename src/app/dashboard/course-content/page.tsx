import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import SeedCatalogButton from "@/components/courses/SeedCatalogButton";
import CourseContentManager, { type ContentRow, type ContentTopic } from "@/components/courses/CourseContentManager";
import CourseContent from "@/models/CourseContent";

export const dynamic = "force-dynamic";

export default async function CourseContentPage() {
  try {
    await requirePermission("courses.read");
  } catch {
    return <div className="notice-panel"><b>Access restricted</b><p>Your account does not have permission to view course content.</p></div>;
  }
  await connectToDatabase();
  const contents = await CourseContent.find({ branchId: "ISLAMPUR" }).sort({ courseCode: 1, title: 1 }).lean();

  const rows: ContentRow[] = contents.map((content) => ({
    id: String(content._id),
    courseCode: String(content.courseCode ?? ""),
    subjectCode: String(content.subjectCode ?? ""),
    title: String(content.title ?? ""),
    term: String(content.term ?? ""),
    description: String(content.description ?? ""),
    modules: Array.isArray(content.modules)
      ? content.modules.map((module) => ({
          title: String(module.title ?? ""),
          sequence: Number(module.sequence ?? 0),
          description: String(module.description ?? ""),
          topics: Array.isArray(module.topics)
            ? module.topics.map((topic): ContentTopic => ({
                title: String(topic.title ?? ""),
                type: topic.type === "PRACTICAL" || topic.type === "PROJECT" ? topic.type : "THEORY",
                hours: Number(topic.hours ?? 0),
                resources: Array.isArray(topic.resources) ? topic.resources.map(String) : []
              }))
            : []
        }))
      : [],
    active: content.active !== false
  }));

  return <section className="page-stack">
    <div className="page-heading">
      <div><span className="eyebrow">ACADEMIC MASTER DATA</span><h1>Course Content</h1><p>Course-wise syllabus, modules, topics and practical work.</p></div>
      <div className="id-row-action"><SeedCatalogButton /><span className="date-chip">{rows.length} syllabi</span></div>
    </div>
    <CourseContentManager contents={rows} />
  </section>;
}
