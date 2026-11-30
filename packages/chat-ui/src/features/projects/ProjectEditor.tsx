import { useState } from 'react';
import { Check, Folder } from 'lucide-react';
import { workspace } from '../../shared/graphql/workspace';
import { projectChanged, type ProjectDetails } from './state';
import ProjectSetupFields, { type ProjectSetup } from './ProjectSetupFields';
import ProjectIconPicker from './ProjectIconPicker';
export default function ProjectEditor({
  project,
  userId,
  onSaved,
  disabled,
  onWorking,
  onSetup,
}: {
  project?: ProjectDetails;
  userId: string;
  onSaved: (p: ProjectDetails) => void;
  disabled: boolean;
  onWorking?: (working: boolean) => void;
  onSetup?: (setup: ProjectSetup) => void;
}) {
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [instructions, setInstructions] = useState(project?.instructions ?? '');
  const [color, setColor] = useState(project?.color ?? 'slate');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [setup, setSetup] = useState<ProjectSetup>({ folders: [], memoryMode: 'default' });
  const [icon, setIcon] = useState('folder');
  return (
    <form
      className="form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving || disabled) return;
        setSaving(true);
        onWorking?.(true);
        onSetup?.({ ...setup, icon, color });
        setError('');
        void workspace
          .saveProject({
            id: project?.id,
            name,
            description,
            instructions,
            color,
            revision: project?.revision ?? 0,
          })
          .then((saved) => {
            projectChanged({ userId, projectId: saved.id });
            onSaved(saved);
          })
          .catch((e) => setError(e.message))
          .finally(() => {
            setSaving(false);
            onWorking?.(false);
          });
      }}
    >
      <label>
        Project name
        <div className="project-name-field">
          <ProjectIconPicker
            icon={icon}
            color={color}
            disabled={saving || disabled}
            onChange={(nextIcon, nextColor) => {
              setIcon(nextIcon);
              setColor(nextColor);
            }}
          />
          <input
            data-autofocus
            autoFocus
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={saving || disabled}
            placeholder="Name your project"
          />
        </div>
      </label>
      <ProjectSetupFields
        disabled={saving || disabled}
        onChange={(patch) => setSetup((previous) => ({ ...previous, ...patch }))}
      />
      {project && (
        <>
      <fieldset className="project-color-picker" disabled={saving || disabled}>
        <legend>Folder color</legend>
        <div>
          {['slate', 'blue', 'green', 'amber', 'violet'].map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="project-color"
                aria-label={value}
                checked={color === value}
                onChange={() => setColor(value)}
              />
              <span className={`project-color-${value}`} aria-hidden="true">
                {color === value ? <Check size={17} /> : <Folder size={17} />}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        Description <span className="field-help">Optional</span>
        <textarea
          maxLength={2000}
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={saving || disabled}
          placeholder="What are you working on?"
        />
      </label>
        </>
      )}
      {project && (
        <>
          <label>
            Instructions <span className="field-help">Optional</span>
            <textarea
              maxLength={8000}
              rows={5}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              disabled={saving || disabled}
              placeholder="How should the assistant respond in this project?"
            />
          </label>
          <p className="field-help">Instructions apply to future replies in this project.</p>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="primary-button" disabled={saving || disabled || !name.trim()}>
        {saving ? 'Saving…' : project ? 'Save project' : 'Create project'}
      </button>
    </form>
  );
}
