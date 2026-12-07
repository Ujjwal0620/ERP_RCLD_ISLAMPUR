import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const fileSchema = new Schema(
  {
    url: { type: String, default: "" },
    publicId: { type: String, default: "" },
    fileName: { type: String, default: "" },
  },
  { _id: false },
);

const addressSchema = new Schema(
  {
    street: { type: String, default: "", trim: true },
    city: { type: String, default: "", trim: true },
    state: { type: String, default: "", trim: true },
    pinCode: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const permanentAddressSchema = new Schema(
  {
    sameAsPresent: { type: Boolean, default: false },
    street: { type: String, default: "", trim: true },
    city: { type: String, default: "", trim: true },
    state: { type: String, default: "", trim: true },
    pinCode: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const emergencyContactSchema = new Schema(
  {
    name: { type: String, default: "", trim: true },
    relation: { type: String, default: "", trim: true },
    phone: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const salaryLineSchema = new Schema(
  {
    head: { type: String, default: "", trim: true },
    amount: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);

const bankDetailsSchema = new Schema(
  {
    accountHolderName: { type: String, default: "", trim: true },
    bankNameAndBranch: { type: String, default: "", trim: true },
    accountNumber: { type: String, default: "", trim: true },
    ifscCode: { type: String, default: "", trim: true, uppercase: true },
    upiId: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const documentsSchema = new Schema(
  {
    aadhaarCopy: { type: fileSchema, default: () => ({}) },
    panCopy: { type: fileSchema, default: () => ({}) },
    resume: { type: fileSchema, default: () => ({}) },
    qualificationCertificates: { type: [fileSchema], default: [] },
    appointmentLetter: { type: fileSchema, default: () => ({}) },
  },
  { _id: false },
);

const portalAccessSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    loginEmail: { type: String, default: "", trim: true, lowercase: true },
    role: { type: String, default: "EMPLOYEE", trim: true },
    passwordHash: { type: String, default: "", select: false },
  },
  { _id: false },
);

const schema = new Schema(
  {
    employeeId: { type: String, required: true, unique: true, index: true, trim: true, uppercase: true },
    profilePhoto: { type: fileSchema, default: () => ({}) },
    fullName: { type: String, required: true, trim: true, maxlength: 160, index: true },
    fatherOrSpouseName: { type: String, default: "", trim: true },
    dob: { type: Date, default: null },
    gender: { type: String, enum: ["", "Male", "Female", "Other"], default: "" },
    bloodGroup: { type: String, enum: ["", "A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"], default: "" },
    maritalStatus: { type: String, enum: ["", "Single", "Married", "Other"], default: "" },

    primaryMobile: { type: String, default: "", trim: true, index: true },
    alternateMobile: { type: String, default: "", trim: true },
    personalEmail: { type: String, default: "", trim: true, lowercase: true },
    presentAddress: { type: addressSchema, default: () => ({}) },
    permanentAddress: { type: permanentAddressSchema, default: () => ({}) },
    emergencyContact: { type: emergencyContactSchema, default: () => ({}) },

    dateOfJoining: { type: Date, default: null },
    employmentType: {
      type: String,
      enum: ["", "Full-Time", "Part-Time", "Visiting / Guest", "Contract", "Intern"],
      default: "",
    },
    department: { type: String, default: "", trim: true, index: true },
    designation: { type: String, default: "", trim: true, index: true },
    assignedSkills: { type: [String], default: [] },
    shiftTimings: { type: String, default: "", trim: true },
    reportingManager: { type: String, default: "", trim: true },
    status: {
      type: String,
      enum: ["Active", "Probation", "On Leave", "Resigned", "Terminated"],
      default: "Active",
      index: true,
    },
    relievingDate: { type: Date, default: null },

    highestQualification: { type: String, default: "", trim: true },
    specialization: { type: String, default: "", trim: true },
    universityOrBoard: { type: String, default: "", trim: true },
    passingYear: { type: Number, default: null },
    priorExperience: { type: String, default: "", trim: true },
    previousOrganisation: { type: String, default: "", trim: true },

    salaryStructureType: {
      type: String,
      enum: ["", "Fixed Monthly", "Per-Hour / Per-Class", "Base + Incentive"],
      default: "",
    },
    basicSalary: { type: Number, default: 0, min: 0 },
    allowances: { type: [salaryLineSchema], default: [] },
    deductions: { type: [salaryLineSchema], default: [] },
    paymentMode: {
      type: String,
      enum: ["", "Bank Transfer (NEFT/IMPS)", "UPI", "Cash", "Cheque"],
      default: "",
    },
    bankDetails: { type: bankDetailsSchema, default: () => ({}) },

    aadhaarNumber: { type: String, default: "", trim: true, index: true },
    panNumber: { type: String, default: "", trim: true, uppercase: true },
    documents: { type: documentsSchema, default: () => ({}) },

    portalAccess: { type: portalAccessSchema, default: () => ({}) },

    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, strict: "throw" },
);

schema.index({ fullName: "text", employeeId: "text", primaryMobile: "text", personalEmail: "text", department: "text", designation: "text" });
schema.index({ isDeleted: 1, status: 1, department: 1, designation: 1, createdAt: -1 });
schema.index(
  { "portalAccess.loginEmail": 1 },
  { unique: true, partialFilterExpression: { "portalAccess.loginEmail": { $type: "string", $gt: "" } } },
);

export type EmployeeDocument = InferSchemaType<typeof schema>;

const Employee =
  (mongoose.models.Employee as Model<EmployeeDocument>) ||
  mongoose.model<EmployeeDocument>("Employee", schema);

export default Employee;
