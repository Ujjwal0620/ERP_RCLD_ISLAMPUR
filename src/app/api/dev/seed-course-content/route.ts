import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { courseCatalog } from "@/data/courseCatalog";
import { courseContentSeed } from "@/data/courseContentSeed";
import Course from "@/models/Course";
import CourseContent from "@/models/CourseContent";
import Subject from "@/models/Subject";

export const runtime = "nodejs";

/**
 * Idempotent, non-destructive seed.
 * - Inserts missing catalog courses/subjects/syllabus only.
 * - NEVER overwrites user-edited existing records.
 * - Locked behind courses.manage permission (admin/staff with manage rights).
 */
export async function POST() {
  try {
    const actor = await requirePermission("courses.manage");
    await connectToDatabase();

    let coursesInserted = 0;
    let coursesSkipped = 0;
    for (const item of courseCatalog) {
      const result = await Course.updateOne(
        { code: item.code },
        {
          $setOnInsert: {
            code: item.code,
            name: item.name,
            category: item.category,
            durationMonths: item.durationMonths,
            classesPerWeek: item.classesPerWeek,
            totalFeePaise: Math.round(item.totalFee * 100),
            admissionFeePaise: Math.round(item.admissionFee * 100),
            registrationFeePaise: Math.round(item.registrationFee * 100),
            idCardFeePaise: Math.round(item.idCardFee * 100),
            labChargePaise: Math.round(item.labCharges * 100),
            otherChargePaise: Math.round(item.otherCharges * 100),
            installmentCount: item.installmentCount,
            installmentAmountPaise: Math.round(item.installmentAmount * 100),
            durationLabel: item.durationLabel,
            requiredSkills: item.requiredSkills,
            aliases: item.aliases,
            active: true,
            branchId: "ISLAMPUR",
            createdBy: actor.id,
            updatedBy: actor.id
          }
        },
        { upsert: true, runValidators: true }
      );
      if (result.upsertedCount > 0) coursesInserted += 1;
      else coursesSkipped += 1;
    }

    let contentsInserted = 0;
    let contentsSkipped = 0;
    let subjectsInserted = 0;
    let subjectsSkipped = 0;
    for (const item of courseContentSeed) {
      const contentResult = await CourseContent.updateOne(
        { courseCode: item.courseCode, title: item.title, branchId: "ISLAMPUR" },
        {
          $setOnInsert: {
            courseCode: item.courseCode,
            subjectCode: item.subjectCode,
            title: item.title,
            term: item.term,
            description: item.description,
            modules: item.modules,
            active: true,
            branchId: "ISLAMPUR",
            createdBy: actor.id,
            updatedBy: actor.id
          }
        },
        { upsert: true, runValidators: true }
      );
      if (contentResult.upsertedCount > 0) contentsInserted += 1;
      else contentsSkipped += 1;

      const subjectResult = await Subject.updateOne(
        { code: item.subjectCode, branchId: "ISLAMPUR" },
        {
          $setOnInsert: {
            code: item.subjectCode,
            name: item.title,
            courseCode: item.courseCode,
            description: item.description,
            chapters: item.modules.map((module) => ({
              title: module.title,
              sequence: module.sequence,
              description: module.description,
              topics: module.topics.map((topic) => topic.title),
              estimatedHours: module.topics.reduce((sum, topic) => sum + topic.hours, 0)
            })),
            requiredSkills: [],
            active: true,
            branchId: "ISLAMPUR",
            createdBy: actor.id,
            updatedBy: actor.id
          }
        },
        { upsert: true, runValidators: true }
      );
      if (subjectResult.upsertedCount > 0) subjectsInserted += 1;
      else subjectsSkipped += 1;
    }

    return NextResponse.json({
      ok: true,
      mode: "insert-missing-only",
      courses: { inserted: coursesInserted, skipped: coursesSkipped },
      contents: { inserted: contentsInserted, skipped: contentsSkipped },
      subjects: { inserted: subjectsInserted, skipped: subjectsSkipped }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SEED_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
