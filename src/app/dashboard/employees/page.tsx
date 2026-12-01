import ModuleWorkspace, { type WorkspaceConfig } from "@/components/ModuleWorkspace";

const config: WorkspaceConfig = {
  eyebrow: "PEOPLE OPERATIONS",
  title: "Employees",
  description: "Manage employee profiles, institute roles, departments, skills and employment status.",
  notice: "The ZIP contains employee directory, create and detail screens plus employee APIs. Employee model, CRUD APIs, access matrix and audit history are not yet migrated into the current TypeScript application.",
  sections: [
    { title: "Employee directory", description: "Search and filter the institute workforce.", items: ["Search employee ID, name and contact", "Filter department, designation and status", "Open employee profile"] },
    { title: "Employee profile", description: "Maintain official employee and employment information.", items: ["Personal and contact information", "Qualification, skills and documents", "Joining, contract and exit history"] },
    { title: "Access and availability", description: "Manage account access separately from employment records.", items: ["Role and permission assignment", "Attendance and leave history", "Deactivate access with audit trail"] }
  ]
};
export default function Page() { return <ModuleWorkspace config={config} />; }
