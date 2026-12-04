import { text } from "./edit-fields/fieldTypes";
import RegistrationPrintButton from "@/components/students/RegistrationPrintButton";
import StudentPhotoUploader from "@/components/students/StudentPhotoUploader";

type Props = {
  studentId: string;
  student: Record<string, unknown>;
  enrollment?: Record<string, unknown> | null;
  identifierCode?: string;
  photoUrl?: string;
  photoVersion?: number;
};

export default function StudentProfileHero({
  studentId,
  student,
  enrollment = null,
  identifierCode = "",
  photoUrl = "",
  photoVersion = 0,
}: Props) {
  const name =
    text(student.applicantName || student.fullName || student.name) ||
    "Name not recorded";
  return (
    <div className="content-card profile-hero">
      <StudentPhotoUploader
        studentId={studentId}
        name={name}
        photoUrl={photoUrl}
        photoVersion={photoVersion}
        compact
      />
      <div className="profile-hero-copy">
        <span className="eyebrow">STUDENT PROFILE</span>
        <h2>{name}</h2>
        <p>
          {text(student.courseName || student.course) || "Course not assigned"}{" "}
          ·{" "}
          {identifierCode ||
            text(student.regnNo || student.studentNumber) ||
            "No identifier"}
        </p>
      </div>
      <RegistrationPrintButton
        student={student}
        enrollment={enrollment}
        identifierCode={identifierCode}
        photoUrl={photoUrl}
      />
    </div>
  );
}
