import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { writeDeletionBackup } from "@/lib/data-safety";
import { recalculateStudentFees } from "@/lib/import/fee-aggregate";
import { normalizeStudentRecord } from "@/lib/id-card-data";
import { pickStudentWriteData } from "@/lib/student-write-data";
import { resolveStudentReferralInput } from "@/lib/referrals/resolve-student-referral";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import StudentMaster from "@/models/StudentMaster";
import Enrollment from "@/models/Enrollment";
import StudentFee from "@/models/StudentFee";
import FeePayment from "@/models/FeePayment";
import IdCardIssue from "@/models/IdCardIssue";

export const runtime = "nodejs";

const list = (value: unknown) => Array.isArray(value)
  ? value.map(item => typeof item === "string" ? item.trim() : "").filter(Boolean)
  : typeof value === "string" ? value.split(/[\n,]+/).map(item => item.trim()).filter(Boolean) : [];

const normalizeCode = (value: unknown) =>
  String(value ?? "").trim().replace(/\s+/g, "").toUpperCase();

const text = (value: unknown) =>
  value === undefined || value === null ? "" : String(value).trim();

const firstText = (...values: unknown[]) =>
  values.map(text).find(Boolean) ?? "";

async function updateStudent(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requirePermission("students.update");
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Invalid student ID." }, { status: 400 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid student payload." }, { status: 400 });
    const payload = body as Record<string, unknown>;
    const set: Record<string, unknown> = pickStudentWriteData(payload, { allowClear: true });
    // Referral/marketing source (additive, validated). Applied after we know existing record.
    // (resolved below once existing is loaded)
    if ("gender" in payload) {
      const gender = String(payload.gender || "UNSPECIFIED").toUpperCase();
      if (!["M", "F", "OTHER", "O", "UNSPECIFIED", ""].includes(gender)) return NextResponse.json({ error: "Invalid gender." }, { status: 400 });
      set.gender = gender;
    }
    if ("sex" in payload && !("gender" in payload)) {
      const sex = String(payload.sex || "UNSPECIFIED").toUpperCase();
      if (!["M", "F", "OTHER", "O", "UNSPECIFIED", ""].includes(sex)) return NextResponse.json({ error: "Invalid sex." }, { status: 400 });
      set.sex = sex;
    }
    if ("phoneNumbers" in payload) set.phoneNumbers = list(payload.phoneNumbers);
    if (!Object.keys(set).length) return NextResponse.json({ error: "No editable fields were provided." }, { status: 400 });

    await connectToDatabase();
    const existing = await Student.findById(id).lean();
    if (!existing) return NextResponse.json({ error: "Student not found." }, { status: 404 });

    const referral = await resolveStudentReferralInput(payload, { allowInactiveId: String((existing as Record<string, unknown>).referralId || "") });
    if (referral && "error" in referral) {
      return NextResponse.json({ error: referral.error }, { status: referral.status });
    }
    if (referral) {
      set.referralId = referral.referralId;
      set.referralName = referral.referralName;
      set.marketingEmployeeId = referral.marketingEmployeeId;
      set.marketingEmployeeName = referral.marketingEmployeeName;
      set.reference = referral.reference;
    }

    // ---- Contact columns -------------------------------------------------
    // The profile form edits `mobileNumber`; lists and prints read
    // `primaryPhone`/`phones`/`studentMobile`/`phone`. Write them together so a
    // changed number is the one shown everywhere.
    const phoneKeys = ["mobileNumber", "studentMobile", "phone", "guardianContactNumber", "whatsappNumber", "whatsapp", "phoneNumbers", "phones", "alternatePhoneNumber"];
    if (phoneKeys.some((key) => payload[key] !== undefined)) {
      const previousMobile = firstText(existing.mobileNumber, existing.studentMobile);
      const submittedMobile = firstText(set.mobileNumber, set.studentMobile);
      const mobileEdited = payload.mobileNumber !== undefined || payload.studentMobile !== undefined;
      // Unchanged blank legacy rows keep their existing phone instead of being
      // wiped; an intentional edit (including clearing) is written as-is.
      const mobile = mobileEdited
        ? submittedMobile === previousMobile
          ? previousMobile || firstText(existing.primaryPhone, existing.phone, Array.isArray(existing.phones) ? existing.phones[0] : "")
          : submittedMobile
        : firstText(set.phone, previousMobile, existing.primaryPhone, existing.phone, Array.isArray(existing.phones) ? existing.phones[0] : "");
      const extraNumbers = [
        mobile,
        text(set.whatsappNumber ?? existing.whatsappNumber),
        text(set.guardianContactNumber ?? existing.guardianContactNumber),
        text(set.alternatePhoneNumber ?? existing.alternatePhoneNumber),
      ].filter(Boolean);
      const numbers = [...new Set(extraNumbers)];
      set.mobileNumber = mobile;
      set.studentMobile = mobile;
      set.phone = mobile;
      set.primaryPhone = mobile || numbers[0] || "";
      set.phoneNumbers = numbers;
      set.phones = numbers;
    }

    // ---- Registration code ----------------------------------------------
    const previousCode = normalizeCode(firstText(existing.stCode, existing.normalizedStCode, existing.studentNumber));
    // Only an actually edited code field may change the canonical registration
    // number; the edit form posts every untouched field as well.
    const submittedCode = [
      { value: text(payload.regnNo), previous: text(existing.regnNo), edited: payload.regnNo !== undefined },
      { value: text(payload.stCode), previous: text(existing.stCode), edited: payload.stCode !== undefined },
      { value: text(payload.studentNumber), previous: text(existing.studentNumber), edited: payload.studentNumber !== undefined },
      { value: text(payload.normalizedStCode), previous: text(existing.normalizedStCode), edited: payload.normalizedStCode !== undefined },
    ].find((candidate) => candidate.edited && candidate.value && candidate.value !== candidate.previous);
    const nextCode = normalizeCode(submittedCode?.value);
    const codeChanged = Boolean(nextCode) && nextCode !== previousCode;
    if (codeChanged) {
      const [studentConflict, identifierConflict] = await Promise.all([
        Student.exists({
          _id: { $ne: existing._id },
          $or: [{ stCode: nextCode }, { normalizedStCode: nextCode }, { studentNumber: nextCode }],
        }),
        StudentIdentifier.exists({ studentId: { $ne: existing._id }, normalizedCode: nextCode }),
      ]);
      if (studentConflict || identifierConflict) {
        return NextResponse.json({ error: "This registration number is already linked to another student." }, { status: 409 });
      }
      set.stCode = nextCode;
      set.normalizedStCode = nextCode;
      set.studentNumber = nextCode;
      set.studentCode = nextCode;
      set.currentStCode = nextCode;
      set.stCodeNumeric = Number(nextCode.replace(/[^0-9]/g, "")) || 0;
    }

    set.updatedBy = new mongoose.Types.ObjectId(actor.id);
    const updated = await Student.findByIdAndUpdate(id, { $set: set }, { new: true, runValidators: true }).lean();
    if (!updated) return NextResponse.json({ error: "Student not found." }, { status: 404 });

    // ---- Cascade secondary records --------------------------------------
    const courseValue = text(set.courseName);
    const courseChanged = "courseName" in set && courseValue !== firstText(existing.course, existing.courseName, existing.currentCourse);
    const admissionDateChanged = "admissionDate" in set;

    try {
      if (codeChanged) {
        const identifier = await StudentIdentifier.findOne({ studentId: existing._id })
          .sort({ isPrimary: -1, createdAt: 1 });
        if (identifier) {
          identifier.code = nextCode;
          identifier.normalizedCode = nextCode;
          await identifier.save();
          const replacedIdentifiers = await StudentIdentifier.find({
            studentId: existing._id,
            normalizedCode: previousCode,
            _id: { $ne: identifier._id },
          }).lean();
          if (replacedIdentifiers.length) {
            // Renumbering replaces the old registration identifiers. Keep a
            // snapshot so an accidental rename can always be undone.
            await writeDeletionBackup({
              area: "student-identifier-reassignment",
              requestedBy: actor.id,
              filters: { studentId: String(existing._id), previousCode, nextCode },
              documents: { identifiers: replacedIdentifiers },
            });
          }
          await StudentIdentifier.deleteMany({
            studentId: existing._id,
            normalizedCode: previousCode,
            _id: { $ne: identifier._id },
          });
        } else {
          await StudentIdentifier.create({
            studentId: existing._id,
            code: nextCode,
            normalizedCode: nextCode,
            type: "REGISTRATION",
            source: "MANUAL",
            isPrimary: true,
          });
        }
        await Enrollment.updateMany(
          { studentId: existing._id },
          { $set: { registrationCode: nextCode } },
        ).catch(() => undefined);
        await StudentFee.updateMany(
          { studentId: existing._id },
          { $set: { stCode: nextCode, normalizedStCode: nextCode } },
        ).catch(() => undefined);
      }
      if (courseChanged && courseValue) {
        await Enrollment.updateMany(
          { studentId: existing._id, status: "ACTIVE" },
          { $set: { courseNameSnapshot: courseValue } },
        );
        // Course fee rules depend on the course, so refresh the dues immediately.
        await recalculateStudentFees(existing._id);
      }
      const masterSet = {
        ...(text(set.fullName) ? { fullName: text(set.fullName) } : {}),
        ...(text(set.fatherName) ? { fatherName: text(set.fatherName) } : {}),
        ...(codeChanged ? { primaryStCode: nextCode, currentStCode: nextCode } : {}),
        ...(admissionDateChanged ? { currentAdmissionDate: set.admissionDate ?? null } : {}),
      };
      if (Object.keys(masterSet).length) {
        await StudentMaster.updateMany(
          { $or: [{ studentId: existing._id }, ...(existing.masterId ? [{ _id: existing.masterId }] : [])] },
          { $set: masterSet },
        ).catch(() => undefined);
      }
      if (admissionDateChanged) {
        await Enrollment.updateMany(
          { studentId: existing._id, status: "ACTIVE", admissionDate: { $in: [null, undefined] } },
          { $set: { admissionDate: set.admissionDate ?? null } },
        ).catch(() => undefined);
      }
      // Snapshot columns on receipts and issued ID cards must follow the
      // student profile, otherwise reports keep printing the old name/course.
      const nameValue = text(set.fullName);
      const phoneValue = text(set.primaryPhone);
      const paymentSet = {
        ...(nameValue ? { studentNameClean: nameValue } : {}),
        ...(courseChanged ? { course: courseValue } : {}),
      };
      if (Object.keys(paymentSet).length) {
        await FeePayment.updateMany(
          { studentId: existing._id },
          { $set: paymentSet },
        ).catch(() => undefined);
        await IdCardIssue.updateMany(
          { studentId: existing._id },
          {
            $set: {
              ...(nameValue ? { applicantName: nameValue } : {}),
              ...(courseChanged ? { course: courseValue } : {}),
              ...(phoneValue ? { mobile: phoneValue } : {}),
            },
          },
        ).catch(() => undefined);
      } else if (phoneValue) {
        await IdCardIssue.updateMany(
          { studentId: existing._id },
          { $set: { mobile: phoneValue } },
        ).catch(() => undefined);
      }
      if (courseChanged) {
        await StudentFee.updateMany(
          { studentId: existing._id },
          { $set: { course: courseValue } },
        ).catch(() => undefined);
      }
    } catch (error) {
      console.error("[students/patch:cascade]", error instanceof Error ? error.message : error);
    }

    return NextResponse.json({ student: normalizeStudentRecord(updated as Record<string, unknown>) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to update student records." }, { status: 403 });
    console.error("[students/patch]", message);
    return NextResponse.json({ error: "Unable to update the student record." }, { status: 500 });
  }
}

export const PATCH = updateStudent;
export const PUT = updateStudent;
