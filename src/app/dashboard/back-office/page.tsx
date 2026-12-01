import ModuleWorkspace, { type WorkspaceConfig } from "@/components/ModuleWorkspace";

const config: WorkspaceConfig = {
  eyebrow: "INSTITUTE OPERATIONS",
  title: "Task Assignment",
  description: "Plan operational work, assign responsibility and track completion.",
  notice: "The ZIP contains a task manager with employee eligibility and availability views. The current TypeScript project has not yet migrated task models, assignment APIs, due-date reminders or completion history.",
  sections: [
    { title: "Task planning", description: "Create operational tasks with clear ownership.", items: ["Task title, description and priority", "Due date and related student/batch", "Assign one or more employees"] },
    { title: "My tasks and team board", description: "Show employees the work assigned to them and managers the team queue.", items: ["Assigned, accepted and in-progress states", "Employee availability", "Overdue and blocked tasks"] },
    { title: "Completion and audit", description: "Preserve the outcome and accountability of each task.", items: ["Completion note and attachments", "Reassignment reason", "Activity and change history"] }
  ]
};
export default function Page() { return <ModuleWorkspace config={config} />; }
