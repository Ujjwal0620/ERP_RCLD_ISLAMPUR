import ModuleWorkspace, { type WorkspaceConfig } from "@/components/ModuleWorkspace";

const config: WorkspaceConfig = {
  eyebrow: "GROWTH & ENQUIRIES",
  title: "Marketing CRM",
  description: "Track prospective students, enquiry sources, follow-ups and admission conversion.",
  notice: "The ZIP includes a marketing relationship center. The current TypeScript project does not yet have a CRM lead model, follow-up pipeline or marketing team assignment API.",
  sections: [
    { title: "Enquiry pipeline", description: "Capture and qualify prospective student enquiries.", items: ["Enquiry source and contact details", "Interested course and preferred schedule", "Lead status and conversion outcome"] },
    { title: "Follow-up management", description: "Ensure every open enquiry has an accountable next step.", items: ["Call, visit and message history", "Next follow-up date and owner", "Overdue follow-up queue"] },
    { title: "Team performance", description: "Review enquiry activity and admission outcomes.", items: ["Employee/marketing owner assignment", "Source-wise conversion", "Period-wise enquiry reports"] }
  ]
};
export default function Page() { return <ModuleWorkspace config={config} />; }
