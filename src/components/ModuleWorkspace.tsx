import Link from "next/link";
import { ArrowRight, ClipboardList, Layers3 } from "lucide-react";

export type WorkspaceSection = { title: string; description: string; items: string[] };
export type WorkspaceAction = { label: string; href: string; description: string };
export type WorkspaceConfig = {
  eyebrow: string;
  title: string;
  description: string;
  sections: WorkspaceSection[];
  actions?: WorkspaceAction[];
  notice?: string;
};

export default function ModuleWorkspace({ config }: { config: WorkspaceConfig }) {
  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{config.eyebrow}</span>
          <h1>{config.title}</h1>
          <p>{config.description}</p>
        </div>
        <span className="date-chip">RCLD ISLAMPUR</span>
      </div>
      {config.notice ? (
        <div className="notice-panel">
          <b>Module implementation status</b>
          <p>{config.notice}</p>
        </div>
      ) : null}
      {config.actions?.length ? (
        <div className="workspace-actions">
          {config.actions.map((action) => (
            <Link className="workspace-action" href={action.href} key={action.href}>
              <span><b>{action.label}</b><small>{action.description}</small></span>
              <ArrowRight size={17} />
            </Link>
          ))}
        </div>
      ) : null}
      <div className="workspace-section-heading">
        <span className="workspace-section-icon"><Layers3 size={18} /></span>
        <div><h2>Work areas</h2><p>Functional areas defined for this ERP module</p></div>
      </div>
      <div className="workspace-grid">
        {config.sections.map((section) => (
          <article className="workspace-card" key={section.title}>
            <div className="workspace-card-icon"><ClipboardList size={18} /></div>
            <h3>{section.title}</h3>
            <p>{section.description}</p>
            <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>
          </article>
        ))}
      </div>
    </section>
  );
}
