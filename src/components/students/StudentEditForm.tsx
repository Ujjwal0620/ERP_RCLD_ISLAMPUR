"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LoaderCircle, Save } from "lucide-react";
import StudentPhotoUploader from "@/components/students/StudentPhotoUploader";

type Props = { studentId: string; name: string; photoUrl: string; photoVersion: number; initial: Record<string, string> };

const fieldKeys = [
  "fullName", "fatherName", "motherName", "gender", "dateOfBirth", "dateOfAdmission", "admissionDate",
  "formNumber", "regnNo", "normalizedStCode", "studentNumber", "idNumber", "registrationNoAec", "aecCode",
  "course", "courseCode", "courseDuration", "category", "religion", "nationality", "state",
  "mobileNumber", "whatsappNumber", "guardianContactNumber", "alternatePhoneNumber", "email",
  "address", "wardVillage", "postOffice", "policeStation", "district", "pinCode",
  "qualification", "lastSchool", "idMarkOne", "idMarkTwo", "signatureUrl", "placeOfIssue",
  "phoneNumbers", "enclosures"
] as const;

export default function StudentEditForm({ studentId, name, photoUrl, photoVersion, initial }: Props) {
  const router = useRouter();
  const [form, setForm] = useState<Record<string, string>>(() => Object.fromEntries(fieldKeys.map(key => [key, initial[key] || ""])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const update = (key: string, value: string) => setForm(current => ({ ...current, [key]: value }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(studentId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save the student record.");
      setSaved(true);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save the student record.");
    } finally {
      setBusy(false);
    }
  }

  const input = (key: string, label: string, type = "text", className = "") => <label className={className}>{label}<input type={type} value={form[key] || ""} onChange={event => update(key, event.target.value)}/></label>;

  return <section>
    <div className="page-heading"><div><span className="eyebrow">STUDENT 360 / EDIT PROFILE</span><h1>{name || "Edit student"}</h1><p>Update the details used by the student profile, ID card and printable registration form.</p></div><Link className="date-chip profile-back" href={`/dashboard/students/${studentId}`}><ArrowLeft size={14}/> Back to profile</Link></div>
    <form className="student-form" onSubmit={submit}>
      <div className="form-section-title">Photo</div>
      <StudentPhotoUploader studentId={studentId} name={name} photoUrl={photoUrl} photoVersion={photoVersion}/>
      <div className="form-section-title">Identity and admission</div>
      <div className="student-form-grid">
        {input("fullName", "Student full name *")}{input("fatherName", "Father / guardian name")}{input("motherName", "Mother's name")}
        <label>Gender<select value={form.gender || "UNSPECIFIED"} onChange={event => update("gender", event.target.value)}><option value="UNSPECIFIED">Not specified</option><option value="M">Male</option><option value="F">Female</option><option value="OTHER">Other</option></select></label>
        {input("dateOfBirth", "Date of birth", "date")}{input("admissionDate", "Admission date", "date")}{input("dateOfAdmission", "Admission date (legacy text)")}
        {input("formNumber", "Form number")}{input("regnNo", "Registration number")}{input("normalizedStCode", "Student code")}
        {input("studentNumber", "Student number")}{input("idNumber", "ID / Aadhaar number")}{input("registrationNoAec", "AEC / registration number")}
        {input("aecCode", "AEC code")}{input("category", "Category")}{input("religion", "Religion")}
        {input("nationality", "Nationality")}{input("state", "State")}{input("placeOfIssue", "Place of issue")}
      </div>
      <div className="form-section-title">Course and qualification</div>
      <div className="student-form-grid">
        {input("course", "Course")}{input("courseCode", "Course code")}{input("courseDuration", "Course duration")}
        {input("qualification", "Qualification")}{input("lastSchool", "Last school / college")}
      </div>
      <div className="form-section-title">Contact and address</div>
      <div className="student-form-grid">
        {input("mobileNumber", "Mobile number", "tel")}{input("whatsappNumber", "WhatsApp number", "tel")}{input("guardianContactNumber", "Guardian contact", "tel")}
        {input("alternatePhoneNumber", "Alternate phone", "tel")}{input("email", "Email", "email")}
        <label className="form-full">Phone numbers (comma separated)<textarea rows={2} value={form.phoneNumbers || ""} onChange={event => update("phoneNumbers", event.target.value)}/></label>
        <label className="form-full">Address<textarea rows={3} value={form.address || ""} onChange={event => update("address", event.target.value)}/></label>
        {input("wardVillage", "Village / ward")}{input("postOffice", "Post office")}{input("policeStation", "Police station")}
        {input("district", "District")}{input("pinCode", "PIN code")}
      </div>
      <div className="form-section-title">Registration form details</div>
      <div className="student-form-grid">
        {input("idMarkOne", "Identification mark 1")}{input("idMarkTwo", "Identification mark 2")}{input("signatureUrl", "Signature image URL")}
        <label className="form-full">Enclosures (comma separated)<textarea rows={2} value={form.enclosures || ""} onChange={event => update("enclosures", event.target.value)}/></label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {saved && <div className="notice-panel"><b>Saved</b><p>The student record was updated.</p></div>}
      <div className="form-actions"><Link href={`/dashboard/students/${studentId}`} className="secondary-action">Cancel</Link><button className="primary-action" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16}/> : <Save size={16}/>} Save changes</button></div>
    </form>
  </section>;
}
