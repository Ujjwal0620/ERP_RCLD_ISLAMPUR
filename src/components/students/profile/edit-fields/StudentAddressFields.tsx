import { FieldProps, text } from "./fieldTypes";
import StudentPermanentAddress from "../StudentPermanentAddress";

const fields: Array<[string, string]> = [
  ["Town / Ward / Village", "presentAddress"],
  ["Post Office", "postOffice"],
  ["Police Station", "policeStation"],
  ["District", "district"],
  ["State", "state"],
  ["Pin", "pin"],
  ["Nearest Landmark", "nearestLandmark"]
];

export default function StudentAddressFields({ form, setField, disabled = false }: FieldProps) {
  return <>
    <div className="form-section-title">Present Address</div>
    <div className="student-form-grid">
      {fields.map(([label, key]) => <label key={key}>{label}<input disabled={disabled} value={text(form[key])} onChange={event => setField(key, event.target.value)} /></label>)}
      <label className="form-full"><input type="checkbox" disabled={disabled} checked={form.sameAsPresentAddress !== false} onChange={event => setField("sameAsPresentAddress", event.target.checked)} /> Permanent address is the same as present address</label>
    </div>
    {form.sameAsPresentAddress === false && <StudentPermanentAddress form={form} setField={setField} disabled={disabled} />}
  </>;
}
