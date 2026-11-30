import { ArrowLeft } from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import SkillDirectory from './SkillDirectory';
import SkillEditor from './SkillEditor';
import SkillImport from './SkillImport';
import SkillDelete from './SkillDelete';
import type { SkillsState, SkillSummary } from './state';
import { useSkillWorkspace } from './useSkillWorkspace';
import type { SkillDraftReview } from './SkillDraftCard';
import './skills.css';
export default function SkillsWorkspace({
  state,
  userId,
  busy,
  picking,
  onClose,
  onUse,
  onCreateWithChat,
  initialReview,
  inline = false,
}: {
  state: SkillsState;
  userId: string;
  busy: boolean;
  picking: boolean;
  onClose: () => void;
  onUse: (skill: SkillSummary) => void;
  onCreateWithChat: () => void;
  initialReview?: SkillDraftReview;
  inline?: boolean;
}) {
  const {
    page,
    setPage,
    setId,
    skill,
    setSkill,
    draft,
    setDraft,
    warnings,
    setWarnings,
    templates,
    templatesError,
    templatesLoading,
    setTemplateVersion,
    setVersion,
    loading,
    error,
    working,
    setWorking,
    dirty,
    setDirty,
    discard,
    setDiscard,
    close,
    navigate,
    back,
    edit,
  } = useSkillWorkspace(onClose, initialReview);
  const title =
    page === 'new'
      ? 'New skill'
      : page === 'import'
        ? 'Import skill'
        : page === 'edit'
          ? (skill?.name ?? 'Skill')
          : picking
            ? 'Choose skills'
            : 'Skills';
  const body = (
    <div className="skills-workspace">
        {discard && (
          <section className="skill-discard" role="alert">
            <strong>Discard unsaved changes?</strong>
            <p>Your draft has not been saved.</p>
            <div className="skill-actions">
              <button
                autoFocus
                className="danger-button"
                onClick={() => {
                  const next = discard;
                  setDiscard(null);
                  setDirty(false);
                  next();
                }}
              >
                Discard changes
              </button>
              <button
                className="secondary-button"
                onClick={() => {
                  setDiscard(null);
                  requestAnimationFrame(() =>
                    document.querySelector<HTMLInputElement>('.skill-editor input')?.focus(),
                  );
                }}
              >
                Keep editing
              </button>
            </div>
          </section>
        )}
        <div inert={!!discard}>
          {page !== 'list' && (
            <button className="skill-back" disabled={working} onClick={() => navigate(back)}>
              <ArrowLeft size={16} />
              All skills
            </button>
          )}
          {busy && (
            <p className="field-help">Finish or stop the active response before changing skills.</p>
          )}
          {page === 'list' && (
            <SkillDirectory
              state={state}
              templates={templates}
              templatesError={templatesError}
              templatesLoading={templatesLoading}
              onTemplatesRetry={() => setTemplateVersion((v) => v + 1)}
              onEdit={edit}
              onNew={() => {
                setDraft(undefined);
                setPage('new');
              }}
              onImport={() => setPage('import')}
              onCreateWithChat={() => navigate(onCreateWithChat)}
              onTemplate={(v) => {
                setDraft(v);
                setWarnings([]);
                setPage('new');
              }}
              onCreator={(v) => navigate(() => onUse(v))}
              busy={busy}
              picking={picking}
            />
          )}
          {page === 'import' && (
            <SkillImport
              onWorking={setWorking}
              onDraft={(value, notes) => {
                setDraft(value);
                setWarnings(notes);
                setDirty(true);
                setPage('new');
              }}
            />
          )}
          {warnings.length > 0 && page === 'new' && (
            <aside className="skill-warnings" aria-label="Import notes">
              <strong>Review your import</strong>
              <ul>
                {warnings.map((note, i) => (
                  <li key={i}>{note}</li>
                ))}
              </ul>
            </aside>
          )}
          {loading && page === 'edit' && <p role="status">Opening skill…</p>}
          {error && (
            <p className="form-error" role="alert">
              {error} <button onClick={() => setVersion((v) => v + 1)}>Reload skill</button>
            </p>
          )}
          {(page === 'new' || (page === 'edit' && skill)) && (
            <SkillEditor
              key={skill ? `${skill.id}:${skill.revision}` : 'draft'}
              skill={page === 'edit' ? skill : undefined}
              draft={draft}
              userId={userId}
              disabled={busy || working}
              onWorking={setWorking}
              onDirty={setDirty}
              onReload={
                page === 'edit'
                  ? () =>
                      navigate(() => {
                        setDirty(false);
                        setVersion((v) => v + 1);
                      })
                  : undefined
              }
              onSaved={(saved) => {
                setDirty(false);
                setSkill(saved);
                setId(saved.id);
                setPage('edit');
                setWarnings([]);
              }}
            />
          )}
          {page === 'edit' && skill && (
            <>
              <button
                className="primary-button"
                disabled={busy || working || !skill.enabled}
                onClick={() => navigate(() => onUse(skill))}
              >
                Start chat with this skill
              </button>
              <SkillDelete
                key={skill.id}
                skill={skill}
                userId={userId}
                disabled={busy || working || dirty}
                onWorking={setWorking}
                onDeleted={back}
              />
            </>
          )}
          {page === 'list' && picking && (
            <footer className="skill-picker-footer">
              <span>{state.selected.length} of 3 selected</span>
              <button disabled={busy || !state.selected.length} onClick={() => state.select([])}>
                Clear selection
              </button>
              <button className="primary-button" onClick={onClose}>
                Done
              </button>
            </footer>
          )}
        </div>
    </div>
  );
  if (inline) return <section className="skills-page">{body}</section>;
  return (
    <Modal wide className="skills-modal" title={title} onClose={close}>
      {body}
    </Modal>
  );
}
