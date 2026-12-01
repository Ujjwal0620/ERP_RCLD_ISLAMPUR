import { FieldProps, text } from "./fieldTypes";

export default function StudentPersonalInfoFields({ form, setField, disabled = false }: FieldProps) {
  return <div className="student-form-grid">
    <label>Full Name<input disabled={disabled} required value={text(form.applicantName || form.fullName)} onChange={event => setField("applicantName", event.target.value)} /></label>
    <label>Father&apos;s / Guardian&apos;s Name<input disabled={disabled} value={text(form.fatherOrHusbandName || form.fatherName)} onChange={event => { setField("fatherOrHusbandName", event.target.value); setField("fatherName", event.target.value); }} /></label>
    <label>Mother&apos;s Name<input disabled={disabled} value={text(form.motherName)} onChange={event => setField("motherName", event.target.value)} /></label>
    <label>Date of Birth<input disabled={disabled} type="date" value={text(form.dateOfBirthInput)} onChange={event => setField("dateOfBirthInput", event.target.value)} /></label>
    <label>Nationality<input disabled={disabled} value={text(form.nationality) || "Indian"} onChange={event => setField("nationality", event.target.value)} /></label>
    <label>Gender<select disabled={disabled} value={text(form.sex || form.gender)} onChange={event => { setField("sex", event.target.value); setField("gender", event.target.value); }}><option value="">Select</option><option value="M">Male</option><option value="F">Female</option><option value="O">Other</option><option value="UNSPECIFIED">Prefer not to say</option></select></label>
    <label className="form-full">Aadhaar No.<input disabled={disabled} value={text(form.aadhaarNumber)} onChange={event => setField("aadhaarNumber", event.target.value)} /></label>
  </div>;
}
