// Diff-bundle card (A-03/A-21, F12-T2): per-file NET diffs via
// the review folder's single hunk derivation (imported from
// review/HunkDiff.tsx — refs/kinds/totals are derived here, hunks
// never are, X-17). Binary/untracked files are named rows, never
// fake-diffed. Bundle apply = review R-23a serial half: preflight
// each file at click time, apply sorted by path, exact per-file
// outcomes; earlier files stay applied on mid-bundle failure and
// no rollback is claimed. Preflight-all is F19. F22-T2 mounts the
// synced shared renderer here: FileBundleDownload files-mode
// (entries = stored after-texts; deleted/binary/untracked rows are
// excluded, never fabricated), controlled FilePreviewTabs strip,
// and SourceDocument line-suggest on the selected preview when the
// host wires `onSuggest` (≤1500-line guard is SourceDocument's).

import { useId, useMemo, useState } from 'react';
import {
  FileBundleDownload, FilePreviewTabs, SourceDocument, type SourceSuggestion,
} from '@workspace/chat-ui';
import { highlightText, languageForPath } from '../files/languageGrammars.ts';
import { codeReview } from '../bridge/ports/proposals.ts';
import { HunkDiff } from '../review/HunkDiff.tsx';
import type { DiffBundlePayload } from './ArtifactRegistry.ts';
import {
  applyBundleSerial, deriveBundleFiles, formatNamedRowSize, summarizeBundle,
  type BundleFileDerived, type BundleFileRef,
} from './bundleModel.ts';
import {
  bundleDownloadNote, bundlePreviewFor, bundlePreviewNote, bundlePreviewTabs,
  bundleZipEntries, resolveActivePreviewId, suggestPassthrough,
} from './bundleMountModel.ts';
import type { ProposalOutcome } from '../review/proposalModel.ts';
import './artifacts.css';

export interface DiffBundleArtifactProps {
  payload: DiffBundlePayload;
  account?: string;
  root?: string;
  /** Per-file apply seam; default: bridge `codeReview` when account+root set. */
  onApplyFile?(file: BundleFileRef): Promise<unknown>;
  onOpenFile?(path: string): void;
  onDownloadFile?(path: string): void;
  onOpenInReview?(path: string): void;
  /** Line-suggest seam (A-21c): {file,line,text,request} lands in the next draft. */
  onSuggest?(suggestion: SourceSuggestion): void;
}

const KIND_BADGE: Record<string, string> = {
  created: 'Created', deleted: 'Deleted', edited: 'Edited', binary: 'Binary', untracked: 'Untracked',
};

function outcomeFor(outcomes: ProposalOutcome[] | null, id: string): ProposalOutcome | undefined {
  return outcomes?.find((o) => o.id === id);
}

