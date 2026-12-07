import type { EmployeeFileValue, EmployeeFormState } from "./employee-types";

type AnyRecord = Record<string, unknown>;

function record(value: unknown): AnyRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as AnyRecord) : {};
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

function fileValue(value: unknown): EmployeeFileValue {
  const file = record(value);
  return {
    url: text(file.url),
    publicId: text(file.publicId),
    fileName: text(file.fileName),
  };
}

function salaryRows(value: unknown): { head: string; amount: string }[] {
  if (!Array.isArray(value)) return [];
  return value.map((row) => {
    const item = record(row);
    return { head: text(item.head), amount: item.amount === undefined || item.amount === null ? "" : String(item.amount) };
  });
}

export function employeeToFormState(employee: AnyRecord): Partial<EmployeeFormState> {
  const present = record(employee.presentAddress);
  const permanent = record(employee.permanentAddress);
  const emergency = record(employee.emergencyContact);
  const bank = record(employee.bankDetails);
  const documents = record(employee.documents);
  const portal = record(employee.portalAccess);

  return {
    employeeId: text(employee.employeeId),
    profilePhoto: fileValue(employee.profilePhoto),
    fullName: text(employee.fullName),
    fatherOrSpouseName: text(employee.fatherOrSpouseName),
    dob: text(employee.dob),
    gender: text(employee.gender),
    bloodGroup: text(employee.bloodGroup),
    maritalStatus: text(employee.maritalStatus),

    primaryMobile: text(employee.primaryMobile),
    alternateMobile: text(employee.alternateMobile),
    personalEmail: text(employee.personalEmail),
    presentAddress: {
      street: text(present.street),
      city: text(present.city),
      state: text(present.state),
      pinCode: text(present.pinCode),
    },
    permanentAddress: {
      sameAsPresent: Boolean(permanent.sameAsPresent),
      street: text(permanent.street),
      city: text(permanent.city),
      state: text(permanent.state),
      pinCode: text(permanent.pinCode),
    },
    emergencyContact: {
      name: text(emergency.name),
      relation: text(emergency.relation),
      phone: text(emergency.phone),
    },

    dateOfJoining: text(employee.dateOfJoining),
    employmentType: text(employee.employmentType),
    department: text(employee.department),
    designation: text(employee.designation),
    assignedSkills: Array.isArray(employee.assignedSkills) ? employee.assignedSkills.join(", ") : text(employee.assignedSkills),
    shiftTimings: text(employee.shiftTimings),
    reportingManager: text(employee.reportingManager),
    status: text(employee.status) || "Active",
    relievingDate: text(employee.relievingDate),

    highestQualification: text(employee.highestQualification),
    specialization: text(employee.specialization),
    universityOrBoard: text(employee.universityOrBoard),
    passingYear: employee.passingYear === undefined || employee.passingYear === null ? "" : String(employee.passingYear),
    priorExperience: text(employee.priorExperience),
    previousOrganisation: text(employee.previousOrganisation),

    salaryStructureType: text(employee.salaryStructureType),
    basicSalary: employee.basicSalary === undefined || employee.basicSalary === null ? "0" : String(employee.basicSalary),
    allowances: salaryRows(employee.allowances),
    deductions: salaryRows(employee.deductions),
    paymentMode: text(employee.paymentMode),
    bankDetails: {
      accountHolderName: text(bank.accountHolderName),
      bankNameAndBranch: text(bank.bankNameAndBranch),
      accountNumber: text(bank.accountNumber),
      ifscCode: text(bank.ifscCode),
      upiId: text(bank.upiId),
    },

    aadhaarNumber: text(employee.aadhaarNumber),
    panNumber: text(employee.panNumber),
    documents: {
      aadhaarCopy: fileValue(documents.aadhaarCopy),
      panCopy: fileValue(documents.panCopy),
      resume: fileValue(documents.resume),
      qualificationCertificates: Array.isArray(documents.qualificationCertificates)
        ? documents.qualificationCertificates.map(fileValue)
        : [],
      appointmentLetter: fileValue(documents.appointmentLetter),
    },

    portalAccess: {
      enabled: Boolean(portal.enabled),
      loginEmail: text(portal.loginEmail),
      role: text(portal.role) || "EMPLOYEE",
      password: "",
    },
  };
}
