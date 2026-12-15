import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { writeDeletionBackup } from "@/lib/data-safety";
import { buildStudentQuality } from "@/lib/import/canonical";
import { bulkRecalculateStudentFees } from "@/lib/import/fee-aggregate";
import Enrollment from "@/models/Enrollment";
import FeeLedgerEntry from "@/models/FeeLedgerEntry";
import FeePayment from "@/models/FeePayment";
import IdCardIssue from "@/models/IdCardIssue";
import ImportLog from "@/models/ImportLog";
import ImportSession from "@/models/ImportSession";
import Student from "@/models/Student";
import StudentEnrollment from "@/models/StudentEnrollment";
import StudentFeePayment from "@/models/StudentFeePayment";
import StudentIdentifier from "@/models/StudentIdentifier";
import StudentMaster from "@/models/StudentMaster";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  let sessionId = "";
  try {
    const actor = await requirePermission("students.create");
    const body = await request.json().catch(() => ({})) as { sessionId?: string; cancel?: boolean };
    sessionId = String(body.sessionId ?? "");
    const session = await ImportSession.findOne({ sessionId, actorId: actor.id });
    if (!session) return NextResponse.json({ ok: false, error: "SESSION_NOT_FOUND" }, { status: 404 });
    if (session.status === "FINALIZED") return NextResponse.json({ ok: true, alreadyFinalized: true, summary: session.counts });
    if (session.status === "CANCELLED" || session.status === "FINALIZING") return NextResponse.json({ ok: false, error: `SESSION_${session.status}` }, { status: 409 });

    if (body.cancel) {
      const cancelled = await ImportSession.findOneAndUpdate(
        { _id: session._id, status: { $in: ["RUNNING", "PAUSED"] } },
        { $set: { status: "CANCELLED", completedAt: new Date() } },
        { new: true }
      );
      if (!cancelled) return NextResponse.json({ ok: false, error: "SESSION_NOT_CANCELLABLE" }, { status: 409 });
      cancelled.durationMs = new Date(cancelled.completedAt ?? Date.now()).getTime() - new Date(cancelled.startedAt ?? Date.now()).getTime();
      await cancelled.save();
      await ImportLog.updateOne({ batchId: sessionId }, { $set: { status: "CANCELLED", completedAt: cancelled.completedAt } });
      return NextResponse.json({ ok: true, cancelled: true });
    }

    const studentCodes = [...new Set((session.stCodes ?? []).map(String).filter(Boolean))];
    const feeCodes = [...new Set((session.feeStCodes ?? []).map(String).filter(Boolean))];
    const importedCodes = [...new Set([...studentCodes, ...feeCodes])];
    const expectedStudents = Number(session.counts?.studentRows ?? 0);
    const expectedFees = Number(session.counts?.feeRows ?? 0);
    const unmatchedSkipped = Number(session.counts?.unmatchedFeesSkipped ?? 0);
    // SYNC deletes every student absent from the workbook. A payment-list-only
    // workbook has no student master, so it must never run in SYNC mode.
    if (session.mode === "SYNC" && expectedStudents === 0) {
      throw new Error("SYNC_GUARD_STUDENT_SHEET_REQUIRED");
    }
    // Only students from the master sheet count towards this guard; fee-only
    // codes are tracked in `feeStCodes` and must not inflate the student count.
    if (expectedStudents > 0 && (!studentCodes.length || studentCodes.length < expectedStudents)) {
      throw new Error("SYNC_GUARD_STUDENT_ROWS_INCOMPLETE");
    }
    const importedFeeCount = importedCodes.length
      ? await FeePayment.countDocuments({
          $or: [{ stCode: { $in: importedCodes } }, { normalizedStCode: { $in: importedCodes } }]
        })
      : 0;
    if (importedCodes.length && importedFeeCount < Math.max(0, expectedFees - unmatchedSkipped)) {
      throw new Error("SYNC_GUARD_FEE_ROWS_INCOMPLETE");
    }

    const locked = await ImportSession.findOneAndUpdate(
      { _id: session._id, status: { $in: ["RUNNING", "PAUSED"] } },
      { $set: { status: "FINALIZING" } },
      { new: true }
    );
    if (!locked) return NextResponse.json({ ok: false, error: "SESSION_NOT_FINALIZABLE" }, { status: 409 });

    let removedStale = 0;
    let removedStaleFees = 0;
    let removedStaleDependents = 0;

    if (session.mode === "SYNC") {
      const staleStudents = await Student.find({
        $nor: [
          { stCode: { $in: importedCodes } },
          { normalizedStCode: { $in: importedCodes } },
          { studentNumber: { $in: importedCodes } }
        ]
      }).select("_id masterId").lean();
      const staleIds = staleStudents.map((student) => student._id);
      const staleMasterIds = [...new Set(staleStudents.map((student) => student.masterId).filter(Boolean))];

      if (staleIds.length) {
        // A SYNC import can remove every student/fee that is absent from the
        // workbook. Snapshot the exact documents first; if the backup cannot be
        // written this throws and no deletion happens.
        const [
          staleStudentDocs,
          staleIdentifierDocs,
          staleEnrollmentDocs,
          staleLegacyEnrollmentDocs,
          staleLegacyPaymentDocs,
          staleIdCardDocs,
          staleLedgerDocs,
          staleMasterDocs,
        ] = await Promise.all([
          Student.find({ _id: { $in: staleIds } }).lean(),
          StudentIdentifier.find({ studentId: { $in: staleIds } }).lean(),
          Enrollment.find({ studentId: { $in: staleIds } }).lean(),
          StudentEnrollment.find({ studentId: { $in: staleIds } }).lean(),
          StudentFeePayment.find({ studentId: { $in: staleIds } }).lean(),
          IdCardIssue.find({ studentId: { $in: staleIds } }).lean(),
          FeeLedgerEntry.find({ studentId: { $in: staleIds } }).lean(),
          staleMasterIds.length
            ? StudentMaster.find({ _id: { $in: staleMasterIds } }).lean()
            : Promise.resolve([]),
        ]);
        await writeDeletionBackup({
          area: "import-sync-stale-students",
          requestedBy: actor.id,
          filters: { sessionId, staleIds, staleMasterIds },
          documents: {
            students: staleStudentDocs,
            identifiers: staleIdentifierDocs,
            enrollments: staleEnrollmentDocs,
            studentEnrollments: staleLegacyEnrollmentDocs,
            planPayments: staleLegacyPaymentDocs,
            idCards: staleIdCardDocs,
            legacyLedgerEntries: staleLedgerDocs,
            masters: staleMasterDocs,
          },
        });

        const [studentDelete, identifierDelete, enrollmentDelete, legacyEnrollmentDelete, legacyPaymentDelete, idCardDelete, ledgerDelete] = await Promise.all([
          Student.deleteMany({ _id: { $in: staleIds } }),
          StudentIdentifier.deleteMany({ studentId: { $in: staleIds } }),
          StudentEnrollment.deleteMany({ studentId: { $in: staleIds } }),
          Enrollment.deleteMany({ studentId: { $in: staleIds } }),
          StudentFeePayment.deleteMany({ studentId: { $in: staleIds } }),
          IdCardIssue.deleteMany({ studentId: { $in: staleIds } }),
          FeeLedgerEntry.collection.deleteMany({ studentId: { $in: staleIds } })
        ]);
        removedStale = studentDelete.deletedCount ?? 0;
        removedStaleDependents = (identifierDelete.deletedCount ?? 0)
          + (enrollmentDelete.deletedCount ?? 0)
          + (legacyEnrollmentDelete.deletedCount ?? 0)
          + (legacyPaymentDelete.deletedCount ?? 0)
          + (idCardDelete.deletedCount ?? 0)
          + (ledgerDelete.deletedCount ?? 0);
        if (staleMasterIds.length) {
          const masterDelete = await StudentMaster.deleteMany({ _id: { $in: staleMasterIds } });
          removedStaleDependents += masterDelete.deletedCount ?? 0;
        }
      }

      const staleFeeFilter = {
        $and: [
          { stCode: { $nin: importedCodes } },
          { normalizedStCode: { $nin: importedCodes } }
        ]
      };
      const staleFeeDocs = await FeePayment.find(staleFeeFilter).lean();
      if (staleFeeDocs.length) {
        await writeDeletionBackup({
          area: "import-sync-stale-fees",
          requestedBy: actor.id,
          filters: { sessionId, importedCodes },
          documents: { feePayments: staleFeeDocs },
        });
      }
      const staleFeeDelete = await FeePayment.deleteMany(staleFeeFilter);
      removedStaleFees = staleFeeDelete.deletedCount ?? 0;
    }

    const allStudents = await Student.find({}).select([
      "_id", "totalFee", "fee", "dob", "fatherName", "address", "primaryPhone", "studentMobile",
      "qualification", "formNo", "gender", "photoUrl", "hasPhoto", "dataIssues"
    ].join(" ")).lean();
    const studentOps = allStudents.map((student) => {
      const existingIssues = Array.isArray(student.dataIssues) ? student.dataIssues.filter((issue) => issue !== "INVALID_DOB" && issue !== "INVALID_GENDER") : [];
      const quality = buildStudentQuality({
        dob: student.dob ?? null,
        fatherName: student.fatherName ?? null,
        address: student.address ?? null,
        primaryPhone: student.primaryPhone || student.studentMobile || null,
        qualification: student.qualification ?? null,
        formNo: student.formNo ?? null,
        gender: student.gender || null,
        photoUrl: student.photoUrl || null,
        hasPhoto: Boolean(student.hasPhoto),
        feePaymentsCount: 0,
        dataIssues: existingIssues
      });
      return {
        updateOne: {
          filter: { _id: student._id },
          update: { $set: {
            missingFields: quality.missingFields,
            dataIssues: quality.dataIssues,
            isProfileComplete: quality.isProfileComplete,
            dataStatus: quality.isProfileComplete ? "COMPLETE" : "INCOMPLETE"
          } }
        }
      };
    });
    if (studentOps.length) await Student.bulkWrite(studentOps as never, { ordered: false });

    const recalculated = await bulkRecalculateStudentFees(importedCodes);

    const completedAt = new Date();
    session.status = "FINALIZED";
    session.completedAt = completedAt;
    session.durationMs = completedAt.getTime() - new Date(session.startedAt).getTime();
    session.counts.matchedFees = Math.max(0, expectedFees - unmatchedSkipped);
    session.counts.staleStudentsDeleted = removedStale;
    session.counts.staleFeesDeleted = removedStaleFees;
    session.counts.staleDependentsDeleted = removedStaleDependents;
    await session.save();

    const stats = {
      ...session.counts,
      removedStale,
      removedStaleFees,
      removedStaleDependents,
      oldDeleted: removedStale + removedStaleFees + removedStaleDependents,
      oldFeesDeleted: removedStaleFees,
      unmatchedSkipped: Number(session.counts?.unmatchedFeesSkipped ?? 0),
      aggregatedStudents: recalculated,
      durationMs: session.durationMs
    };
    await ImportLog.updateOne({ batchId: sessionId }, { $set: { status: "FINALIZED", stats, completedAt, warnings: session.importErrors } });

    return NextResponse.json({ ok: true, summary: stats });
  } catch (error) {
    const message = error instanceof Error ? error.message : "FINALIZE_FAILED";
    if (sessionId) await ImportSession.updateOne({ sessionId, status: "FINALIZING" }, { $set: { status: "FAILED" }, $push: { importErrors: message } }).catch(() => undefined);
    const status = message === "UNAUTHENTICATED" ? 401 : message === "FORBIDDEN" ? 403 : message.startsWith("SYNC_GUARD") ? 409 : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
