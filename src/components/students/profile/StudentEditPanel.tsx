"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Save } from "lucide-react";
import { normalizeEnclosures } from "@/features/students/print/studentForPrint";
import { text } from "./edit-fields/fieldTypes";
import type { FormValues, SetField } from "./edit-fields/fieldTypes";
import StudentIdentityRegistrationFields from "./edit-fields/StudentIdentityRegistrationFields";
import StudentPersonalInfoFields from "./edit-fields/StudentPersonalInfoFields";
import StudentAddressFields from "./edit-fields/StudentAddressFields";
import StudentContactFields from "./edit-fields/StudentContactFields";
import StudentQualificationFields from "./edit-fields/StudentQualificationFields";
import StudentEnclosureFields from "./edit-fields/StudentEnclosureFields";
import StudentFooterFields from "./edit-fields/StudentFooterFields";
import StudentPhotoUploader from "@/components/students/StudentPhotoUploader";

type Props = {
  studentId: string;
  student: Record<string, unknown>;
  enrollment?: Record<string, unknown> | null;
  photoUrl?: string;
  photoVersion?: number;
};

const isoDate = (value: unknown) => value ? new Date(String(value)).toISOString().slice(0, 10) : "";

export default function StudentEditPanel({ studentId, student, enrollment = null, photoUrl = "", photoVersion = 0 }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState<FormValues>({
    ...student,
    applicantName: text(student.applicantName || student.fullName),
    fatherOrHusbandName: text(student.fatherOrHusbandName || student.fatherName),
    fatherName: text(student.fatherName || student.fatherOrHusbandName),
    sex: text(student.sex || student.gender),
    gender: text(student.gender || student.sex),
    courseAndCode: enrollment?.courseNameSnapshot && enrollment?.courseCode ? `${text(enrollment.courseNameSnapshot)} (${text(enrollment.courseCode)})` : text(student.courseName),
    admissionDateInput: isoDate(student.admissionDate || student.dateOfAdmission),
    dateOfBirthInput: isoDate(student.dateOfBirth || student.dob),
    declarationDateInput: isoDate(student.declarationDate),
    declarationPlace: text(student.declarationPlace) || "Islampur",
    qualifications: Array.isArray(student.qualifications) && student.qualifications.length ? student.qualifications : [{ examCourse: "", collegeInstitute: "", boardUniversity: "", year: "", percentage: "" }, { examCourse: "", collegeInstitute: "", boardUniversity: "", year: "", percentage: "" }],
    enclosures: normalizeEnclosures(student.enclosures)
  });
  const setField: SetField = (key, value) => setForm(current => ({ ...current, [key]: value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const courseText = text(form.courseAndCode).trim();
    const courseMatch = courseText.match(/^(.*?)\s*\(([^)]+)\)$/);
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(studentId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          fullName: text(form.applicantName),
          fatherName: text(form.fatherOrHusbandName),
          fatherOrHusbandName: text(form.fatherOrHusbandName),
          dateOfBirth: text(form.dateOfBirthInput),
          admissionDate: text(form.admissionDateInput),
          declarationDate: text(form.declarationDateInput),
          courseName: courseMatch ? courseMatch[1] : courseText,
          courseCode: courseMatch ? courseMatch[2] : text(student.courseCode),
          qualifications: form.qualifications,
          enclosures: form.enclosures
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(text(data.error) || "Unable to save changes.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save changes.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="student-form" onSubmit={submit}>
    <div className="form-section-title">Photograph</div>
    <StudentPhotoUploader studentId={studentId} name={text(form.applicantName) || "Student"} photoUrl={photoUrl} photoVersion={photoVersion} />
    <div className="form-section-title">Office / Registration Details</div>
    <StudentIdentityRegistrationFields form={form} setField={setField} />
    <div className="form-section-title">Applicant Details</div>
    <StudentPersonalInfoFields form={form} setField={setField} />
    <StudentAddressFields form={form} setField={setField} />
    <div className="form-section-title">Contact Details</div>
    <StudentContactFields form={form} setField={setField} />
    <div className="form-section-title">Qualification Details</div>
    <StudentQualificationFields form={form} setField={setField} />
    <div className="form-section-title">Enclosures</div>
    <StudentEnclosureFields form={form} setField={setField} />
    <div className="form-section-title">Declaration</div>
    <StudentFooterFields form={form} setField={setField} studentId={studentId} />
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="form-actions"><button className="primary-action" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />} Save changes</button></div>
  </form>;
}
