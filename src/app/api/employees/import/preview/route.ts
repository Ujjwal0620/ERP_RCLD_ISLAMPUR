import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Employee from "@/models/Employee";
import { parseSpreadsheetSheet, suggestEmployeeMapping, validateMappedEmployee, getDuplicateMatchedBy } from "@/lib/employee-import";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    await requirePermission("employees.write");
    const form = await request.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: "Upload the file as multipart form data." }, { status: 400 });

    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a CSV or Excel file to import." }, { status: 400 });

    const name = (file.name || "employees.xlsx").toLowerCase();
    if (!name.endsWith(".csv") && !name.endsWith(".xlsx") && !name.endsWith(".xls")) {
      return NextResponse.json({ error: "Only .csv, .xlsx, and .xls files are supported." }, { status: 400 });
    }
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "File is too large. Max 10 MB." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const requestedSheet = String(form.get("sheetName") || "");
    const parsed = parseSpreadsheetSheet(buffer, file.name || "employees.xlsx", requestedSheet || undefined);
    const { headers, rows, sheetNames, sheetName } = parsed;

    if (!headers.length) return NextResponse.json({ error: "No headers were found in the uploaded file." }, { status: 400 });
    if (!rows.length) return NextResponse.json({ error: "The selected sheet has no data rows." }, { status: 400 });
    if (rows.length > 2000) return NextResponse.json({ error: "Import limit is 2000 rows per upload. Split the file and try again." }, { status: 400 });

    const mappingRaw = form.get("mapping");
    let mapping: Record<string, string> = {};
    if (typeof mappingRaw === "string" && mappingRaw.trim()) {
      try { mapping = JSON.parse(mappingRaw) as Record<string, string>; } catch { mapping = {}; }
    }
    if (Object.keys(mapping).length === 0) {
      const suggested = suggestEmployeeMapping(headers);
      mapping = Object.fromEntries(Object.entries(suggested).map(([k, v]) => [k, v || ""]));
    }

    // Ensure at least fullName is mapped
    const mappedFields = new Set(Object.values(mapping).filter(Boolean));
    if (!mappedFields.has("fullName")) {
      return NextResponse.json({ error: "Map the Full Name column before previewing the import.", headers, suggestedMapping: suggestEmployeeMapping(headers), sheetNames, sheetName }, { status: 400 });
    }

    await connectToDatabase();

    // Prefetch potential duplicates for the batch
    const normalizedRows = rows.map((row, index) => {
      const result = validateMappedEmployee(row, mapping);
      return { rowNumber: index + 2, ...result };
    });

    const employeeIds = normalizedRows.map((r) => r.normalized.employeeId).filter(Boolean) as string[];
    const mobiles = normalizedRows.map((r) => r.normalized.primaryMobile).filter(Boolean);
    const aadhaars = normalizedRows.map((r) => r.normalized.aadhaarNumber).filter(Boolean);
    const loginEmails = normalizedRows.map((r) => r.normalized.portalAccess.loginEmail).filter(Boolean);

    const orClauses: Record<string, unknown>[] = [];
    if (employeeIds.length) orClauses.push({ employeeId: { $in: employeeIds } });
    if (mobiles.length) orClauses.push({ primaryMobile: { $in: mobiles } });
    if (aadhaars.length) orClauses.push({ aadhaarNumber: { $in: aadhaars } });
    if (loginEmails.length) orClauses.push({ "portalAccess.loginEmail": { $in: loginEmails } });

    const existing = orClauses.length
      ? await Employee.find({ isDeleted: false, $or: orClauses }).select("_id employeeId fullName primaryMobile aadhaarNumber portalAccess.loginEmail").lean()
      : [];

    const existingById = new Map<string, Record<string, unknown>>();
    const existingByMobile = new Map<string, Record<string, unknown>>();
    const existingByAadhaar = new Map<string, Record<string, unknown>>();
    const existingByEmail = new Map<string, Record<string, unknown>>();
    for (const item of existing as Record<string, unknown>[]) {
      const empId = cleanUpper(item.employeeId, 40);
      const mobile = cleanDigits(item.primaryMobile, 10);
      const aadhaar = cleanDigits(item.aadhaarNumber, 12);
      const email = String(((item.portalAccess as Record<string, unknown> | undefined)?.loginEmail) ?? "").toLowerCase().trim();
      if (empId) existingById.set(empId, item);
      if (mobile) existingByMobile.set(mobile, item);
      if (aadhaar) existingByAadhaar.set(aadhaar, item);
      if (email) existingByEmail.set(email, item);
    }

    const seenEmployeeIds = new Set<string>();
    const seenMobiles = new Set<string>();
    const seenAadhaars = new Set<string>();

    const previewRows = normalizedRows.map((row) => {
      const data = row.normalized;
      const issues = [...row.issues];

      // in-file duplicate detection
      const inFileMatches: string[] = [];
      if (data.employeeId) {
        if (seenEmployeeIds.has(data.employeeId)) inFileMatches.push("employeeId (in file)");
        seenEmployeeIds.add(data.employeeId);
      }
      if (data.primaryMobile) {
        if (seenMobiles.has(data.primaryMobile)) inFileMatches.push("primaryMobile (in file)");
        seenMobiles.add(data.primaryMobile);
      }
      if (data.aadhaarNumber) {
        if (seenAadhaars.has(data.aadhaarNumber)) inFileMatches.push("aadhaarNumber (in file)");
        seenAadhaars.add(data.aadhaarNumber);
      }
      if (inFileMatches.length) {
        issues.push({ field: "duplicate", message: `Duplicate in uploaded file: ${inFileMatches.join(", ")}`, severity: "error" });
      }

      const matches: { id: string; employeeId: string; fullName: string; matchedBy: string[] }[] = [];
      const candidates = [existingById.get(data.employeeId || ""), existingByMobile.get(data.primaryMobile), existingByAadhaar.get(data.aadhaarNumber), existingByEmail.get(data.portalAccess.loginEmail)].filter(Boolean) as Record<string, unknown>[];
      const seenIds = new Set<string>();
      for (const candidate of candidates) {
        const id = String(candidate._id ?? "");
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);
        const matchedBy = getDuplicateMatchedBy(candidate, data);
        const email = String(((candidate.portalAccess as Record<string, unknown> | undefined)?.loginEmail) ?? "").toLowerCase().trim();
        if (data.portalAccess.loginEmail && email && email === data.portalAccess.loginEmail && !matchedBy.includes("portalEmail")) matchedBy.push("portalEmail");
        if (matchedBy.length) {
          matches.push({ id, employeeId: String(candidate.employeeId ?? ""), fullName: String(candidate.fullName ?? ""), matchedBy });
        }
      }

      const hasErrors = issues.some((issue) => issue.severity === "error");
      const action: "create" | "duplicate" | "error" = hasErrors ? "error" : matches.length > 0 ? "duplicate" : "create";

      return {
        rowNumber: row.rowNumber,
        action,
        data: {
          employeeId: data.employeeId || "",
          fullName: data.fullName,
          primaryMobile: data.primaryMobile,
          department: data.department,
          designation: data.designation,
          status: data.status,
          employmentType: data.employmentType,
          personalEmail: data.personalEmail,
          aadhaarNumber: data.aadhaarNumber,
          dateOfJoining: data.dateOfJoining,
        },
        issues,
        duplicateMatches: matches,
      };
    });

    const summary = {
      totalRows: previewRows.length,
      validRows: previewRows.filter((r) => r.action === "create").length,
      duplicateRows: previewRows.filter((r) => r.action === "duplicate").length,
      errorRows: previewRows.filter((r) => r.action === "error").length,
    };

    return NextResponse.json({
      ok: true,
      fileName: file.name,
      sheetName,
      sheetNames,
      headers,
      suggestedMapping: suggestEmployeeMapping(headers),
      mapping,
      summary,
      rows: previewRows,
      // include full normalized rows in a separate field for commit (client sends back)
      // To avoid huge payloads, the client will re-submit file+mapping+mode for commit.
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to import employees." }, { status: 403 });
    console.error("[employees/import/preview]", message);
    return NextResponse.json({ error: "Unable to preview import." }, { status: 500 });
  }
}

function cleanUpper(value: unknown, max: number) { return String(value ?? "").trim().toUpperCase().slice(0, max); }
function cleanDigits(value: unknown, max: number) { return String(value ?? "").replace(/\D+/g, "").slice(0, max); }
