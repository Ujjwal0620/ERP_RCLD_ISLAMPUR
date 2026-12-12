"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Printer, Save } from "lucide-react";
import StudentIdentityRegistrationFields from "@/components/students/profile/edit-fields/StudentIdentityRegistrationFields";
import StudentPersonalInfoFields from "@/components/students/profile/edit-fields/StudentPersonalInfoFields";
import StudentAddressFields from "@/components/students/profile/edit-fields/StudentAddressFields";
import StudentContactFields from "@/components/students/profile/edit-fields/StudentContactFields";
import StudentQualificationFields from "@/components/students/profile/edit-fields/StudentQualificationFields";
import StudentEnclosureFields from "@/components/students/profile/edit-fields/StudentEnclosureFields";
import { text, type FormValues, type SetField } from "@/components/students/profile/edit-fields/fieldTypes";
import RCLDLogo from "@/components/RCLDLogo";
import { printStudentForm } from "@/features/students/print/printStudentForm";
import { toPrintableStudent } from "@/features/students/print/studentForPrint";
import { istDateKey } from "@/lib/ist-date";
import { uploadStudentPhoto } from "@/lib/student-upload";

const today = () => istDateKey(new Date());
const blankQualification = { examCourse: "", collegeInstitute: "", boardUniversity: "", year: "", percentage: "" };

type ReferralOption = { id: string; name: string; marketingEmployeeName: string; status?: string };

const initialForm: FormValues = {
  aecCode: "RCLD/ISL-001",
  courseAndCode: "",
  regnNo: "",
  admissionDateInput: today(),
  reference: "",
  referralId: "",
  referralName: "",
  marketingEmployeeId: "",
  marketingEmployeeName: "",
  formNo: "",
  registrationNoHo: "",
  applicantName: "",
  fatherOrHusbandName: "",
  fatherName: "",
  motherName: "",
  dateOfBirthInput: "",
  nationality: "Indian",
  sex: "",
  gender: "",
  aadhaarNumber: "",
  photoUrl: "",
  presentAddress: "",
  village: "",
  postOffice: "",
  policeStation: "",
  district: "",
  state: "",
  pin: "",
  nearestLandmark: "",
  sameAsPresentAddress: true,
  permanentAddress: "",
  permanentPostOffice: "",
  permanentPoliceStation: "",
  permanentDistrict: "",
  permanentState: "",
  permanentPin: "",
  permanentNearestLandmark: "",
  mobileNumber: "",
  studentMobile: "",
  guardianContactNumber: "",
  whatsappNumber: "",
  email: "",
  qualifications: [{ ...blankQualification }],
  enclosures: { stampPhoto: false, aadharBirthCert: false, marksheetCertificate: false, qualifyingCertificates: false, matricAdmitCard: false },
  declarationDateInput: today(),
  declarationPlace: "Islampur"
};

function splitCourse(input: string) {
  const match = input.trim().match(/^(.*?)\s*\(([^)]+)\)$/);
  return match ? { courseName: match[1], courseCode: match[2] } : { courseName: input.trim(), courseCode: "" };
}

