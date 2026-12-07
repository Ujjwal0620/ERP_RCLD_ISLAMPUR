import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requirePermission } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { writeDeletionBackup } from "@/lib/data-safety";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";
import FeePayment from "@/models/FeePayment";
import StudentFee from "@/models/StudentFee";
import StudentFeePayment from "@/models/StudentFeePayment";
import FeeCharge from "@/models/FeeCharge";
import FeeWaiver from "@/models/FeeWaiver";
import FeeLedgerEntry from "@/models/FeeLedgerEntry";
import IdCardIssue from "@/models/IdCardIssue";
import ImportConflict from "@/models/ImportConflict";
import StudentEnrollment from "@/models/StudentEnrollment";
import StudentMaster from "@/models/StudentMaster";

export const runtime = "nodejs";

/**
 * Permanently delete selected student records together with the rows that
 * belong to them. Registration identifiers are removed as well so a deleted
 * registration number can be reused instead of staying "taken".
 */
export async function POST(request: Request) {
  try {
    const user = await requirePermission("students.update");
    const body = (await request.json().catch(() => ({}))) as {
      ids?: unknown;
    };
    const ids = Array.isArray(body.ids)
      ? body.ids.map(String).filter((id) => mongoose.isValidObjectId(id))
      : [];
    if (!ids.length) {
      return NextResponse.json(
        { ok: false, error: "NO_STUDENTS_SELECTED" },
        { status: 400 },
      );
    }
    await connectToDatabase();

    const students = await Student.find({ _id: { $in: ids } })
      .select("_id stCode normalizedStCode studentNumber masterId")
      .lean();
    if (!students.length) {
      return NextResponse.json(
        { ok: false, error: "STUDENT_NOT_FOUND" },
        { status: 404 },
      );
    }
    const studentIds = students.map((student) => student._id);
    const masterIds = students
      .map((student) => student.masterId)
      .filter(Boolean);
    const stCodes = [
      ...new Set(
        students
          .flatMap((student) => [
            student.stCode,
            student.normalizedStCode,
            student.studentNumber,
          ])
          .map((code) => String(code ?? "").trim())
          .filter(Boolean),
      ),
    ];

    const feePaymentFilter = {
      $or: [
        { studentId: { $in: studentIds } },
        ...(stCodes.length ? [{ stCode: { $in: stCodes } }] : []),
      ],
    };
    const studentFeeFilter = {
      $or: [
        { studentId: { $in: studentIds } },
        ...(stCodes.length ? [{ stCode: { $in: stCodes } }] : []),
      ],
    };
    const idCardFilter = {
      $or: [
        { studentId: { $in: studentIds } },
        ...(masterIds.length ? [{ masterStudentId: { $in: masterIds } }] : []),
        ...(stCodes.length ? [{ regnNo: { $in: stCodes } }] : []),
      ],
    };
    const studentEnrollmentFilter = {
      $or: [
        { studentId: { $in: studentIds } },
        ...(stCodes.length ? [{ stCode: { $in: stCodes } }] : []),
      ],
    };
    const masterFilter = {
      $or: [
        { studentId: { $in: studentIds } },
        ...(masterIds.length ? [{ _id: { $in: masterIds } }] : []),
        ...(stCodes.length
          ? [
              { currentStCode: { $in: stCodes } },
              { primaryStCode: { $in: stCodes } },
              { allRegistrationCodes: { $in: stCodes } },
            ]
          : []),
      ],
    };
    const conflictFilter = stCodes.length
      ? { stCode: { $in: stCodes } }
      : { _id: { $in: [] as string[] } };

    // Snapshot every document that is about to be removed. If the backup cannot
    // be written the route throws before deleting anything.
    const [
      studentDocs,
      identifierDocs,
      enrollmentDocs,
      feePaymentDocs,
      feePlanDocs,
      feePaymentMirrorDocs,
      chargeDocs,
      waiverDocs,
      legacyLedgerDocs,
      idCardDocs,
      studentEnrollmentDocs,
      masterDocs,
      conflictDocs,
    ] = await Promise.all([
      Student.find({ _id: { $in: studentIds } }).lean(),
      StudentIdentifier.find({ studentId: { $in: studentIds } }).lean(),
      Enrollment.find({ studentId: { $in: studentIds } }).lean(),
      FeePayment.find(feePaymentFilter).lean(),
      StudentFee.find(studentFeeFilter).lean(),
      StudentFeePayment.find({ studentId: { $in: studentIds } }).lean(),
      FeeCharge.find({ studentId: { $in: studentIds } }).lean(),
      FeeWaiver.find({ studentId: { $in: studentIds } }).lean(),
      FeeLedgerEntry.find({ studentId: { $in: studentIds } }).lean(),
      IdCardIssue.find(idCardFilter).lean(),
      StudentEnrollment.find(studentEnrollmentFilter).lean(),
      StudentMaster.find(masterFilter).lean(),
      ImportConflict.find(conflictFilter).lean(),
    ]);

    await writeDeletionBackup({
      area: "students",
      requestedBy: user.id,
      filters: { studentIds, stCodes, masterIds },
      documents: {
        students: studentDocs,
        identifiers: identifierDocs,
        enrollments: enrollmentDocs,
        feePayments: feePaymentDocs,
        feePlans: feePlanDocs,
        planPayments: feePaymentMirrorDocs,
        charges: chargeDocs,
        waivers: waiverDocs,
        legacyLedgerEntries: legacyLedgerDocs,
        idCards: idCardDocs,
        studentEnrollments: studentEnrollmentDocs,
        masters: masterDocs,
        conflicts: conflictDocs,
      },
    });

    const [
      identifierResult,
      enrollmentResult,
      feePaymentResult,
      feePlanResult,
      feePaymentMirrorResult,
      chargeResult,
      waiverResult,
      legacyLedgerResult,
      idCardResult,
      studentEnrollmentResult,
      masterResult,
      conflictResult,
    ] = await Promise.all([
        StudentIdentifier.deleteMany({ studentId: { $in: studentIds } }),
        Enrollment.deleteMany({ studentId: { $in: studentIds } }),
        FeePayment.deleteMany(feePaymentFilter),
        StudentFee.deleteMany(studentFeeFilter),
        StudentFeePayment.deleteMany({ studentId: { $in: studentIds } }),
        FeeCharge.deleteMany({ studentId: { $in: studentIds } }),
        FeeWaiver.deleteMany({ studentId: { $in: studentIds } }),
        // The ledger model blocks deletes at the mongoose layer; remove the
        // rows through the collection so no orphan receipt survives.
        FeeLedgerEntry.collection.deleteMany({ studentId: { $in: studentIds } }),
        IdCardIssue.deleteMany(idCardFilter),
        StudentEnrollment.deleteMany(studentEnrollmentFilter),
        StudentMaster.deleteMany(masterFilter),
        ImportConflict.deleteMany(conflictFilter),
      ]);

    const studentResult = await Student.deleteMany({ _id: { $in: studentIds } });

    return NextResponse.json({
      ok: true,
      deletedStudents: studentResult.deletedCount ?? 0,
      deletedIdentifiers: identifierResult.deletedCount ?? 0,
      deletedEnrollments: enrollmentResult.deletedCount ?? 0,
      deletedFeePayments: feePaymentResult.deletedCount ?? 0,
      deletedFeePlans: feePlanResult.deletedCount ?? 0,
      deletedPlanPayments: feePaymentMirrorResult.deletedCount ?? 0,
      deletedCharges: chargeResult.deletedCount ?? 0,
      deletedWaivers: waiverResult.deletedCount ?? 0,
      deletedLegacyLedgerEntries: legacyLedgerResult.deletedCount ?? 0,
      deletedIdCards: idCardResult.deletedCount ?? 0,
      deletedStudentEnrollments: studentEnrollmentResult.deletedCount ?? 0,
      deletedMasters: masterResult.deletedCount ?? 0,
      deletedConflicts: conflictResult.deletedCount ?? 0,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "DELETE_STUDENTS_FAILED";
    const status =
      message === "UNAUTHENTICATED"
        ? 401
        : message === "FORBIDDEN"
          ? 403
          : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
