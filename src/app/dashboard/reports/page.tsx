import ModuleWorkspace, { type WorkspaceConfig } from "@/components/ModuleWorkspace";

const config: WorkspaceConfig = {
  eyebrow: "INSTITUTE INTELLIGENCE",
  title: "Reports & Analytics",
  description: "Review verified institute performance and export operational reports.",
  notice: "The ZIP includes overview and batch report APIs. The current TypeScript project has not migrated report queries, export jobs or complete financial/attendance sources. This page intentionally does not display sample metrics.",
  sections: [
    { title: "Student and admission reports", description: "Analyze student lifecycle and admission activity.", items: ["Student register and course distribution", "Admission date and source analysis", "Dropout and movement history"] },
    { title: "Academic and attendance reports", description: "Review batch operations and learning delivery.", items: ["Batch roster and timetable", "Student attendance summaries", "Employee attendance and leave"] },
    { title: "Finance and management reports", description: "Use reconciled ledger data for management decisions.", items: ["Fee collection and outstanding dues", "Receipt, refund and expense register", "Employee and task performance"] },
    { title: "Exports and saved views", description: "Generate reproducible reports with clear filters.", items: ["Date, course, batch and status filters", "CSV/XLSX/PDF export", "Permission-aware saved reports"] }
  ]
};
export default function Page() { return <ModuleWorkspace config={config} />; }
