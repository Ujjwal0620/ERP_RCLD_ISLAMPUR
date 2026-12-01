import ModuleWorkspace, { type WorkspaceConfig } from "@/components/ModuleWorkspace";

const config: WorkspaceConfig = {
  eyebrow: "INTELLIGENCE",
  title: "AI Copilot",
  description: "An assistant for understanding institute operations using information the signed-in user is authorized to access.",
  notice: "The legacy ZIP contains an AI chat screen and API. This TypeScript ERP currently has no permission-filtered AI provider integration. Chat and write actions must remain disabled until provider credentials, retrieval permissions, source citations and confirmation controls are implemented.",
  sections: [
    { title: "Ask about institute data", description: "Natural-language questions over authorized operational records.", items: ["Student and admission summaries", "Batch and attendance summaries", "Fee and collection explanations"] },
    { title: "Source-grounded answers", description: "Answers must be traceable to records the user can already view.", items: ["Show source records", "Respect branch and role scope", "Say when information is unavailable"] },
    { title: "Controlled actions", description: "AI suggestions must never silently change official records.", items: ["Read-only by default", "Explicit confirmation for writes", "Audit every approved action"] }
  ]
};
export default function Page() { return <ModuleWorkspace config={config} />; }
