import ModuleWorkspace, { type WorkspaceConfig } from "@/components/ModuleWorkspace";

const config: WorkspaceConfig = {
  eyebrow: "STUDENT LIFECYCLE",
  title: "Dropouts & Movement",
  description: "Record student withdrawals, holds, transfers and rejoining without losing academic or financial history.",
  notice: "The ZIP includes a dropout register and rejoining flow. The current TypeScript project does not yet have lifecycle transition services or approval/audit records.",
  sections: [
    { title: "Movement register", description: "Review student status changes across the institute.", items: ["Dropout, hold, transfer and completion", "Effective date and reason", "Search by student, course and batch"] },
    { title: "Transition review", description: "Validate a requested student status change.", items: ["Outstanding fee and asset checks", "Authorized approval", "Preserve prior enrollment and batch history"] },
    { title: "Rejoining", description: "Re-admit eligible former students with a new enrollment when required.", items: ["Rejoining reason and approval", "New enrollment linkage", "Retain historical identifiers and payments"] }
  ]
};
export default function Page() { return <ModuleWorkspace config={config} />; }
