import SkillResources, { type SkillResource } from './SkillResources';
import { exportSkillPackage } from './exportPackage';
import { clientError, hasServerFeature } from '../../shared/lib/client';
import { useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import { downloadText } from '../../shared/lib/api';
import { skillChanged, type SkillDetails, type SkillDraft } from './state';
import { shortcutFromName } from './shortcut';
import { skillCommandName } from '../chat/composer/commands/parser';
export default function SkillEditor({
  skill,
  draft,
  userId,
  disabled,
  onSaved,
  onWorking,
  onReload,
  onDirty,
}: {
  skill?: SkillDetails;
  draft?: SkillDraft;
  userId: string;
  disabled: boolean;
  onSaved: (skill: SkillDetails) => void;
  onWorking: (v: boolean) => void;
  onReload?: () => void;
  onDirty: (v: boolean) => void;
}) {
  const [name, setName] = useState(skill?.name ?? draft?.name ?? '');
  const [customSlug, setCustomSlug] = useState(skill?.slug || draft?.slug || undefined);
  const slug = customSlug ?? shortcutFromName(name);
  const validShortcut = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [description, setDescription] = useState(skill?.description ?? draft?.description ?? '');
  const [instructions, setInstructions] = useState(
    skill?.instructions ?? draft?.instructions ?? '',
  );
  const [enabled, setEnabled] = useState(skill?.enabled ?? true);
  const runtime = hasServerFeature('skill-runtime');
  const [automatic, setAutomatic] = useState(skill?.automatic ?? false);
  const [resources, setResources] = useState<SkillResource[]>(
    skill?.resources ?? draft?.resources ?? [],
  );
  const [exporting, setExporting] = useState(false);
  const modified =
    !skill ||
    name !== skill.name ||
    slug !== skill.slug ||
    description !== skill.description ||
    instructions !== skill.instructions ||
    enabled !== skill.enabled ||
    automatic !== (skill.automatic ?? false) ||
    JSON.stringify(resources) !== JSON.stringify(skill.resources ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      className="form-stack skill-editor"
      onChange={() => onDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        if (saving || disabled || !name.trim() || !instructions.trim()) return;
        if (!validShortcut || (runtime && automatic && enabled && !description.trim())) {
          setOptionsOpen(true);
          setError(
            !validShortcut
              ? 'Use letters, numbers and single hyphens in the shortcut.'
              : 'Add a description so Redchats knows when to use this skill.',
          );
          return;
        }
        setSaving(true);
        onWorking(true);
        setError('');
        void workspace
          .saveSkill({
            id: skill?.id,
            name,
            slug,
            description,
            instructions,
            enabled,
            revision: skill?.revision ?? 0,
            ...(runtime ? { automatic, resources } : {}),
          })
          .then((saved) => {
            skillChanged({ userId, id: saved.id, removed: !saved.enabled });
            onSaved(saved);
          })
          .catch((e: Error) => {
            setError(e.message);
            if (/shortcut/i.test(e.message)) setOptionsOpen(true);
          })
          .finally(() => {
            setSaving(false);
            onWorking(false);
          });
      }}
    >
      <label>
        Name
        <input
          data-autofocus
          autoFocus
          required
          maxLength={100}
          value={name}
          placeholder="Writing partner"
          disabled={saving || disabled}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        Instructions
        <textarea
          required
          rows={6}
          maxLength={8000}
          value={instructions}
          placeholder="Describe the task, expected result and constraints."
          disabled={saving || disabled}
          onChange={(e) => setInstructions(e.target.value)}
        />
        <span className="field-help">
          {instructions.length.toLocaleString()} / 8,000 characters. A skill uses the tools already
          available in chat.
        </span>
      </label>
      <details
        className="skill-editor-options"
        open={optionsOpen}
        onToggle={(event) => setOptionsOpen(event.currentTarget.open)}
      >
        <summary>
          Skill options
          {slug && <code>/{skillCommandName(slug)}</code>}
        </summary>
        <div className="skill-editor-options-fields">
          <label>
            Shortcut
            <input
              maxLength={64}
              value={slug}
              placeholder="writing-partner"
              disabled={saving || disabled}
              onChange={(e) => setCustomSlug(e.target.value.toLowerCase())}
            />
          </label>
          <label>
            Description
            <textarea
              rows={2}
              maxLength={2000}
              value={description}
              placeholder="When should Redchats use this skill?"
              disabled={saving || disabled}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label className="skill-enabled">
            <input
              type="checkbox"
              checked={enabled}
              disabled={saving || disabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            Available in chat
          </label>
          {runtime && (
            <>
              <label className="skill-enabled">
                <input
                  type="checkbox"
                  checked={automatic}
                  disabled={saving || disabled || !enabled}
                  onChange={(e) => setAutomatic(e.target.checked)}
                />
                Use automatically when relevant
              </label>
              <p className="field-help">
                Requires a description. Only the description is offered for discovery; full
                instructions load when needed. Turning availability off also disables automatic use.
              </p>
              <SkillResources
                onWorking={onWorking}
                values={resources}
                disabled={saving || disabled}
                onChange={(values) => {
                  setResources(values);
                  onDirty(true);
                }}
              />
            </>
          )}
        </div>
      </details>
      {error && (
        <p role="alert" className="form-error">
          {error}
          {onReload && (
            <button type="button" onClick={onReload}>
              Reload saved skill
            </button>
          )}
        </p>
      )}
      <div className="skill-actions">
        {runtime && skill && (
          <button
            type="button"
            className="secondary-button"
            disabled={saving || disabled || modified || exporting}
            title={
              modified
                ? 'Save changes before exporting the package'
                : 'Download instructions and text references'
            }
            onClick={async () => {
              setExporting(true);
              onWorking(true);
              setError('');
              try {
                await exportSkillPackage(skill.id, skill.revision);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setExporting(false);
                onWorking(false);
              }
            }}
          >
            {exporting ? 'Exporting…' : 'Export package'}
          </button>
        )}
        <button
          className="primary-button"
          disabled={saving || disabled || !name.trim() || !instructions.trim()}
        >
          {saving ? 'Saving…' : skill ? 'Save changes' : 'Save skill'}
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={saving || !instructions.trim()}
          onClick={() =>
            downloadText(
              `${slug.replace(/[^a-z0-9-]/g, '').slice(0, 64) || 'skill'}.md`,
              `---\nname: ${JSON.stringify(name)}\nslug: ${JSON.stringify(slug)}\ndescription: ${JSON.stringify(description)}\n---\n\n${instructions}\n`,
            ).catch(clientError)
          }
        >
          Export Markdown
        </button>
        {resources.length > 0 && (
          <span className="field-help">
            Package export includes references. Markdown exports instructions only.
          </span>
        )}
        {onReload && (
          <button type="button" disabled={saving || disabled} onClick={onReload}>
            Reload saved skill
          </button>
        )}
      </div>
    </form>
  );
}
