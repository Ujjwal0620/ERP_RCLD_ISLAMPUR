import { FieldProps, text } from "./fieldTypes";

const blank = { examCourse: "", collegeInstitute: "", boardUniversity: "", year: "", percentage: "" };

export default function StudentQualificationFields({ form, setField, disabled = false }: FieldProps) {
  const rows = Array.isArray(form.qualifications) && form.qualifications.length ? form.qualifications as Record<string, unknown>[] : [blank];
  const row = rows[0] || blank;
  const update = (key: string, input: string) => setField("qualifications", [{ ...row, [key]: input }]);
  return <div className="student-form-grid qualification-entry">
    <label>Class / Course<input disabled={disabled} value={text(row.examCourse)} onChange={event => update("examCourse", event.target.value)} /></label>
    <label>Institute / School<input disabled={disabled} value={text(row.collegeInstitute)} onChange={event => update("collegeInstitute", event.target.value)} /></label>
    <label>Board / University<input disabled={disabled} value={text(row.boardUniversity)} onChange={event => update("boardUniversity", event.target.value)} /></label>
    <label>Year<input disabled={disabled} value={text(row.year)} onChange={event => update("year", event.target.value)} /></label>
    <label>Percentage<input disabled={disabled} value={text(row.percentage)} onChange={event => update("percentage", event.target.value)} /></label>
  </div>;
}
