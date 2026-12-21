import { connectToDatabase } from "@/lib/db";
import Batch from "@/models/Batch";
import Course from "@/models/Course";
import Employee from "@/models/Employee";
import Enrollment from "@/models/Enrollment";
import FeePayment from "@/models/FeePayment";
import ImportConflict from "@/models/ImportConflict";
import Student from "@/models/Student";
import StudentFee from "@/models/StudentFee";
import StudentIdentifier from "@/models/StudentIdentifier";
import User from "@/models/User";

type IndexSpec = {
  collection: { createIndex: (keys: Record<string, 1 | -1>, options?: Record<string, unknown>) => Promise<unknown> };
  keys: Record<string, 1 | -1>;
  options?: Record<string, unknown>;
  label: string;
};

function specs(): IndexSpec[] {
  return [
    // Student hot paths (directory filters/sorts, dashboard counts, lookups)
    { collection: Student.collection, keys: { stCode: 1 }, options: { name: "student_stcode_lookup" }, label: "Student.stCode" },
    { collection: Student.collection, keys: { batchId: 1, status: 1 }, options: { name: "student_batch_status" }, label: "Student.batchId+status" },
    { collection: Student.collection, keys: { status: 1, createdAt: -1 }, options: { name: "student_status_createdAt" }, label: "Student.status+createdAt" },
    { collection: Student.collection, keys: { admissionDate: -1 }, options: { name: "student_admissionDate_desc" }, label: "Student.admissionDate" },
    { collection: Student.collection, keys: { referralId: 1 }, options: { name: "student_referralId" }, label: "Student.referralId" },
    { collection: Student.collection, keys: { studentNumber: 1 }, options: { name: "student_number_lookup", partialFilterExpression: { studentNumber: { $type: "string", $gt: "" } } }, label: "Student.studentNumber" },
    { collection: Student.collection, keys: { normalizedStCode: 1 }, options: { name: "student_normalized_code_lookup", partialFilterExpression: { normalizedStCode: { $type: "string", $gt: "" } } }, label: "Student.normalizedStCode" },
    { collection: Student.collection, keys: { studentCode: 1 }, options: { name: "student_code_lookup", partialFilterExpression: { studentCode: { $type: "string", $gt: "" } } }, label: "Student.studentCode" },
    { collection: Student.collection, keys: { status: 1, archived: 1, isProfileComplete: 1 }, options: { name: "student_visible_profile_health" }, label: "Student.visible.profile" },
    { collection: Student.collection, keys: { status: 1, archived: 1, hasFeesMapped: 1 }, options: { name: "student_visible_fee_health" }, label: "Student.visible.fee" },
    { collection: Student.collection, keys: { status: 1, archived: 1, feePaymentsCount: 1 }, options: { name: "student_visible_fee_count" }, label: "Student.visible.feeCount" },
    { collection: Student.collection, keys: { courseName: 1 }, options: { name: "student_course_name" }, label: "Student.courseName" },
    { collection: Student.collection, keys: { batchCode: 1 }, options: { name: "student_batch_code" }, label: "Student.batchCode" },

    // StudentIdentifier / Enrollment (lookup paths)
    { collection: StudentIdentifier.collection, keys: { studentId: 1, isPrimary: -1 }, options: { name: "student_identifier_student_primary" }, label: "StudentIdentifier.studentId+isPrimary" },
    { collection: Enrollment.collection, keys: { studentId: 1, status: 1 }, options: { name: "enrollment_student_status" }, label: "Enrollment.studentId+status" },
    { collection: Enrollment.collection, keys: { courseNameSnapshot: 1, status: 1 }, options: { name: "enrollment_course_status" }, label: "Enrollment.course+status" },

    // FeePayment hot paths (dashboard/report/payment list)
    { collection: FeePayment.collection, keys: { paymentDate: -1 }, options: { name: "fee_payment_date_desc" }, label: "FeePayment.paymentDate" },
    { collection: FeePayment.collection, keys: { studentId: 1, paymentDate: -1 }, options: { name: "fee_payment_student_date" }, label: "FeePayment.studentId+paymentDate" },
    { collection: FeePayment.collection, keys: { stCode: 1, paymentDate: -1 }, options: { name: "fee_payment_stcode_date" }, label: "FeePayment.stCode+paymentDate" },
    { collection: FeePayment.collection, keys: { mrNo: 1 }, options: { name: "fee_payment_mrno" }, label: "FeePayment.mrNo" },

    // StudentFee
    { collection: StudentFee.collection, keys: { studentId: 1 }, options: { name: "student_fee_studentId" }, label: "StudentFee.studentId" },
    { collection: StudentFee.collection, keys: { stCode: 1 }, options: { name: "student_fee_stcode" }, label: "StudentFee.stCode" },

    // Batch / schedule
    { collection: Batch.collection, keys: { status: 1, createdAt: -1 }, options: { name: "batch_status_createdAt" }, label: "Batch.status+createdAt" },
    { collection: Batch.collection, keys: { batchCode: 1 }, options: { name: "batch_batchCode_lookup" }, label: "Batch.batchCode" },
    { collection: Batch.collection, keys: { facultyId: 1 }, options: { name: "batch_facultyId" }, label: "Batch.facultyId" },
    { collection: Batch.collection, keys: { code: 1 }, options: { name: "batch_code_lookup" }, label: "Batch.code" },

    // Import conflicts
    { collection: ImportConflict.collection, keys: { status: 1, createdAt: -1 }, options: { name: "import_conflict_open_recent" }, label: "ImportConflict.status+createdAt" },

    // Course / Employee / User
    { collection: Course.collection, keys: { code: 1 }, options: { name: "course_code_lookup" }, label: "Course.code" },
    { collection: Employee.collection, keys: { status: 1 }, options: { name: "employee_status" }, label: "Employee.status" },
    { collection: User.collection, keys: { email: 1 }, options: { name: "user_email_lookup" }, label: "User.email" },
    { collection: User.collection, keys: { username: 1 }, options: { name: "user_username_lookup", sparse: true }, label: "User.username" },
    { collection: User.collection, keys: { status: 1 }, options: { name: "user_status" }, label: "User.status" },
  ];
}

let ensured = false;
let pending: Promise<{ ok: number; skipped: number }> | null = null;

async function createAll() {
  const results = await Promise.allSettled(
    specs().map(async (spec) => {
      await spec.collection.createIndex(spec.keys, { background: true, ...(spec.options ?? {}) });
      return spec.label;
    }),
  );
  let ok = 0;
  let skipped = 0;
  for (const result of results) {
    if (result.status === "fulfilled") ok += 1;
    else {
      skipped += 1;
      // Never throw: existing/conflicting indexes must not block runtime.
      console.warn("[db-indexes] skipped index", {
        message: result.reason instanceof Error ? result.reason.message : String(result.reason),
      });
    }
  }
  return { ok, skipped };
}

/**
 * Startup-safe additive index ensure. Never drops indexes, never syncIndexes().
 * Safe to call repeatedly; createIndex is a no-op when equivalent index exists.
 */
export async function ensureCanonicalIndexDefinitions(): Promise<void> {
  if (ensured) return;
  if (!pending) {
    pending = connectToDatabase()
      .then(createAll)
      .then((res) => {
        ensured = true;
        return res;
      })
      .catch((err) => {
        pending = null;
        throw err;
      });
  }
  await pending;
}

/**
 * Manual/CLI entry point. Connects and ensures additive indexes.
 */
export async function ensureDbIndexes(): Promise<{ ok: number; skipped: number }> {
  await connectToDatabase();
  const res = await createAll();
  ensured = true;
  return res;
}
