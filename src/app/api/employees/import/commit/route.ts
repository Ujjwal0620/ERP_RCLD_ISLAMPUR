import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import Employee from "@/models/Employee";
import { ensureEmployeeConfig } from "@/lib/employee";
import { parseSpreadsheetSheet, suggestEmployeeMapping, validateMappedEmployee, getDuplicateMatchedBy } from "@/lib/employee-import";
import { applyPortalPassword, buildEmployeeWriteDoc, ensureUniqueEmployeeId, mergeNonEmptyEmployee } from "@/lib/employee-normalize";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("employees.write");
    const form = await request.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: "Upload the file as multipart form data." }, { status: 400 });

    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Choose a CSV or Excel file to import." }, { status: 400 });

    const name = (file.name || "employees.xlsx").toLowerCase();
    if (!name.endsWith(".csv") && !name.endsWith(".xlsx") && !name.endsWith(".xls")) {
      return NextResponse.json({ error: "Only .csv, .xlsx, and .xls files are supported." }, { status: 400 });
    }

    const mode = String(form.get("mode") || "skip") === "update" ? "update" : "skip";
    const requestedSheet = String(form.get("sheetName") || "");
    const mappingRaw = form.get("mapping");
    let mapping: Record<string, string> = {};
    if (typeof mappingRaw === "string" && mappingRaw.trim()) {
      try { mapping = JSON.parse(mappingRaw) as Record<string, string>; } catch { mapping = {}; }
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = parseSpreadsheetSheet(buffer, file.name || "employees.xlsx", requestedSheet || undefined);
    const { headers, rows, sheetName } = parsed;
    if (!headers.length) return NextResponse.json({ error: "No headers were found in the uploaded file." }, { status: 400 });
    if (!rows.length) return NextResponse.json({ error: "The selected sheet has no data rows." }, { status: 400 });
    if (rows.length > 2000) return NextResponse.json({ error: "Import limit is 2000 rows per upload." }, { status: 400 });

    if (Object.keys(mapping).length === 0) {
      const suggested = suggestEmployeeMapping(headers);
      mapping = Object.fromEntries(Object.entries(suggested).map(([k, v]) => [k, v || ""]));
    }
    const mappedFields = new Set(Object.values(mapping).filter(Boolean));
    if (!mappedFields.has("fullName")) {
      return NextResponse.json({ error: "Map the Full Name column before importing." }, { status: 400 });
    }

    await connectToDatabase();
    const config = await ensureEmployeeConfig();
    const prefix = String(config.employeeIdPrefix || "EMP");

    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const failedRows: { rowNumber: number; name: string; reason: string }[] = [];

    // process row by row to keep behavior predictable and safe
    for (let index = 0; index < rows.length; index += 1) {
      const rowNumber = index + 2;
      const row = rows[index];
      try {
        const { normalized, issues } = validateMappedEmployee(row, mapping);
        const errors = issues.filter((issue) => issue.severity === "error");
        if (errors.length) {
          failedRows.push({ rowNumber, name: normalized.fullName || "(blank name)", reason: errors[0].message });
          continue;
        }

        // find duplicates in DB
        const orClauses: Record<string, unknown>[] = [];
        if (normalized.employeeId) orClauses.push({ employeeId: normalized.employeeId });
        if (normalized.primaryMobile) orClauses.push({ primaryMobile: normalized.primaryMobile });
        if (normalized.aadhaarNumber) orClauses.push({ aadhaarNumber: normalized.aadhaarNumber });
        if (normalized.portalAccess.loginEmail) orClauses.push({ "portalAccess.loginEmail": normalized.portalAccess.loginEmail });
        const existing = orClauses.length ? await Employee.findOne({ isDeleted: false, $or: orClauses }).lean() : null;

        if (existing) {
          const matchedBy = getDuplicateMatchedBy(existing as unknown as Record<string, unknown>, normalized);
          if (mode === "skip") {
            skippedCount += 1;
            continue;
          }

          // update mode: merge non-empty fields only, no destructive overwrite
          const merged = mergeNonEmptyEmployee(existing as unknown as Record<string, unknown>, normalized);
          // never touch employeeId or passwordHash via import merge; keep existing
          merged.employeeId = (existing as { employeeId?: string }).employeeId;
          const existingPortal = ((existing as Record<string, unknown>).portalAccess as Record<string, unknown> | undefined) ?? {};
          const mergedPortal = (merged.portalAccess as Record<string, unknown> | undefined) ?? {};
          merged.portalAccess = {
            ...existingPortal,
            ...mergedPortal,
            // do not set/replace password from import
            passwordHash: existingPortal.passwordHash || mergedPortal.passwordHash || "",
          };
          merged.updatedBy = actor.id;
          delete merged._id;
          delete merged.createdAt;
          delete merged.createdBy;
          delete merged.isDeleted;
          delete merged.deletedAt;
          delete merged.deletedBy;

          await Employee.updateOne({ _id: (existing as { _id: unknown })._id }, { $set: merged });
          updatedCount += 1;
          continue;
        }

        // Create new
        const employeeId = await ensureUniqueEmployeeId(normalized.employeeId, prefix);
        const withId = { ...normalized, employeeId };
        // Do not set portal password from import. If enabled without password, disable portal access safely.
        if (withId.portalAccess.enabled && !withId.portalAccess.passwordPlain) {
          withId.portalAccess.enabled = false;
        }
        const withPassword = await applyPortalPassword(withId, null);
        const doc = buildEmployeeWriteDoc(withPassword, null);
        doc.createdBy = actor.id;
        doc.updatedBy = actor.id;
        await Employee.create(doc);
        insertedCount += 1;
      } catch (rowError) {
        const reason = rowError instanceof Error ? rowError.message : "Unknown error";
        failedRows.push({ rowNumber, name: String((row as Record<string, unknown>).fullName ?? (row as Record<string, unknown>)["Full Name"] ?? ""), reason: reason === "EMPLOYEE_ID_EXISTS" ? "Employee ID already exists." : "Unable to save row." });
      }
    }

    return NextResponse.json({
      ok: true,
      mode,
      sheetName,
      summary: {
        totalRows: rows.length,
        insertedCount,
        updatedCount,
        skippedCount,
        failedCount: failedRows.length,
      },
      failedRows,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to import employees." }, { status: 403 });
    console.error("[employees/import/commit]", message);
    return NextResponse.json({ error: "Unable to import employees." }, { status: 500 });
  }
}
