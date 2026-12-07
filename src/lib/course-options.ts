import Enrollment from "@/models/Enrollment";
import Student from "@/models/Student";

/**
 * Course filters are built from two `distinct()` scans. That is a full-collection
 * read on every directory page load, even though the course list changes only
 * when an import or a course edit happens. Cache the merged list for a short
 * window and let callers invalidate it after a write.
 *
 * This only reads data; it never writes or rewrites any document.
 */
type CourseCache = { at: number; options: string[] };

const TTL_MS = 5 * 60 * 1000;

const globalCache = globalThis as typeof globalThis & {
  __rcldCourseOptions?: CourseCache | null;
};

export async function getCourseOptions(): Promise<string[]> {
  const cached = globalCache.__rcldCourseOptions;
  if (cached && Date.now() - cached.at < TTL_MS) return cached.options;

  const [enrolledCourses, directCourses] = await Promise.all([
    Enrollment.distinct("courseNameSnapshot", { status: "ACTIVE" }),
    Student.distinct("courseName", { status: { $ne: "ARCHIVED" } }),
  ]);
  const options = [
    ...new Set(
      [...enrolledCourses, ...directCourses].filter(Boolean).map(String),
    ),
  ].sort((a, b) => a.localeCompare(b));

  globalCache.__rcldCourseOptions = { at: Date.now(), options };
  return options;
}

/** Drop the cached list after a course/enrollment/import write. */
export function invalidateCourseOptions(): void {
  globalCache.__rcldCourseOptions = null;
}
