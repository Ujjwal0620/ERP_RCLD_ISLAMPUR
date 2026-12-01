import ModuleWorkspace, { type WorkspaceConfig } from "@/components/ModuleWorkspace";

const config: WorkspaceConfig = {
  eyebrow: "WORKFORCE & ACADEMICS",
  title: "Attendance",
  description: "Manage student and employee attendance with date-wise records and controlled corrections.",
  notice: "The ZIP contains employee attendance and batch attendance workflows. The current TypeScript project has no attendance models or APIs yet, so this screen does not show invented attendance totals.",
  sections: [
    { title: "Student attendance", description: "Record attendance against a scheduled batch session.", items: ["Batch and session selection", "Present, absent and leave marking", "Bulk save with duplicate prevention"] },
    { title: "Employee attendance", description: "Record employee in-time, out-time and attendance status.", items: ["Daily attendance register", "In/out and out-of-office history", "Employee date-wise history"] },
    { title: "Corrections and reports", description: "Handle attendance exceptions with an audit trail.", items: ["Correction request and approval", "Leave linkage", "Daily, monthly and batch reports"] }
  ]
};
export default function Page() { return <ModuleWorkspace config={config} />; }