function FileRow(props: {
  derived: BundleFileDerived;
  bundleInexact: boolean;
  outcome?: ProposalOutcome;
  onOpenFile?: (path: string) => void;
  onDownloadFile?: (path: string) => void;
  onOpenInReview?: (path: string) => void;
}) {
  const { derived } = props;
  const file = derived.file;
  const fileInexact = file.exact === false || props.outcome?.status === 'failed' || props.outcome?.status === 'skipped';
  const showHunks = !props.bundleInexact && !fileInexact && !derived.isNamedRow;
  const preparing = file.generationState === 'preparing';
  const genFailed = file.generationState === 'failed';

  return (
    <article className="cm-art-bundle-file" aria-label={`${file.path} (${derived.kindLabel})`}>
      <div className="cm-art-bundle-file-head">
        <span className="cm-art-bundle-path" title={file.path}>{file.path}</span>
        <span className="cm-art-badge">{KIND_BADGE[derived.kindLabel] ?? derived.kindLabel}</span>
        {file.phase !== undefined ? <span className="cm-art-badge">{file.phase}</span> : null}
        {file.revision !== undefined ? <span className="cm-art-rev">rev {file.revision}</span> : null}
        {fileInexact ? <span className="cm-art-badge cm-art-badge--inexact">Inexact</span> : null}
        {!derived.isNamedRow ? <span className="cm-art-stats">+{derived.added} −{derived.deleted}</span> : null}
        <span className="cm-art-spacer" />
        {props.onOpenInReview !== undefined ? (
          <button type="button" className="cm-art-btn cm-art-btn--small"
            onClick={() => props.onOpenInReview?.(file.path)}>Open in Review</button>
        ) : (
          <span className="cm-art-note" title="The Review pane seam is not wired in this host.">Review seam unwired</span>
        )}
        <button type="button" className="cm-art-btn cm-art-btn--small" disabled={props.onOpenFile === undefined}
          title={props.onOpenFile === undefined ? 'Files seam not wired in this host.' : `Open ${file.path}`}
          onClick={() => props.onOpenFile?.(file.path)}>Open</button>
        {props.onDownloadFile !== undefined ? (
          <button type="button" className="cm-art-btn cm-art-btn--small"
            onClick={() => props.onDownloadFile?.(file.path)}>Download</button>
        ) : null}
      </div>

      {preparing ? <p className="cm-art-note" role="status">Preparing a downloadable file…</p> : null}
      {genFailed ? (
        <p className="cm-art-alert" role="alert">File generation did not finish — this placeholder is not an artifact.</p>
      ) : null}

      {file.generatedDocument !== undefined ? (
        <p className="cm-art-note" role="status">
          Generated document
          {file.generatedDocument.sourcePath !== undefined
            ? ` — source ${file.generatedDocument.sourcePath} (${file.generatedDocument.sourceKind ?? 'source'}) stored beside it`
            : ''}
          {file.generatedDocument.renderVerify !== undefined
            ? ` · render-verify: ${file.generatedDocument.renderVerify}`
            : ' · render-verify: not recorded'}
          {'. Semantic per-page diff is sequenced in files F-21; no bytewise PDF diff is shown.'}
        </p>
      ) : null}

      {derived.isNamedRow ? (
        <p className="cm-art-note" role="status">
          {derived.kindLabel === 'binary' ? 'Binary file' : 'Untracked file'} — listed by name and size
          ({formatNamedRowSize(file)}); no diff is faked for it.
        </p>
      ) : fileInexact || props.bundleInexact ? (
        <p className="cm-art-inexact-note" role="alert">
          Inexact — the trustworthy net diff for this file is cleared and not shown. Its per-file outcome remains listed.
        </p>
      ) : showHunks ? (
        <HunkDiff path={file.path} before={file.before} after={file.after} />
      ) : null}

      {props.outcome !== undefined ? (
        <p className="cm-art-note">Apply outcome: <strong>{props.outcome.status}</strong>
          {props.outcome.message !== '' ? ` — ${props.outcome.message}` : ''}</p>
      ) : null}
    </article>
  );
}

