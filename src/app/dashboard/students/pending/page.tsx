import ModuleWorkspace, { type WorkspaceConfig } from "@/components/ModuleWorkspace";

const config: WorkspaceConfig = {
  eyebrow: "ADMISSIONS",
  title: "Pending Admissions",
  description: "Review incomplete registrations and move each application through a controlled admission process.",
  notice: "The ZIP includes an incomplete-registration queue. The current TypeScript database does not yet have the matching completeness rules and admission-review actions; this page defines the work areas without fabricating pending counts.",
  sections: [
    { title: "Incomplete registrations", description: "Find applications with missing or invalid required information.", items: ["Search registration fields", "Filter by missing documents", "Review applicant and guardian details"] },
    { title: "Admission verification", description: "Check submitted information against the institute's paper form.", items: ["Personal and contact details", "Course and fee confirmation", "Photo, signature and enclosures"] },
    { title: "Decision and history", description: "Record the reviewer decision and preserve the application history.", items: ["Return for correction", "Approve admission", "Record reviewer, timestamp and reason"] }
  ]
};
export default function Page() { return <ModuleWorkspace config={config} />; }
