import { FieldProps, text } from "./fieldTypes";

export default function StudentContactFields({ form, setField, disabled = false }: FieldProps) {
  return <div className="student-form-grid">
    <label>Student Mobile No.<input disabled={disabled} value={text(form.mobileNumber || form.studentMobile)} onChange={event => { setField("mobileNumber", event.target.value); setField("studentMobile", event.target.value); }} /></label>
    <label>Guardian Mobile No.<input disabled={disabled} value={text(form.guardianContactNumber)} onChange={event => setField("guardianContactNumber", event.target.value)} /></label>
    <label>Whatsapp Number<input disabled={disabled} value={text(form.whatsappNumber)} onChange={event => setField("whatsappNumber", event.target.value)} /></label>
    <label>Email Address<input disabled={disabled} type="email" value={text(form.email)} onChange={event => setField("email", event.target.value)} /></label>
  </div>;
}
