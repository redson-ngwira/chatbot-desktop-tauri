import { FileText, Plus } from 'lucide-react';

export default function ProjectOutputs() {
  return (
    <aside className="project-outputs" aria-label="Project outputs">
      <header>
        <strong>Outputs</strong>
        <button disabled title="Creating files and sites needs backend support" aria-label="Add output">
          <Plus size={15} />
        </button>
      </header>
      <p>Create a file or site</p>
      <div className="project-outputs-empty">
        <FileText size={24} strokeWidth={1.4} />
        <span>Files and sites will appear here.</span>
      </div>
    </aside>
  );
}
