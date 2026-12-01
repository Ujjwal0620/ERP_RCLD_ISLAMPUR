import { FieldProps, record } from "./fieldTypes";

const items: Array<[string, string]> = [
  ["Passport Size Photograph", "stampPhoto"],
  ["Aadhaar / Birth Certificate", "aadharBirthCert"],
  ["Marksheet / Certificate", "marksheetCertificate"],
  ["Qualifying Certificates", "qualifyingCertificates"],
  ["Matric Admit Card", "matricAdmitCard"]
];

export default function StudentEnclosureFields({ form, setField, disabled = false }: FieldProps) {
  const enclosures = record(form.enclosures);
  return <div className="student-form-grid">
    {items.map(([label, key]) => <label key={key}><input type="checkbox" disabled={disabled} checked={enclosures[key] === true} onChange={event => setField("enclosures", { ...enclosures, [key]: event.target.checked })} /> {label}</label>)}
  </div>;
}
