import { useEffect, useState } from 'react';
import { ChevronRight, LoaderCircle, Pencil, Save } from 'lucide-react';
import type { PlanBlock } from './fixtures.ts';
import { PLAN_BLOCKS, PLAN_CRUMBS, PLAN_TITLE } from './fixtures.ts';
import { agentPlanGet, agentPlanSave } from '../bridge/ports/plan.ts';
import { isTauriAvailable } from './browserPreview.ts';
import MarkdownText from '../chat/MarkdownText.tsx';
import type { PlanBuildSource } from '../chat/planBuild.ts';
import './panes.css';

export interface PlanDocPaneProps {
  crumbs?: string[];
  title?: string;
  blocks?: PlanBlock[];
  /** Host send for Build: receives the current plan markdown; must really send it. */
  onBuild?: (plan: PlanBuildSource) => void | Promise<void>;
  documentId?: string;
  /**
   * Plan key for agent_plan_get/agent_plan_save in real mode (Tauri
   * without explicit fixture blocks). PanesHost supplies a stable id.
   */
  sessionId?: string;
}

function renderBlock(block: PlanBlock, i: number) {
  switch (block.kind) {
    case 'h2':
      return <h2 key={i}>{block.text}</h2>;
    case 'p':
      return <p key={i}>{block.text}</p>;
    case 'ol':
      return (
        <ol key={i}>
          {block.items.map((item) => (
            <li key={item.lead}>
              <strong>{item.lead}</strong>
              {item.rest}
            </li>
          ))}
        </ol>
      );
    case 'code':
      return (
        <div className="rp-plan-code" key={i}>
          {block.lines.map((line, li) => (
            <div key={li}>
              {line.map((tok, ti) => (
                <span key={ti} className={tok.c ? `rp-tok-${tok.c}` : undefined}>{tok.text}</span>
              ))}
              {line.length === 0 ? ' ' : null}
            </div>
          ))}
        </div>
      );
  }
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Plan document: breadcrumb, prose/code blocks, orange Build action.
 * Inside Tauri (no fixture blocks supplied) this is a REAL saved
 * plan: markdown loads/saves via agent_plan_get/agent_plan_save
 * keyed by `sessionId`, edits go through the markdown editor with an
 * explicit Save, and Build saves dirty edits first, then hands the
 * plan text to `onBuild` (the host sends it to the agent). Outside
 * Tauri, or with explicit `blocks`, it stays the labelled fixture
 * preview. Build without an `onBuild` host stays honestly disabled.
 */
export function PlanDocPane({ crumbs, title, blocks, onBuild, sessionId, documentId }: PlanDocPaneProps) {
  const preview = blocks !== undefined || !isTauriAvailable();
  const planKey = documentId ?? sessionId;
  const [building, setBuilding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState(title ?? '');
  const [draft, setDraft] = useState('');
  const [savedTitle, setSavedTitle] = useState('');
  const [savedMarkdown, setSavedMarkdown] = useState('');
  const [savedAt, setSavedAt] = useState('');
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const dirty = draft !== savedMarkdown || draftTitle !== savedTitle;

  useEffect(() => {
    if (preview || !planKey) return;
    let cancelled = false;
    setLoadState('loading');
    setEditing(false);
    setBuildError(null);
    setSaveState('idle');
    agentPlanGet({ sessionId: planKey })
      .then((plan) => {
        if (cancelled) return;
        const nextTitle = plan?.title ?? title ?? '';
        const nextMarkdown = plan?.markdown ?? '';
        setDraftTitle(nextTitle); setDraft(nextMarkdown);
        setSavedTitle(nextTitle); setSavedMarkdown(nextMarkdown);
        setSavedAt(plan?.updatedAt ?? '');
        setLoadState('ready');
      })
      .catch((e: unknown) => {
        if (!cancelled) { setLoadState('error'); setLoadError(errText(e)); }
      });
    return () => { cancelled = true; };
    // `title` only seeds a brand-new plan; sessionId drives reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, planKey]);

  const markEdited = () => setSaveState((s) => (s === 'saved' ? 'idle' : s));

  const save = async (): Promise<boolean> => {
    if (preview || !planKey || saveState === 'saving') return false;
    setSaveState('saving'); setSaveError(null);
    try {
      const plan = await agentPlanSave({ sessionId: planKey, title: draftTitle, markdown: draft });
      setDraftTitle(plan.title); setDraft(plan.markdown);
      setSavedTitle(plan.title); setSavedMarkdown(plan.markdown);
      setSavedAt(plan.updatedAt ?? '');
      setSaveState('saved');
      return true;
    } catch (e) {
      setSaveState('error'); setSaveError(errText(e));
      return false;
    }
  };

  const build = async () => {
    if (building || !onBuild || (!preview && (loadState !== 'ready' || !draft.trim()))) return;
    setBuilding(true);
    setBuildError(null);
    try {
      if (!preview && dirty && !(await save())) return; // save error surfaces in the status row
      await onBuild({ title: preview ? title ?? PLAN_TITLE : draftTitle, summary: preview ? '' : draft });
    } catch (error) {
      setBuildError(errText(error));
    } finally { setBuilding(false); }
  };

  const shownTitle = preview ? (title ?? PLAN_TITLE) : (draftTitle || savedTitle || 'Plan');
  const shownCrumbs = preview ? (crumbs ?? PLAN_CRUMBS) : (crumbs ?? ['Plans', shownTitle]);
  const shownBlocks = blocks ?? PLAN_BLOCKS;
  const statusText = saveState === 'saving'
    ? 'Saving…'
    : saveState === 'error'
      ? `Save failed: ${saveError}`
      : dirty
        ? 'Unsaved changes'
        : savedAt
          ? `Saved · ${savedAt}`
          : 'New plan (nothing saved yet)';

  return (
    <div className="rp" aria-label={`Plan document: ${shownTitle}`}>
      <div className="rp-crumbs" aria-label="Breadcrumb">
        {shownCrumbs.map((c, i) => (
          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            {i > 0 && <ChevronRight aria-hidden />}
            <span className={i === shownCrumbs.length - 1 ? 'rp-crumb-last' : undefined}>{c}</span>
          </span>
        ))}
        {preview ? <span className="rp-decided-label">Preview</span> : null}
        <span className="rp-crumbs-spacer" />
        {/* No model pill: the Build hand-off carries plan text only,
            so a picker here would select nothing downstream. */}
        <span className="rp-build-split">
          <button
            type="button"
            className="rp-btn rp-btn-orange rp-build-main"
            onClick={() => void build()}
            disabled={building || !onBuild || (!preview && (loadState !== 'ready' || !draft.trim() || saveState === 'saving'))}
            title={onBuild ? undefined : preview ? 'Build needs the desktop app' : 'Build sends the plan to the agent — no agent connection is wired'}
            aria-label="Build plan"
          >
            {building ? (
              <>
                <LoaderCircle aria-hidden className="rp-spin" /> Building…
              </>
            ) : (
              'Build'
            )}
          </button>
        </span>
      </div>

      <div className="rp-plan-scroll">
        <div className="rp-plan-body">
          {preview ? (
            shownBlocks.map(renderBlock)
          ) : loadState === 'loading' ? (
            <p>Loading plan…</p>
          ) : loadState === 'error' ? (
            <p role="alert">Couldn't load the saved plan: {loadError}</p>
          ) : !sessionId ? (
            <p role="alert">No plan session is configured for this pane, so there is no saved plan to load.</p>
          ) : (
            <>
              {buildError ? <p role="alert">{buildError}</p> : null}
              <button type="button" className="rp-btn" onClick={() => setEditing((value) => !value)}
                aria-expanded={editing}>
                <Pencil aria-hidden /> {editing ? 'Show plan' : 'Edit plan'}
              </button>
              {editing ? <>
              <label style={{ display: 'block', fontSize: 12.5, marginBottom: 8 }}>
                Title
                <input
                  value={draftTitle}
                  onChange={(e) => { setDraftTitle(e.target.value); markEdited(); }}
                  aria-label="Plan title"
                  style={{ display: 'block', width: '100%', marginTop: 4, font: 'inherit', fontSize: 14 }}
                />
              </label>
              <textarea
                value={draft}
                onChange={(e) => { setDraft(e.target.value); markEdited(); }}
                aria-label="Plan markdown"
                rows={14}
                spellCheck={false}
                style={{ display: 'block', width: '100%', font: 'inherit', fontSize: 13, lineHeight: 1.5 }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  className="rp-btn"
                  disabled={!dirty || saveState === 'saving'}
                  onClick={() => void save()}
                  title={dirty ? 'Save this plan to the host (agent_plan_save)' : 'No unsaved changes'}
                >
                  <Save aria-hidden /> {saveState === 'saving' ? 'Saving…' : 'Save plan'}
                </button>
                <span role="status" style={{ fontSize: 12.5 }}>{statusText}</span>
              </div>
              </> : null}
              {!editing && (draft.trim()
                ? <MarkdownText text={draft} />
                : <p>This plan is empty. Choose Edit plan to add content.</p>)}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
