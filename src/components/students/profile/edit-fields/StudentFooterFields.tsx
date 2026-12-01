"use client";
import { text, type SetField } from "./fieldTypes";
import { uploadStudentPhoto } from "@/lib/student-upload";

type Props = { form: Record<string, unknown>; setField: SetField; disabled?: boolean; studentId?: string };

export default function StudentFooterFields({ form, setField, disabled = false, studentId = "" }: Props) {
  return <div className="student-form-grid">
    <label>Date<input type="date" disabled={disabled} value={text(form.declarationDateInput)} onChange={event => setField("declarationDateInput", event.target.value)} /></label>
    <label>Place<input disabled={disabled} value={text(form.declarationPlace) || "Islampur"} onChange={event => setField("declarationPlace", event.target.value)} /></label>
    <label className="form-full">Student Signature
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} onChange={async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        try { setField("signatureUrl", await uploadStudentPhoto(file, "signature", studentId)); }
        catch { setField("signatureUrl", ""); }
      }} />
      {form.signatureUrl ? <img src={text(form.signatureUrl)} alt="Signature" style={{ maxHeight: 40, marginTop: 6 }} /> : null}
    </label>
  </div>;
}
