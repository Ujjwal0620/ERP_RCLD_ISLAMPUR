import { FieldProps, text } from "./fieldTypes";

export type ReferralOption = { id: string; name: string; marketingEmployeeName: string; status?: string };

export default function StudentIdentityRegistrationFields({ form, setField, disabled = false, referrals = [] }: FieldProps & { referrals?: ReferralOption[] }) {
  const selected = text(form.referralId);
  return <div className="student-form-grid">
    <label>AEC Code<input disabled={disabled} value={text(form.aecCode)} onChange={event => setField("aecCode", event.target.value)} /></label>
    <label>Course and course code<input disabled={disabled} value={text(form.courseAndCode)} onChange={event => setField("courseAndCode", event.target.value)} placeholder="e.g. Computer Science (CS101)" /></label>
    <label>Registration No. (AEC)<input disabled={disabled} value={text(form.regnNo || form.studentNumber)} onChange={event => setField("regnNo", event.target.value)} /></label>
    <label>Date<input disabled={disabled} type="date" value={text(form.admissionDateInput)} onChange={event => setField("admissionDateInput", event.target.value)} /></label>
    <label>Referral / Marketing Source
      <select
        disabled={disabled}
        value={selected}
        onChange={event => {
          const id = event.target.value;
          setField("referralId", id);
          const ref = referrals.find((r) => r.id === id);
          if (ref) {
            setField("referralName", ref.name);
            setField("marketingEmployeeId", "");
            setField("marketingEmployeeName", ref.marketingEmployeeName || "");
            setField("reference", ref.name);
          } else if (!id) {
            setField("referralName", "");
            setField("marketingEmployeeName", "");
            // leave reference as typed manual value
          }
        }}
      >
        <option value="">— No referral / manual —</option>
        {referrals.map((r) => (
          <option key={r.id} value={r.id}>{r.name}{r.marketingEmployeeName ? ` (${r.marketingEmployeeName})` : ""}{r.status === "Inactive" ? " [Inactive]" : ""}</option>
        ))}
      </select>
    </label>
    <label>Reference (manual / display)<input disabled={disabled} value={text(form.reference)} onChange={event => { setField("reference", event.target.value); if (!selected) setField("referralName", event.target.value); }} /></label>
    <label>Form No.<input disabled={disabled} value={text(form.formNo)} onChange={event => setField("formNo", event.target.value)} /></label>
    <label className="form-full">Registration No. (HO)<input disabled={disabled} value={text(form.registrationNoHo)} onChange={event => setField("registrationNoHo", event.target.value)} /></label>
  </div>;
}
