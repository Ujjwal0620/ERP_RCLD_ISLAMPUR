export type ExportRange = { from: string; to: string };

export type DashboardExportType = "admissions" | "payments" | "both";

/** YYYY-MM-DD -> DD/MM/YYYY */
export function slashDate(key: string): string {
  const [year, month, day] = String(key ?? "").split("-");
  if (!year || !month || !day) return String(key ?? "");
  return `${day}/${month}/${year}`;
}

/** YYYY-MM-DD -> DD-MM-YYYY */
export function dashDate(key: string): string {
  return slashDate(key).replace(/\//g, "-");
}

export function rangeHeading(range: ExportRange): string {
  return range.from === range.to
    ? slashDate(range.from)
    : `${slashDate(range.from)} - ${slashDate(range.to)}`;
}

export function rangeFileSuffix(range: ExportRange): string {
  return range.from === range.to
    ? dashDate(range.from)
    : `${dashDate(range.from)}_to_${dashDate(range.to)}`;
}

export function paymentListFileName(range: ExportRange): string {
  return `Student_Payment_List_${rangeFileSuffix(range)}.xlsx`;
}

export function exportFileName(type: DashboardExportType, range: ExportRange): string {
  const suffix = rangeFileSuffix(range);
  if (type === "admissions") return `Student_Admission_${suffix}.xlsx`;
  if (type === "payments") return paymentListFileName(range);
  return `Student_Admission_and_Payment_${suffix}.xlsx`;
}
