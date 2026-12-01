import { FieldProps, text } from "./fieldTypes";

export default function StudentIdentityRegistrationFields({ form, setField, disabled = false }: FieldProps) {
  return <div className="student-form-grid">
    <label>AEC Code<input disabled={disabled} value={text(form.aecCode)} onChange={event => setField("aecCode", event.target.value)} /></label>
    <label>Course and course code<input disabled={disabled} value={text(form.courseAndCode)} onChange={event => setField("courseAndCode", event.target.value)} placeholder="e.g. Computer Science (CS101)" /></label>
    <label>Registration No. (AEC)<input disabled={disabled} value={text(form.regnNo || form.studentNumber)} onChange={event => setField("regnNo", event.target.value)} /></label>
    <label>Date<input disabled={disabled} type="date" value={text(form.admissionDateInput)} onChange={event => setField("admissionDateInput", event.target.value)} /></label>
    <label>Reference<input disabled={disabled} value={text(form.reference)} onChange={event => setField("reference", event.target.value)} /></label>
    <label>Form No.<input disabled={disabled} value={text(form.formNo)} onChange={event => setField("formNo", event.target.value)} /></label>
    <label className="form-full">Registration No. (HO)<input disabled={disabled} value={text(form.registrationNoHo)} onChange={event => setField("registrationNoHo", event.target.value)} /></label>
  </div>;
}