export default function RegisterStudentPage() {
  const router = useRouter();
  const [form, setForm] = useState<FormValues>(initialForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [referrals, setReferrals] = useState<ReferralOption[]>([]);
  const setField: SetField = (key, value) => setForm(current => ({ ...current, [key]: value }));

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/referrals?activeOnly=1", { cache: "no-store" });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; items?: ReferralOption[] };
        if (res.ok && data.ok && Array.isArray(data.items)) setReferrals(data.items);
      } catch {
        // non-blocking; manual reference entry remains available
      }
    })();
  }, []);

  const payload = (): FormValues => {
    const course = splitCourse(text(form.courseAndCode));
    return {
      ...form,
      fullName: text(form.applicantName),
      fatherName: text(form.fatherOrHusbandName) || text(form.fatherName),
      fatherOrHusbandName: text(form.fatherOrHusbandName) || text(form.fatherName),
      gender: text(form.sex),
      sex: text(form.sex),
      dateOfBirth: text(form.dateOfBirthInput),
      admissionDate: text(form.admissionDateInput),
      declarationDate: text(form.declarationDateInput),
      courseName: course.courseName,
      courseCode: course.courseCode,
      mobileNumber: text(form.mobileNumber),
      studentMobile: text(form.mobileNumber),
      identifier: text(form.regnNo) || text(form.formNo)
    };
  };

  const preview = () => {
    const data = payload();
    printStudentForm(toPrintableStudent(data, null, text(form.regnNo), text(form.photoUrl)));
  };

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/students", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload()) });
      const data = await response.json();
      if (!response.ok) throw new Error(text(data.error) || "Unable to register the student.");
      // Print from the dedicated page instead of calling window.open after an
      // await: browsers treat that as a popup and silently block the form.
      router.push(`/dashboard/students/${data.id}/registration-print`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to register the student.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="student-form rcld-registration-page" onSubmit={submit}>
    <div className="page-heading">
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <RCLDLogo style={{ width: 48, height: 48 }} />
        <div><span className="eyebrow">RCLD ISLAMPUR / ADMISSIONS</span><h1>Register Student</h1><p>Edit directly on the official form. Every field is optional and the print output matches the preview.</p></div>
      </div>
      <button type="button" className="secondary-action" onClick={preview}><Printer size={15} /> Print Preview</button>
    </div>

    <div className="rcld-form-wysiwyg">
      <header className="rcld-wysiwyg-head">
        <RCLDLogo style={{ width: 62, height: 62 }} />
        <div className="rcld-wysiwyg-titles">
          <b>RASHTRIYA COMPUTER LITERACY DRIVE</b>
          <span>RCLD / ISLAMPUR</span>
          <h2>STUDENT REGISTRATION FORM</h2>
        </div>
        <div className="rcld-wysiwyg-code">
          <span>AEC CODE</span>
          <b>RCLD/ISL-001</b>
          <small>Deshbandhu Para, Islampur</small>
        </div>
      </header>

      <section className="rcld-wysiwyg-section">
        <div className="rcld-wysiwyg-bar"><b>1</b><span>Office / Registration Details</span></div>
        <StudentIdentityRegistrationFields form={form} setField={setField} referrals={referrals} />
      </section>

      <section className="rcld-wysiwyg-section">
        <div className="rcld-wysiwyg-bar"><b>2</b><span>Applicant Details</span></div>
        <div className="rcld-wysiwyg-applicant">
          <label className="rcld-wysiwyg-photo">
            <span>Passport Size Photograph</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={async event => {
              const file = event.target.files?.[0];
              if (!file) return;
              try { setField("photoUrl", await uploadStudentPhoto(file, "photo")); }
              catch (caught) { setError(caught instanceof Error ? caught.message : "Unable to upload photo."); }
            }} />
            {form.photoUrl ? <img src={text(form.photoUrl)} alt="Student" /> : <span className="rcld-wysiwyg-photo-empty">Photo</span>}
          </label>
          <div className="rcld-wysiwyg-fields"><StudentPersonalInfoFields form={form} setField={setField} /></div>
        </div>
      </section>

      <section className="rcld-wysiwyg-section">
        <div className="rcld-wysiwyg-bar"><b>3</b><span>Address Details</span></div>
        <StudentAddressFields form={form} setField={setField} />
      </section>

      <section className="rcld-wysiwyg-section">
        <div className="rcld-wysiwyg-bar"><b>4</b><span>Contact Details</span></div>
        <StudentContactFields form={form} setField={setField} />
      </section>

      <section className="rcld-wysiwyg-section">
        <div className="rcld-wysiwyg-bar"><b>5</b><span>Qualification Details</span></div>
        <StudentQualificationFields form={form} setField={setField} />
      </section>

      <section className="rcld-wysiwyg-section">
        <div className="rcld-wysiwyg-bar"><b>6</b><span>Enclosures</span></div>
        <StudentEnclosureFields form={form} setField={setField} />
      </section>

      <section className="rcld-wysiwyg-section">
        <div className="rcld-wysiwyg-bar"><b>7</b><span>Declaration</span></div>
        <div className="student-form-grid">
          <label>Date<input type="date" value={text(form.declarationDateInput)} onChange={event => setField("declarationDateInput", event.target.value)} /></label>
          <label>Place<input value={text(form.declarationPlace)} onChange={event => setField("declarationPlace", event.target.value)} /></label>
          <label className="form-full rcld-wysiwyg-sign">Student Signature<span /></label>
        </div>
      </section>
    </div>

    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="form-actions">
      <button className="primary-action" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <Save size={16} />} Save Registration</button>
    </div>
  </form>;
}
