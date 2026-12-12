import type { ReactNode } from "react";
import { formatStudentDate } from "@/lib/student-date";
import { normalizeEnclosures, normalizeQualifications } from "@/features/students/print/studentForPrint";
import { text, record } from "./edit-fields/fieldTypes";

type Props = { student: Record<string, unknown>; enrollment?: Record<string, unknown> | null };

const value = (...values: unknown[]) => values.map(text).find(Boolean) || "";
const display = (input: unknown) => value(input) || "—";
const detail = (label: string, input: unknown) => <div className="profile-detail"><span>{label}</span><strong>{display(input)}</strong></div>;
const section = (title: string, children: ReactNode) => <section className="profile-details-section"><div className="form-section-title">{title}</div>{children}</section>;

export default function StudentPersonalDetails({ student, enrollment = null }: Props) {
  const master = record(student.masterProfile);
  const enrollee = record(enrollment);
  const courseName = value(enrollee.courseNameSnapshot, enrollee.courseName, student.courseName, student.course, student.currentCourse);
  const courseCode = value(enrollee.courseCodeSnapshot, enrollee.courseCode, student.courseCode);
  const courseAndCode = [courseName, courseCode ? `(${courseCode})` : ""].filter(Boolean).join(" ");
  const admissionDate = value(enrollee.admissionDate, student.admissionDate, student.dateOfAdmission, student.createdAt);
  const declarationDate = value(student.declarationDate, admissionDate);
  const phoneNumbers = Array.isArray(student.phoneNumbers) ? student.phoneNumbers.map(item => text(item)).filter(Boolean) : [];
  const studentMobile = value(student.mobileNumber, student.studentMobile, student.phone, phoneNumbers[0]);
  const qualifications = normalizeQualifications(student.qualifications ?? student).filter(row => Object.values(row).some(Boolean));
  const enclosures = normalizeEnclosures(student.enclosures);
  const enclosureLabels: Array<[string, keyof typeof enclosures]> = [
    ["Passport Size Photograph", "stampPhoto"],
    ["Aadhaar / Birth Certificate", "aadharBirthCert"],
    ["Marksheet / Certificate", "marksheetCertificate"],
    ["Qualifying Certificates", "qualifyingCertificates"],
    ["Matric Admit Card", "matricAdmitCard"]
  ];
  const checkedEnclosures = enclosureLabels.filter(([, key]) => enclosures[key]).map(([label]) => label);
  const sameAsPresent = student.sameAsPresentAddress !== false;
  const permanentAddress = value(student.permanentAddress, student.permanentPostOffice, student.permanentPoliceStation, student.permanentDistrict, student.permanentState, student.permanentPin, student.permanentNearestLandmark);

  return <div className="content-card profile-official-record">
    {section("Office / Registration Details", <div className="profile-detail-grid">
      {detail("AEC Code", value(student.aecCode, "RCLD/ISL-001"))}
      {detail("Course and course code", courseAndCode)}
      {detail("Registration No. (AEC)", value(student.regnNo, student.studentNumber, student.normalizedStCode, master.currentStCode))}
      {detail("Date", formatStudentDate(admissionDate))}
      {detail("Referral", value(student.referralName, student.reference))}
      {detail("Marketing Employee", value(student.marketingEmployeeName))}
      {detail("Reference", value(student.reference, student.referralName))}
      {detail("Form No.", value(student.formNo, student.formNumber))}
      {detail("Registration No. (HO)", value(student.registrationNoHo, student.hoRegistrationNo))}
    </div>)}

    {section("Applicant Details", <div className="profile-detail-grid">
      {detail("Applicant's Name", value(student.applicantName, student.fullName, student.name, master.fullName))}
      {detail("Father's / Guardian's Name", value(student.fatherName, student.fatherOrHusbandName, master.fatherName))}
      {detail("Mother's Name", value(student.motherName, master.motherName))}
      {detail("Date of Birth", formatStudentDate(value(student.dateOfBirth, student.dob, master.dob)))}
      {detail("Nationality", value(student.nationality, "Indian"))}
      {detail("Gender", value(student.sex, student.gender, master.gender))}
      {detail("Aadhaar No.", value(student.aadhaarNumber, student.aadhaarNo))}
      {detail("ID Card No.", value(student.idCardNumber, student.idCardNo))}
    </div>)}

    {section("Address Details", <div className="profile-detail-grid">
      {detail("Town / Ward / Village / Present Address", value(student.presentAddress, student.address, student.sourceAddressRaw, student.village, student.ward, student.wardVillage))}
      {detail("Post Office", value(student.postOffice, student.po))}
      {detail("Police Station", value(student.policeStation, student.ps))}
      {detail("District", student.district)}
      {detail("State", student.state)}
      {detail("Pin", value(student.pin, student.pincode, student.pinCode))}
      {detail("Nearest Landmark", value(student.nearestLandmark, student.landmark))}
      {detail("Permanent Address", sameAsPresent ? "Same as present address" : permanentAddress)}
    </div>)}

    {section("Contact Details", <div className="profile-detail-grid">
      {detail("Student Mobile No.", studentMobile)}
      {detail("Guardian Mobile No.", value(student.guardianContactNumber, student.altPhone))}
      {detail("Whatsapp Number", value(student.whatsappNumber, student.whatsapp))}
      {detail("Email Address", student.email)}
    </div>)}

    {section("Qualification Details", qualifications.length ? <div className="profile-qualification-wrap"><table className="profile-qualification-table"><thead><tr><th>Class / Course</th><th>Institute / School</th><th>Board / University</th><th>Year</th><th>Percentage</th></tr></thead><tbody>{qualifications.map((row, index) => <tr key={index}><td>{display(row.examCourse)}</td><td>{display(row.collegeInstitute)}</td><td>{display(row.boardUniversity)}</td><td>{display(row.year)}</td><td>{display(row.percentage)}</td></tr>)}</tbody></table></div> : <p className="empty-copy">No qualification details recorded.</p>)}

    {section("Enclosures", checkedEnclosures.length ? <ul className="profile-enclosure-list">{checkedEnclosures.map(label => <li key={label}>{label}</li>)}</ul> : <p className="empty-copy">No enclosures marked as submitted.</p>)}

    {section("Declaration", <div className="profile-detail-grid">
      {detail("Date", formatStudentDate(declarationDate))}
      {detail("Place", value(student.declarationPlace, "Islampur"))}
      {detail("Student Signature", student.signatureUrl ? "Uploaded" : "Not uploaded")}
      {detail("Student Photograph", student.photoUrl || student.hasPhoto ? "Uploaded" : "Not uploaded")}
    </div>)}
  </div>;
}
