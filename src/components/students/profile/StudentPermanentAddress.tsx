import { FieldProps, text } from "./edit-fields/fieldTypes";

const fields: Array<[string, string]> = [
  ["Permanent Town / Village", "permanentAddress"],
  ["Permanent Post Office", "permanentPostOffice"],
  ["Permanent Police Station", "permanentPoliceStation"],
  ["Permanent District", "permanentDistrict"],
  ["Permanent State", "permanentState"],
  ["Permanent Pin", "permanentPin"],
  ["Permanent Nearest Landmark", "permanentNearestLandmark"],
];

export default function StudentPermanentAddress({
  form,
  setField,
  disabled = false,
}: FieldProps) {
  return (
    <div className="student-form-grid">
      {fields.map(([label, key]) => (
        <label key={key}>
          {label}
          <input
            disabled={disabled}
            value={text(form[key])}
            onChange={(event) => setField(key, event.target.value)}
          />
        </label>
      ))}
    </div>
  );
}