export function DiffBundleArtifact(props: DiffBundleArtifactProps) {
  const [busy, setBusy] = useState(false);
  const [outcomes, setOutcomes] = useState<ProposalOutcome[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedTabId, setSelectedTabId] = useState<string | undefined>(undefined);
  const uid = useId().replace(/[^a-z0-9]/gi, '');

  const files = props.payload.files ?? [];
  const derived = useMemo(() => deriveBundleFiles(files), [files]);
  const summary = summarizeBundle(derived, props.payload.exact);
  const wired = props.account !== undefined && props.root !== undefined;
  const seam = props.onApplyFile ?? (wired
    ? (file: BundleFileRef) => (file.revision === undefined
        ? Promise.reject(new Error(`No revision recorded for ${file.path} — preflight refuses it.`))
        : codeReview({ account: props.account as string, root: props.root as string, id: file.id, revision: file.revision }))
    : undefined);
  const ordered = useMemo(
    () => [...derived].sort((a, b) => (a.file.path < b.file.path ? -1 : a.file.path > b.file.path ? 1 : 0)),
    [derived],
  );
  // F22 mounts (A-21c): zip entries + download note, controlled preview
  // tabs with resolved active file, and its preview/suggest state.
  const zipEntries = useMemo(() => bundleZipEntries(ordered), [ordered]);
  const downloadNote = bundleDownloadNote(ordered, zipEntries);
  const tabs = useMemo(() => bundlePreviewTabs(ordered), [ordered]);
  const activeTabId = resolveActivePreviewId(tabs, selectedTabId);
  const activeFile = ordered.find((d) => d.file.id === activeTabId) ?? ordered[0];
  const activeOutcome = activeFile !== undefined ? outcomeFor(outcomes, activeFile.file.id) : undefined;
  const activeCleared = summary.inexact
    || activeOutcome?.status === 'failed' || activeOutcome?.status === 'skipped';
  const preview = activeFile !== undefined ? bundlePreviewFor(activeFile, activeCleared) : null;
  const previewNote = preview !== null ? bundlePreviewNote(preview) : null;
  const previewSuggest = preview !== null ? suggestPassthrough(preview, props.onSuggest) : undefined;
  const activeLanguage = activeFile !== undefined ? languageForPath(activeFile.file.path) : null;

  const applyAll = async () => {
    if (seam === undefined || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await applyBundleSerial(files, seam);
      setOutcomes(result.outcomes);
      setNotice(result.delta.exact
        ? `Applied ${result.outcomes.filter((o) => o.status === 'applied').length} file(s) serially in sorted order, preflighting each at click time.`
        : 'Apply finished with failures or skips — the bundle is labelled inexact. Earlier applied files stay applied; no rollback is claimed.');
    } catch (cause) {
      setNotice(`Bundle apply failed: ${cause instanceof Error ? cause.message : 'apply failed'}. Per-file outcomes above stand; no rollback is claimed.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cm-art-bundle">
      <p className="cm-art-bundle-head">
        <strong>{summary.inexact
          ? `Diff bundle inexact · ${summary.fileCount} file${summary.fileCount === 1 ? '' : 's'} (net diff cleared)`
          : `Diff bundle · ${summary.fileCount} file${summary.fileCount === 1 ? '' : 's'} +${summary.added} −${summary.deleted}`}</strong>
        <span className="cm-art-spacer" />
        <FileBundleDownload files={zipEntries} filename="diff-bundle.zip" />
        <button type="button" className="cm-art-btn cm-art-btn--primary" disabled={seam === undefined || busy || summary.fileCount === 0}
          title={seam === undefined ? 'No apply seam is wired for this bundle in this host.' : 'Preflight each file at click time, then apply serially in sorted order'}
          onClick={() => void applyAll()}>
          {busy ? 'Applying…' : 'Apply bundle'}
        </button>
      </p>
      {downloadNote !== null ? <p className="cm-art-note">{downloadNote}</p> : null}
      {summary.inexact ? (
        <p className="cm-art-inexact-note" role="alert">
          Inexact bundle — a constituent delta is not exact, so no trustworthy net diff is presented.
          Per-file outcomes remain individually listed below.
        </p>
      ) : null}
      {outcomes !== null && outcomes.length > 0 ? (
        <ul className="cm-art-outcomes" aria-label="Bundle apply per-file outcomes" aria-live="polite">
          {outcomes.map((o) => (
            <li key={o.id}><strong>{o.status}</strong> — {o.path}{o.message !== '' ? <span>: {o.message}</span> : null}</li>
          ))}
        </ul>
      ) : null}
      {notice !== null ? <p className="cm-art-notice" role="status">{notice}</p> : null}
      {activeFile !== undefined && preview !== null ? (
        <div className="cm-art-bundle-preview">
          <FilePreviewTabs files={tabs} active={activeTabId ?? ''}
            onSelect={(tab) => setSelectedTabId(tab.id)}
            panelId={`cm-bundle-${uid}-panel`} idPrefix={`cm-bundle-${uid}-tab`} />
          <div
            role={tabs.length > 1 ? 'tabpanel' : undefined}
            id={tabs.length > 1 ? `cm-bundle-${uid}-panel` : undefined}
            aria-labelledby={tabs.length > 1 ? `cm-bundle-${uid}-tab-${activeFile.file.id}` : undefined}
            aria-label={tabs.length > 1 ? undefined : activeFile.file.path}>
            {preview.state === 'source' ? (
              <SourceDocument text={preview.text}
                highlighted={highlightText(preview.text, activeLanguage)}
                filename={activeFile.file.path} language={activeLanguage ?? ''}
                onSuggest={previewSuggest} />
            ) : previewNote !== null ? (
              <p className={previewNote.tone === 'alert' ? 'cm-art-alert'
                : previewNote.tone === 'inexact' ? 'cm-art-inexact-note' : 'cm-art-note'}
                role={previewNote.tone === 'note' ? 'status' : 'alert'}>{previewNote.text}</p>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="cm-art-bundle-files">
        {ordered.map((d) => (
          <FileRow key={d.file.id} derived={d} bundleInexact={summary.inexact}
            outcome={outcomeFor(outcomes, d.file.id)}
            onOpenFile={props.onOpenFile} onDownloadFile={props.onDownloadFile} onOpenInReview={props.onOpenInReview} />
        ))}
      </div>
    </div>
  );
}
