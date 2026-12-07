export type EmployeeFileValue = { url: string; publicId?: string; fileName?: string };

export type EmployeeFormState = {
  employeeId: string;
  profilePhoto: EmployeeFileValue;
  fullName: string;
  fatherOrSpouseName: string;
  dob: string;
  gender: string;
  bloodGroup: string;
  maritalStatus: string;

  primaryMobile: string;
  alternateMobile: string;
  personalEmail: string;
  presentAddress: { street: string; city: string; state: string; pinCode: string };
  permanentAddress: { sameAsPresent: boolean; street: string; city: string; state: string; pinCode: string };
  emergencyContact: { name: string; relation: string; phone: string };

  dateOfJoining: string;
  employmentType: string;
  department: string;
  designation: string;
  assignedSkills: string;
  shiftTimings: string;
  reportingManager: string;
  status: string;
  relievingDate: string;

  highestQualification: string;
  specialization: string;
  universityOrBoard: string;
  passingYear: string;
  priorExperience: string;
  previousOrganisation: string;

  salaryStructureType: string;
  basicSalary: string;
  allowances: { head: string; amount: string }[];
  deductions: { head: string; amount: string }[];
  paymentMode: string;
  bankDetails: { accountHolderName: string; bankNameAndBranch: string; accountNumber: string; ifscCode: string; upiId: string };

  aadhaarNumber: string;
  panNumber: string;
  documents: {
    aadhaarCopy: EmployeeFileValue;
    panCopy: EmployeeFileValue;
    resume: EmployeeFileValue;
    qualificationCertificates: EmployeeFileValue[];
    appointmentLetter: EmployeeFileValue;
  };

  portalAccess: { enabled: boolean; loginEmail: string; role: string; password: string };
};

export const emptyEmployeeForm = (): EmployeeFormState => ({
  employeeId: "",
  profilePhoto: { url: "", publicId: "", fileName: "" },
  fullName: "",
  fatherOrSpouseName: "",
  dob: "",
  gender: "",
  bloodGroup: "",
  maritalStatus: "",

  primaryMobile: "",
  alternateMobile: "",
  personalEmail: "",
  presentAddress: { street: "", city: "", state: "", pinCode: "" },
  permanentAddress: { sameAsPresent: false, street: "", city: "", state: "", pinCode: "" },
  emergencyContact: { name: "", relation: "", phone: "" },

  dateOfJoining: "",
  employmentType: "",
  department: "",
  designation: "",
  assignedSkills: "",
  shiftTimings: "",
  reportingManager: "",
  status: "Active",
  relievingDate: "",

  highestQualification: "",
  specialization: "",
  universityOrBoard: "",
  passingYear: "",
  priorExperience: "",
  previousOrganisation: "",

  salaryStructureType: "",
  basicSalary: "0",
  allowances: [],
  deductions: [],
  paymentMode: "",
  bankDetails: { accountHolderName: "", bankNameAndBranch: "", accountNumber: "", ifscCode: "", upiId: "" },

  aadhaarNumber: "",
  panNumber: "",
  documents: {
    aadhaarCopy: { url: "", publicId: "", fileName: "" },
    panCopy: { url: "", publicId: "", fileName: "" },
    resume: { url: "", publicId: "", fileName: "" },
    qualificationCertificates: [],
    appointmentLetter: { url: "", publicId: "", fileName: "" },
  },

  portalAccess: { enabled: false, loginEmail: "", role: "EMPLOYEE", password: "" },
});

export type EmployeeConfigData = {
  employeeIdPrefix: string;
  departments: string[];
  designations: string[];
  allowanceHeads: string[];
  deductionHeads: string[];
};

export const GENDER_OPTIONS = ["Male", "Female", "Other"] as const;
export const BLOOD_GROUP_OPTIONS = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"] as const;
export const MARITAL_STATUS_OPTIONS = ["Single", "Married", "Other"] as const;
export const EMPLOYMENT_TYPE_OPTIONS = ["Full-Time", "Part-Time", "Visiting / Guest", "Contract", "Intern"] as const;
export const STATUS_OPTIONS = ["Active", "Probation", "On Leave", "Resigned", "Terminated"] as const;
export const SALARY_STRUCTURE_OPTIONS = ["Fixed Monthly", "Per-Hour / Per-Class", "Base + Incentive"] as const;
export const PAYMENT_MODE_OPTIONS = ["Bank Transfer (NEFT/IMPS)", "UPI", "Cash", "Cheque"] as const;
