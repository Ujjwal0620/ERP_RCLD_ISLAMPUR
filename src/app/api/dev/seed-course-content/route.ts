import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { courseCatalog } from "@/data/courseCatalog";
import { courseContentSeed } from "@/data/courseContentSeed";
import Course from "@/models/Course";
import CourseContent from "@/models/CourseContent";
import Subject from "@/models/Subject";

export const runtime = "nodejs";

export async function POST() {
  try {
    const actor = await requirePermission("courses.manage");
    await connectToDatabase();

    let courses = 0;
    for (const item of courseCatalog) {
      await Course.updateOne(
        { code: item.code },
        {
          $set: {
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
            updatedBy: actor.id
          },
          $setOnInsert: { createdBy: actor.id }
        },
        { upsert: true, runValidators: true }
      );
      courses += 1;
    }

    let contents = 0;
    let subjects = 0;
    for (const item of courseContentSeed) {
      await CourseContent.updateOne(
        { courseCode: item.courseCode, title: item.title },
        {
          $set: {
            courseCode: item.courseCode,
            subjectCode: item.subjectCode,
            title: item.title,
            term: item.term,
            description: item.description,
            modules: item.modules,
            active: true,
            branchId: "ISLAMPUR",
            updatedBy: actor.id
          },
          $setOnInsert: { createdBy: actor.id }
        },
        { upsert: true, runValidators: true }
      );
      contents += 1;

      await Subject.updateOne(
        { code: item.subjectCode },
        {
          $set: {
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
            updatedBy: actor.id
          },
          $setOnInsert: { createdBy: actor.id }
        },
        { upsert: true, runValidators: true }
      );
      subjects += 1;
    }

    return NextResponse.json({ ok: true, courses, contents, subjects });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SEED_FAILED";
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
