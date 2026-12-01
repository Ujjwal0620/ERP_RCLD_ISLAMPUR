import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { studentPhotoUrl } from "@/lib/student-photo";
import { normalizeStudentRecord } from "@/lib/id-card-data";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";
import IdCardCounter from "@/models/IdCardCounter";
import IdCardIssue from "@/models/IdCardIssue";

export const runtime = "nodejs";

const serialOf = (value: unknown) => {
  const match = String(value ?? "").match(/(\d{1,6})$/);
  return match ? Number(match[1]) : 0;
};

async function maxIssuedSerial() {
  const [students, issues] = await Promise.all([
    Student.find({ $or: [{ idCardNumber: { $nin: [null, ""] } }, { idCardNo: { $nin: [null, ""] } }, { idCardSerial: { $gt: 0 } }] }).select("idCardNumber idCardNo idCardSerial").lean(),
    IdCardIssue.find({ $or: [{ idCardNumber: { $nin: [null, ""] } }, { idCardSerial: { $gt: 0 } }] }).select("idCardNumber idCardSerial").lean()
  ]);
  return [
    ...students.map(item => Math.max(serialOf(item.idCardNumber), serialOf(item.idCardNo), Number(item.idCardSerial) || 0)),
    ...issues.map(item => Math.max(serialOf(item.idCardNumber), Number(item.idCardSerial) || 0))
  ].reduce((max, value) => Math.max(max, value), 0);
}

async function isNumberUsed(number: string, excludeStudentId?: string) {
  const studentQuery: Record<string, unknown> = { idCardNumber: number };
  const issueQuery: Record<string, unknown> = { idCardNumber: number };
  if (excludeStudentId) {
    studentQuery._id = { $ne: excludeStudentId };
    issueQuery.studentId = { $ne: excludeStudentId };
  }
  const [student, issue] = await Promise.all([
    Student.findOne(studentQuery).select("_id").lean(),
    IdCardIssue.findOne(issueQuery).select("_id").lean()
  ]);
  return Boolean(student || issue);
}

async function nextAvailableNumber() {
  const max = await maxIssuedSerial();
  await IdCardCounter.updateOne({ _id: "student_id_card" }, { $max: { lastIssuedNumber: max } }, { upsert: true });
  for (let attempt = 0; attempt < 8; attempt += 1) {
    let serial = 0;
    try {
      const counter = await IdCardCounter.findOneAndUpdate({ _id: "student_id_card" }, { $inc: { lastIssuedNumber: 1 } }, { new: true, upsert: true });
      serial = Number(counter?.lastIssuedNumber) || max + 1;
      const number = `RCLD/ID-NO/${String(serial).padStart(4, "0")}`;
      if (!(await isNumberUsed(number))) return { number, serial };
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? (error as { code?: number }).code : undefined;
      if (code !== 11000) throw error;
    }
  }
  throw new Error("Unable to allocate a unique ID number. Retry the download.");
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission("students.read");
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Invalid student ID." }, { status: 400 });
    const body = await request.json().catch(() => ({}));
    if (body?.action !== "download") return NextResponse.json({ error: "A confirmed download action is required." }, { status: 400 });
    const templateName = typeof body.templateName === "string" ? body.templateName.slice(0, 120) : "ID Card Diploma.jpg";
    const cardCategory = body.cardCategory === "Coding for Kids" ? "Coding for Kids" : "Diploma";

    await connectToDatabase();
    const rawStudent = await Student.findById(id).lean();
    if (!rawStudent) return NextResponse.json({ error: "Student not found." }, { status: 404 });
    const student = normalizeStudentRecord(rawStudent as Record<string, unknown>);

    let number = student.idCardNumber;
    let serial = serialOf(number);
    let firstIssue = false;
    if (!number) {
      const allocated = await nextAvailableNumber();
      number = allocated.number;
      serial = allocated.serial;
      firstIssue = true;
    } else if (await isNumberUsed(number, id)) {
      return NextResponse.json({ error: "This ID number is already assigned to another student." }, { status: 409 });
    }

    const now = new Date();
    const parsedIssuedAt = student.idIssuedAt ? new Date(student.idIssuedAt) : now;
    const firstIssuedAt = Number.isNaN(parsedIssuedAt.getTime()) ? now : parsedIssuedAt;
    const updated = await Student.findByIdAndUpdate(id, {
      $set: {
        idCardNumber: number,
        idCardNo: number,
        idCardSerial: serial,
        isIdDownloaded: true,
        isDownloaded: true,
        idIssuedAt: firstIssuedAt,
        lastDownloadedAt: now,
        updatedBy: new mongoose.Types.ObjectId(actor.id)
      }
    }, { new: true }).lean();

    const [identifier, enrollment] = await Promise.all([
      StudentIdentifier.findOne({ studentId: rawStudent._id, isPrimary: true }).sort({ createdAt: 1 }).lean(),
      Enrollment.findOne({ studentId: rawStudent._id, status: "ACTIVE" }).sort({ createdAt: -1 }).lean()
    ]);
    const issueSet: Record<string, unknown> = {
      idCardNumber: number,
      idCardSerial: serial,
      regnNo: identifier?.code || student.regnNo || student.normalizedStCode || student.studentNumber,
      applicantName: student.fullName,
      photoUrl: studentPhotoUrl(student as Record<string, unknown>, identifier?.code),
      photoVersion: student.photoVersion,
      course: enrollment?.courseNameSnapshot || student.course,
      cardCategory,
      templateName,
      batch: enrollment?.batchNameSnapshot || "",
      mobile: student.phoneNumbers[0] || student.mobileNumber,
      status: "Downloaded",
      lastDownloadedAt: now
    };
    if (rawStudent.masterId) issueSet.masterStudentId = rawStudent.masterId;
    if (student.formNumber) issueSet.formNo = student.formNumber;
    await IdCardIssue.findOneAndUpdate({ studentId: rawStudent._id }, {
      $set: issueSet,
      $setOnInsert: { issuedAt: firstIssuedAt }
    }, { upsert: true, new: true, runValidators: true });

    return NextResponse.json({
      idCardNumber: number,
      idCardNo: number,
      idCardSerial: serial,
      isIdDownloaded: true,
      idIssuedAt: firstIssuedAt,
      lastDownloadedAt: now,
      existing: !firstIssue,
      student: updated ? normalizeStudentRecord(updated as Record<string, unknown>) : student
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to issue ID cards." }, { status: 403 });
    console.error("[students/icard-number]", message);
    return NextResponse.json({ error: message || "Unable to issue the ID card." }, { status: 500 });
  }
}
