import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import Employee from "@/models/Employee";
import EmployeeConfig from "@/models/EmployeeConfig";
import EmployeeCounter from "@/models/EmployeeCounter";

export const EMPLOYEE_STATUSES = ["Active", "Probation", "On Leave", "Resigned", "Terminated"] as const;
export const EMPLOYMENT_TYPES = ["Full-Time", "Part-Time", "Visiting / Guest", "Contract", "Intern"] as const;
export const GENDERS = ["Male", "Female", "Other"] as const;
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"] as const;
export const MARITAL_STATUSES = ["Single", "Married", "Other"] as const;
export const SALARY_STRUCTURE_TYPES = ["Fixed Monthly", "Per-Hour / Per-Class", "Base + Incentive"] as const;
export const PAYMENT_MODES = ["Bank Transfer (NEFT/IMPS)", "UPI", "Cash", "Cheque"] as const;

export const DEFAULT_EMPLOYEE_CONFIG = {
  key: "default",
  employeeIdPrefix: "EMP",
  departments: ["Academics", "Admin", "Accounts", "IT", "Marketing", "Counselling"],
  designations: ["Faculty", "Counsellor", "Centre Head", "Accountant", "Office Executive", "Manager"],
  allowanceHeads: ["HRA", "Travel Allowance", "Performance Incentive", "Special Allowance"],
  deductionHeads: ["PF", "Professional Tax", "TDS", "Advance Recovery"],
};

export type EmployeeFile = { url: string; publicId: string; fileName: string };
export type SalaryLine = { head: string; amount: number };

export type EmployeePayload = Record<string, unknown>;

export function cleanString(value: unknown, max = 500): string {
  return String(value ?? "").trim().slice(0, max);
}

export function cleanLower(value: unknown, max = 320): string {
  return cleanString(value, max).toLowerCase();
}

export function cleanUpper(value: unknown, max = 64): string {
  return cleanString(value, max).toUpperCase();
}

export function cleanDigits(value: unknown, max = 20): string {
  return cleanString(value, max).replace(/\D+/g, "").slice(0, max);
}

export function normalizeEnum<T extends readonly string[]>(value: unknown, allowed: T): T[number] | "" {
  const raw = cleanString(value, 80);
  if (!raw) return "";
  const match = allowed.find((item) => item.toLowerCase() === raw.toLowerCase());
  return (match as T[number] | undefined) ?? "";
}

export function parseDateInput(value: unknown): Date | null {
  const raw = cleanString(value, 40);
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

export function parseNumber(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : 0;
  const raw = cleanString(value, 40).replace(/[₹,\s]/g, "");
  if (!raw) return 0;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export function parseYear(value: unknown): number | null {
  const raw = cleanString(value, 10);
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1950 || n > 2100) return null;
  return n;
}

export function parseBoolean(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  const raw = cleanString(value, 20).toLowerCase();
  return ["true", "1", "yes", "on", "enabled"].includes(raw);
}

export function cleanStringArray(value: unknown, maxItems = 40): string[] {
  const items = Array.isArray(value)
    ? value
    : cleanString(value, 2000)
        .split(/[\n,]+/)
        .map((item) => item.trim());
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const cleaned = cleanString(item, 80);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function parseSalaryLines(value: unknown): SalaryLine[] {
  const rows = Array.isArray(value) ? value : [];
  const out: SalaryLine[] = [];
  for (const row of rows) {
    const record = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
    const head = cleanString(record.head, 80);
    const amount = parseNumber(record.amount);
    if (!head && amount === 0) continue;
    out.push({ head, amount });
    if (out.length >= 30) break;
  }
  return out;
}

export function cleanFile(value: unknown): EmployeeFile {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    url: cleanString(record.url, 1000),
    publicId: cleanString(record.publicId, 400),
    fileName: cleanString(record.fileName, 260),
  };
}

export function hasFile(file: EmployeeFile | undefined | null): boolean {
  return Boolean(file?.url);
}

export function cleanFiles(value: unknown): EmployeeFile[] {
  const rows = Array.isArray(value) ? value : [];
  const out: EmployeeFile[] = [];
  for (const row of rows) {
    const file = cleanFile(row);
    if (!hasFile(file)) continue;
    out.push(file);
    if (out.length >= 20) break;
  }
  return out;
}

export function isValidIndianMobile(value: string): boolean {
  return /^[6-9]\d{9}$/.test(value);
}

export function isValidPinCode(value: string): boolean {
  return /^\d{6}$/.test(value);
}

export function isValidAadhaar(value: string): boolean {
  return /^\d{12}$/.test(value);
}

export function isValidPan(value: string): boolean {
  return /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(value);
}

export function isValidIfsc(value: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(value);
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function maskAadhaar(value: string): string {
  const digits = cleanDigits(value, 12);
  if (digits.length !== 12) return digits ? "XXXX-XXXX-XXXX" : "";
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

export function formatEmployeeId(prefix: string, year: number, seq: number): string {
  const safePrefix = cleanUpper(prefix, 16).replace(/[^A-Z0-9/-]/g, "") || "EMP";
  return `${safePrefix}/${year}/${String(seq).padStart(4, "0")}`;
}

export function formatEmployeeNameCode(fullName: string): string {
  return cleanString(fullName, 160).replace(/\s+/g, " ").trim().toUpperCase();
}

export async function ensureEmployeeConfig() {
  const existing = await EmployeeConfig.findOne({ key: "default" }).lean();
  if (existing) return existing;
  try {
    await EmployeeConfig.create(DEFAULT_EMPLOYEE_CONFIG);
  } catch {
    // Another request may have created it; read below.
  }
  const created = await EmployeeConfig.findOne({ key: "default" }).lean();
  return created ?? DEFAULT_EMPLOYEE_CONFIG;
}

export function computeNetMonthlySalary(basicSalary: number, allowances: SalaryLine[], deductions: SalaryLine[]): number {
  const allowanceTotal = allowances.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const deductionTotal = deductions.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  return Math.max(0, basicSalary + allowanceTotal - deductionTotal);
}

export function sanitizeEmployeeConfigPayload(body: unknown) {
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const employeeIdPrefix = cleanUpper(record.employeeIdPrefix, 16).replace(/[^A-Z0-9/-]/g, "") || DEFAULT_EMPLOYEE_CONFIG.employeeIdPrefix;
  const departments = cleanStringArray(record.departments, 60);
  const designations = cleanStringArray(record.designations, 60);
  const allowanceHeads = cleanStringArray(record.allowanceHeads, 60);
  const deductionHeads = cleanStringArray(record.deductionHeads, 60);
  return {
    key: "default",
    employeeIdPrefix,
    departments: departments.length ? departments : DEFAULT_EMPLOYEE_CONFIG.departments,
    designations: designations.length ? designations : DEFAULT_EMPLOYEE_CONFIG.designations,
    allowanceHeads: allowanceHeads.length ? allowanceHeads : DEFAULT_EMPLOYEE_CONFIG.allowanceHeads,
    deductionHeads: deductionHeads.length ? deductionHeads : DEFAULT_EMPLOYEE_CONFIG.deductionHeads,
  };
}
