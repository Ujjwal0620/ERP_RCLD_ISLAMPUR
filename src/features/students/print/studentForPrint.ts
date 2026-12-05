export type PrintableStudent = Record<string, unknown>;

type QualificationRow = {
  examCourse: string;
  collegeInstitute: string;
  boardUniversity: string;
  year: string;
  percentage: string;
};

const record = (input: unknown): Record<string, unknown> => input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};

const value = (...values: unknown[]): string => {
  const found = values.find(item => item !== undefined && item !== null && String(item).trim() !== "");
  return found === undefined || found === null ? "" : String(found).trim();
};

export function normalizeEnclosures(input: unknown) {
  const list: string[] = Array.isArray(input)
    ? input.map(item => String(item || "").toLowerCase())
    : typeof input === "string"
      ? input.split(/[,;\n]+/).map(item => item.trim().toLowerCase()).filter(Boolean)
      : input && typeof input === "object" && !Array.isArray(input)
        ? Object.keys(record(input)).filter(key => record(input)[key] === true).map(key => key.toLowerCase())
        : [];
  const objectValue = input && typeof input === "object" && !Array.isArray(input) ? record(input) : null;
  const has = (...keys: string[]) => Boolean(objectValue && keys.some(key => objectValue[key] === true)) || list.some(item => keys.some(key => item.includes(key)));
  return {
    stampPhoto: has("stamp", "photo", "photograph"),
    aadharBirthCert: has("aadhar", "aadhaar", "birth"),
    marksheetCertificate: has("marksheet", "certificate"),
    qualifyingCertificates: has("qualifying"),
    matricAdmitCard: has("matric", "admit")
  };
}

export function normalizeQualifications(input: unknown, maxRows = 1): QualificationRow[] {
  const blank = (): QualificationRow => ({ examCourse: "", collegeInstitute: "", boardUniversity: "", year: "", percentage: "" });
  const hasValue = (row: QualificationRow) => Object.values(row).some((entry) => entry.trim() !== "");
  if (Array.isArray(input) && input.length) {
    const rows = input.slice(0, Math.max(1, Math.min(maxRows, 5))).map(row => {
      const item = record(row);
      return {
        examCourse: value(item.examCourse, item.course, item.qualification),
        collegeInstitute: value(item.collegeInstitute, item.institute, item.college, item.school),
        boardUniversity: value(item.boardUniversity, item.board, item.university),
        year: value(item.year, item.passingYear),
        percentage: value(item.percentage)
      };
    }).filter(hasValue);
    return rows.length ? rows : [blank()];
  }
  const item = record(input);
  const examCourse = value(item.examCourse, item.qualification, item.sourceQualification);
  if (!examCourse) return [blank()];
  return [{
    examCourse,
    collegeInstitute: value(item.collegeInstitute, item.lastSchool, item.school),
    boardUniversity: value(item.boardUniversity, item.board, item.university),
    year: value(item.year, item.passingYear),
    percentage: value(item.percentage)
  }];
}

export function toPrintableStudent(raw: unknown, enrollment: unknown = null, identifierCode = "", passedPhotoUrl = ""): PrintableStudent {
  const student = record(raw);
  const enrollee = record(enrollment);
  const master = record(student.masterProfile);
  const fullName = value(student.applicantName, student.name, student.fullName, master.fullName);
  const fatherName = value(student.fatherName, student.fatherOrHusbandName, master.fatherName);
  const motherName = value(student.motherName, master.motherName);
  const dob = value(student.dateOfBirth, student.dob, master.dob);
  const genderRaw = value(student.sex, student.gender, master.gender);
  const gender = genderRaw === "UNSPECIFIED" ? "" : genderRaw;
  const courseName = value(enrollee.courseNameSnapshot, enrollee.courseName, student.courseName, student.course, student.currentCourse);
  const courseCode = value(enrollee.courseCodeSnapshot, enrollee.courseCode, student.courseCode);
  const admissionDate = value(student.admissionDate, student.dateOfAdmission, enrollee.admissionDate, student.createdAt);
  const stCode = value(enrollee.registrationCode, identifierCode, master.currentStCode, student.regnNo);
  const photoUrl = value(passedPhotoUrl, student.photoUrl, master.photoUrl);
  const phoneNumbers = Array.isArray(student.phoneNumbers) ? student.phoneNumbers.map(number => String(number)).filter(Boolean).join(",") : "";
  const studentMobile = value(student.mobileNumber, student.mobile, student.phone, phoneNumbers);

  return {
    ...student,
    applicantName: fullName,
    name: value(student.name, fullName),
    fullName,
    fatherName,
    fatherOrHusbandName: value(student.fatherOrHusbandName, fatherName),
    motherName,
    dateOfBirth: dob,
    dob,
    sex: gender,
    gender,
    nationality: value(student.nationality, "Indian"),
    aadhaarNumber: value(student.aadhaarNumber, student.aadhaarNo, student.aadharNo, student.aadharNumber),
    aecCode: value(student.aecCode, "RCLD/ISL-001"),
    regnNo: value(student.regnNo, identifierCode, master.currentStCode, student.studentNumber),
    masterProfile: {
      ...master,
      fullName,
      fatherName,
      motherName,
      dob,
      gender,
      currentStCode: stCode,
      photoUrl
    },
    courseName,
    courseCode,
    course: value(student.course, courseName),
    enrollments: [{
      status: "ACTIVE",
      courseName,
      courseCode,
      stCode,
      admissionDate
    }],
    activeEnrollment: {
      status: "ACTIVE",
      courseName,
      courseCode,
      stCode,
      admissionDate
    },
    admissionDate,
    dateOfAdmission: value(student.dateOfAdmission, admissionDate),
    formNo: value(student.formNo, student.formNumber),
    registrationNoHo: value(student.registrationNoHo, student.hoRegistrationNo),
    reference: value(student.reference, student.referralName, student.marketingEmployeeName),
    presentAddress: value(student.presentAddress),
    sourceAddressRaw: value(student.address, student.sourceAddressRaw, student.presentAddress),
    village: value(student.village),
    ward: value(student.ward, student.wardVillage),
    postOffice: value(student.postOffice, student.po),
    policeStation: value(student.policeStation, student.ps),
    district: value(student.district),
    state: value(student.state),
    pin: value(student.pin, student.pincode, student.pinCode),
    pincode: value(student.pincode, student.pin, student.pinCode),
    nearestLandmark: value(student.nearestLandmark, student.landmark),
    sameAsPresentAddress: student.sameAsPresentAddress === true,
    permanentAddress: value(student.permanentAddress),
    permanentPostOffice: value(student.permanentPostOffice),
    permanentPoliceStation: value(student.permanentPoliceStation),
    permanentDistrict: value(student.permanentDistrict),
    permanentState: value(student.permanentState),
    permanentPin: value(student.permanentPin),
    permanentNearestLandmark: value(student.permanentNearestLandmark),
    mobileNumber: studentMobile,
    phone: value(student.phone, studentMobile),
    guardianContactNumber: value(student.guardianContactNumber, student.altPhone, student.parentMobile, student.fatherMobile),
    altPhone: value(student.altPhone),
    whatsappNumber: value(student.whatsappNumber, student.whatsapp),
    email: value(student.email),
    qualifications: normalizeQualifications(student.qualifications ?? student, 5),
    qualification: value(student.qualification, student.sourceQualification),
    enclosures: normalizeEnclosures(student.enclosures),
    photoUrl,
    declarationDate: value(student.declarationDate, admissionDate, new Date().toISOString()),
    declarationPlace: value(student.declarationPlace, "Islampur"),
    createdAt: value(student.createdAt)
  };
}
