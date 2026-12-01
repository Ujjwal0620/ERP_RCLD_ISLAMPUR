import ModuleWorkspace, { type WorkspaceConfig } from "@/components/ModuleWorkspace";

const config: WorkspaceConfig = {
  eyebrow: "GROWTH & ENQUIRIES",
  title: "Referrals",
  description: "Maintain referral partners and track student enquiries originating from them.",
  notice: "The ZIP includes a referral directory and API. The current TypeScript project has not yet migrated referral records, referral attribution or reward/commission rules.",
  sections: [
    { title: "Referral directory", description: "Maintain individuals and organizations that refer applicants.", items: ["Referral name and contact", "Relationship and source notes", "Active/inactive status"] },
    { title: "Referral attribution", description: "Link an enquiry or admission to its referral source.", items: ["Capture referral at enquiry/admission", "Track referred applicants", "Prevent duplicate attribution"] },
    { title: "Referral analysis", description: "Understand the value and quality of referral sources.", items: ["Referral-wise enquiries", "Admission conversion", "Approved incentive records if configured"] }
  ]
};
export default function Page() { return <ModuleWorkspace config={config} />; }
