// Artifact card shell + renderer dispatch (A-01/A-02/A-13/A-19):
// collapsed row stays ONE textual line (kind + title + status);
// the expanded body shows the kind's evidence; the footer states
// provenance and the versioning regime in words. Same components
// at chat caps and inspector caps (A-02: `surface` only widens, the
// card never forks). Unknown kinds render the generic row with the
// raw payload preserved verbatim — never coerced, never dropped.
//
// Mounting (conversation folder): pass a normalised ref
// (`normalizeArtifactRef` from ArtifactRegistry.ts for seam data)
// plus the handler seams below; TodoStrip mounts separately above
// the composer.

import { useState, type ReactNode } from 'react';
import type { SourceSuggestion } from '@workspace/chat-ui';
import {
  artifactKindLabel, fallbackCollapsedLine, isKnownArtifactKind, isVersionRegime,
  normalizeArtifactRef, versionRegimeForRef, versionRegimeWording,
  type AnyArtifactRef, type KnownArtifactRef, type VersionRegime,
} from './ArtifactRegistry.ts';
import type { BundleFileRef } from './bundleModel.ts';
import { bundleCollapsedTitle, deriveBundleFiles } from './bundleModel.ts';
import { BrowserInspectionArtifact } from './BrowserInspectionArtifact.tsx';
import { CheckArtifact } from './CheckArtifact.tsx';
import { checkCollapsedTitle, toEvidenceView } from './checkModel.ts';
import { DiffBundleArtifact } from './DiffBundleArtifact.tsx';
import { MediaArtifact } from './MediaArtifact.tsx';
import { mediaDisplayName, mediaVersionRegime } from './mediaModel.ts';
import { planTitleFromFirstHeading } from './planModel.ts';
import { PlanArtifact } from './PlanArtifact.tsx';
import { PrHandoffArtifact, type OpenPullRequestFn } from './PrHandoffArtifact.tsx';
import { TodoStrip } from './TodoStrip.tsx';
import { inlineTodoSummary } from './todoModel.ts';
import { WalkthroughArtifact } from './WalkthroughArtifact.tsx';
import './artifacts.css';

export interface ArtifactCardHandlers {
  onOpenFile?(path: string): void;
  onDownloadFile?(path: string): void;
  onOpenInReview?(path: string): void;
  /** Diff-bundle line-suggest (A-21c): {file,line,text,request} lands in the next draft. */
  onSuggest?(suggestion: SourceSuggestion): void;
  onOpenExternal?(src: string): void;
  onApplyBundleFile?(file: BundleFileRef): Promise<unknown>;
  account?: string;
  root?: string;
  onQueuePlanFeedback?(message: string, feedback: string, revision: number): void;
  onApprovePlan?(message: string, revision: number): void;
  onKeepPlanning?(feedback: string): void;
  onFocusComposer?(): void;
  onSavePlanText?(text: string, revision: number): void;
  onReturnToConversation?(): void;
  planBusy?: boolean;
  recoveredApproval?: boolean;
  queuedFollowUpPresent?: boolean;
  onOpenPullRequest?: OpenPullRequestFn;
  onRefreshPrContext?(): void;
  onSendBrowserReport?(text: string): void;
  /** Media placement: false holds completed images until turn end (A-20). */
  turnEnded?: boolean;
  nextUserTurnStarted?: boolean;
}

export interface ArtifactCardProps extends ArtifactCardHandlers {
  artifact: AnyArtifactRef;
  expanded?: boolean;
  defaultExpanded?: boolean;
  /** Inspector mounts widen caps only — same card, larger room (A-02). */
  surface?: 'chat' | 'inspector';
}

function collapsedTitleFor(ref: AnyArtifactRef): string {
  if (!isKnownArtifactKind(ref.kind)) return fallbackCollapsedLine(ref);
  const known = ref as KnownArtifactRef;
  switch (known.kind) {
    case 'diff-bundle': {
      const files = (known.payload as { files?: readonly BundleFileRef[] }).files ?? [];
      return bundleCollapsedTitle(deriveBundleFiles(files), (known.payload as { exact?: boolean }).exact);
    }
    case 'plan': {
      const p = known.payload;
      const title = typeof p?.text === 'string' ? planTitleFromFirstHeading(p.text) : (ref.title ?? 'Plan');
      return typeof p?.revision === 'number' ? `Plan · ${title} (revision ${p.revision})` : `Plan · ${title}`;
    }
    case 'check': {
      const view = toEvidenceView(known.payload?.evidence);
      return view !== null
        ? checkCollapsedTitle(view, ref.title)
        : `Check · ${ref.title ?? ref.status ?? 'interim'}`;
    }
    case 'media': {
      const media = known.payload?.media;
      const name = media !== undefined && media !== null ? mediaDisplayName(media) : 'media';
      return `Viewed ${name}`;
    }
    case 'todo-snapshot': {
      const summary = inlineTodoSummary(known.payload);
      return summary ?? `Todo snapshot · ${ref.id}`;
    }
    case 'browser-inspection': return ref.title ?? 'Browser inspection';
    case 'pr-handoff': return ref.title ?? 'PR handoff';
    case 'walkthrough': return ref.title ?? 'Walkthrough';
    default: return fallbackCollapsedLine(ref);
  }
}

