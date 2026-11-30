import { useEffect, useState, type FormEvent } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import Modal from '../../shared/ui/Modal';
import { projectChanged, type ProjectDetails } from './state';

export default function WorkProjectRule({
  projectId,
  userId,
  initialRule,
  onClose,
  onSaved,
}: {
  projectId: string;
  userId: string;
  initialRule: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [project, setProject] = useState<ProjectDetails>();
  const [rule, setRule] = useState(initialRule);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setProject(undefined);
    setError('');
    void workspace
      .project(projectId, controller.signal)
      .then((current) => {
        if (!controller.signal.aborted) setProject(current);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [projectId, reload]);

  const instructions = [project?.instructions.trim(), rule.trim()].filter(Boolean).join('\n\n');
  const overflow = Array.from(instructions).length > 8000;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project || saving || !rule.trim() || overflow) return;
    setError('');
    setSaving(true);
    try {
      const saved = await workspace.saveProject({
        id: project.id,
        name: project.name,
        color: project.color,
        description: project.description,
        revision: project.revision,
        instructions,
      });
      projectChanged({ userId, projectId: saved.id });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save the rule.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal
      title="Review a project rule"
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <form className="work-project-rule" onSubmit={(event) => void save(event)}>
        {project && (
          <p>
            This rule will apply to future conversations in <strong>{project.name}</strong>.
          </p>
        )}
        {!project && !error && <p role="status">Loading project…</p>}
        <label>
          Rule to add
          <textarea
            data-autofocus
            rows={4}
            maxLength={8000}
            value={rule}
            onChange={(event) => setRule(event.target.value)}
            disabled={saving}
          />
        </label>
        {project?.instructions && (
          <details>
            <summary>Current instructions</summary>
            <p>{project.instructions}</p>
          </details>
        )}
        {overflow && <p role="alert">The project’s instructions would exceed 8,000 characters.</p>}
        {error && (
          <p role="alert">
            {error}{' '}
            <button type="button" onClick={() => setReload((n) => n + 1)}>
              Reload project
            </button>
          </p>
        )}
        <button type="submit" disabled={!project || !rule.trim() || overflow || saving}>
          {saving ? 'Saving…' : 'Save project rule'}
        </button>
      </form>
    </Modal>
  );
}