/** Generic unknown-kind body (A-01/A-19): verbatim kind/status, raw payload preserved. */
export function GenericArtifactCard(props: { artifact: AnyArtifactRef }) {
  const ref = props.artifact;
  let rendered = '';
  try { rendered = JSON.stringify(ref.payload ?? ref.raw ?? null, null, 2); }
  catch { rendered = String(ref.payload); }
  return (
    <div className="cm-art-generic">
      <p className="cm-art-note" role="status">
        Unknown artifact kind “{ref.kind}” — shown generically exactly as stored; it is never
        coerced to a known kind and its raw payload is preserved in history.
      </p>
      <dl className="cm-art-facts">
        <div><dt>Kind</dt><dd>{ref.kind}</dd></div>
        {ref.status !== undefined ? <div><dt>Status (verbatim)</dt><dd>{ref.status}</dd></div> : null}
        {ref.taskId !== undefined ? <div><dt>Task</dt><dd>{ref.taskId}</dd></div> : null}
      </dl>
      <pre className="cm-art-output" aria-label="Raw payload (preserved verbatim)">{rendered}</pre>
    </div>
  );
}

function renderBody(ref: AnyArtifactRef, handlers: ArtifactCardHandlers, surface: 'chat' | 'inspector'): ReactNode {
  if (!isKnownArtifactKind(ref.kind)) return <GenericArtifactCard artifact={ref} />;
  const known = ref as KnownArtifactRef;
  switch (known.kind) {
    case 'diff-bundle':
      return (
        <DiffBundleArtifact payload={known.payload} account={handlers.account} root={handlers.root}
          onApplyFile={handlers.onApplyBundleFile} onOpenFile={handlers.onOpenFile}
          onDownloadFile={handlers.onDownloadFile} onOpenInReview={handlers.onOpenInReview}
          onSuggest={handlers.onSuggest} />
      );
    case 'plan':
      return (
        <PlanArtifact payload={known.payload} busy={handlers.planBusy}
          recoveredApproval={handlers.recoveredApproval} queuedFollowUpPresent={handlers.queuedFollowUpPresent}
          onQueueFeedback={handlers.onQueuePlanFeedback} onApprove={handlers.onApprovePlan}
          onKeepPlanning={handlers.onKeepPlanning} onFocusComposer={handlers.onFocusComposer}
          onSavePlanText={handlers.onSavePlanText} onReturnToConversation={handlers.onReturnToConversation} />
      );
    case 'check':
      return <CheckArtifact payload={known.payload} inspector={surface === 'inspector'} onOpenFile={handlers.onOpenFile} />;
    case 'browser-inspection':
      return (
        <BrowserInspectionArtifact payload={known.payload} onSendToComposer={handlers.onSendBrowserReport}
          onOpenFile={handlers.onOpenFile} />
      );
    case 'pr-handoff':
      return (
        <PrHandoffArtifact payload={known.payload} onOpenPullRequest={handlers.onOpenPullRequest}
          onRefresh={handlers.onRefreshPrContext} />
      );
    case 'todo-snapshot':
      return (
        <TodoStrip snapshot={known.payload} showList nextUserTurnStarted={handlers.nextUserTurnStarted} />
      );
    case 'walkthrough':
      return <WalkthroughArtifact payload={known.payload} onOpenFile={handlers.onOpenFile} />;
    case 'media':
      return (
        <MediaArtifact media={known.payload.media} turnEnded={handlers.turnEnded}
          onOpenFile={handlers.onOpenFile} onOpenExternal={handlers.onOpenExternal} />
      );
    default:
      return <GenericArtifactCard artifact={ref} />;
  }
}

/** Explicit regime wins; media follows its typed source; else the kind default. */
function effectiveRegime(ref: AnyArtifactRef): VersionRegime | null {
  if (isVersionRegime(ref.versionRegime)) return ref.versionRegime;
  if (ref.kind === 'media' && isKnownArtifactKind(ref.kind)) {
    const payload = (ref as { payload?: unknown }).payload;
    if (typeof payload === 'object' && payload !== null && 'media' in payload) {
      const media = (payload as { media?: unknown }).media;
      if (typeof media === 'object' && media !== null) {
        return mediaVersionRegime(media as Parameters<typeof mediaVersionRegime>[0]);
      }
    }
  }
  return versionRegimeForRef(ref);
}

export function ArtifactCard(props: ArtifactCardProps) {
  const [openState, setOpenState] = useState(props.defaultExpanded === true);
  const ref = normalizeArtifactRef(props.artifact);
  const expanded = props.expanded ?? openState;
  const surface = props.surface ?? 'chat';
  const regime = effectiveRegime(ref);
  const regimeText = regime !== null
    ? versionRegimeWording(regime)
    : 'Versioning not recorded for this unknown kind — raw payload preserved.';
  const title = collapsedTitleFor(ref);

  return (
    <article className={`cm-art-card cm-art-card--${ref.kind} cm-art-card--${surface}`}
      data-kind={ref.kind} aria-label={title} title={regimeText}>
      <div className="cm-art-card-head">
        <button type="button" className="cm-art-card-toggle" aria-expanded={expanded}
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${artifactKindLabel(ref.kind)} card`}
          onClick={() => setOpenState((v) => !v)}>
          <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
        </button>
        <span className="cm-art-kind">{artifactKindLabel(ref.kind)}</span>
        <span className="cm-art-title">{title}</span>
        {ref.status !== undefined ? <span className="cm-art-badge">{ref.status}</span> : null}
      </div>
      {expanded ? (
        <>
          <div className="cm-art-card-body">{renderBody(ref, props, surface)}</div>
          <footer className="cm-art-card-foot">
            <span>{regimeText}</span>
            {ref.provenance !== undefined && ref.provenance !== '' ? <span>Provenance: {ref.provenance}</span> : null}
            {ref.taskId !== undefined ? <span>Task {ref.taskId}</span> : null}
          </footer>
        </>
      ) : null}
    </article>
  );
}

/** Dispatch entry point for conversation mounting (same card, by-kind renderer). */
export function ArtifactRenderer(props: ArtifactCardProps) {
  return <ArtifactCard {...props} />;
}
