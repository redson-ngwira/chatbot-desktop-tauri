import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, ChevronDown, ChevronRight, ChevronUp, FileCode2,
  PanelRight, Plus, Search, X,
} from 'lucide-react';
import type { EditorLine, SelectionRef, Tok } from './paneModel.ts';
import { selectionRefFromLines } from './paneModel.ts';
import { SelectionPill, setSelectionRefDrag, useSelectionPill } from './selectionPill.tsx';
import { EDITOR_CRUMBS, EDITOR_LINES, MARKDOWN_PROPERTIES } from './fixtures.ts';
import { useProjectFile, type SourceMatchTarget } from './projectScope.ts';
import type { EditorPaneProps } from './editorPaneProps.ts';

export type { EditorPaneProps } from './editorPaneProps.ts';
import { useFilesChangedRefresh } from './useFilesChangedRefresh.ts';
import { EditorFindBar } from './editorFindBar.tsx';
import { CrumbNavigator, EditorCrumbs } from './editorPathNav.tsx';
import { EditorFileTree } from './editorFileTree.tsx';
import { isTauriAvailable } from './browserPreview.ts';
import './panes.css';

function renderToks(toks: Tok[]) {
  return toks.map((tok, i) => (
    <span key={i} className={tok.c ? `rp-tok-${tok.c}` : undefined}>{tok.text}</span>
  ));
}

/**
 * Breadcrumb + numbered code pane; diff mode adds +/- signs and washes.
 * Selecting code lines floats the Cursor pill ("Add to Chat ⌘L" /
 * "Add to Side Chat", screenshot 23_54_22); ⌘L adds the range to the
 * main composer as a reference chip through the callbacks above.
 * With a file selection (`filePath`, else crumbs joined as a path)
 * inside Tauri, the selected file's real lines render here; explicit
 * `lines` always wins. With no selection inside Tauri the pane shows
 * "Select a file" instead of fixture lines; outside Tauri the fixture
 * lines (browser preview only) render unchanged.
 */
export function EditorPane({
  crumbs: crumbsProp,
  lines: linesProp,
  filePath,
  workspace,
  sourceMatch,
  activeSessionId,
  diff = false,
  selectedNo,
  properties,
  onAddToChat,
  onAddToSideChat,
  onOpenPath,
}: EditorPaneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const propPath = filePath || (crumbsProp ? crumbsProp.join('/') : undefined) || undefined;
  // Local file history for Back/Forward: every distinct file the
  // host opens in this pane is pushed; Back/Forward move the view
  // pointer and the pane re-reads that file for real. A new host
  // selection truncates the forward entries (browser semantics).
  type Location = { path: string; match?: SourceMatchTarget };
  const histRef = useRef<{ list: Location[]; idx: number }>(propPath
    ? { list: [{ path: propPath, match: sourceMatch }], idx: 0 }
    : { list: [], idx: -1 });
  const [, setHistTick] = useState(0);
  useEffect(() => {
    if (!propPath || linesProp) return;
    const cur = histRef.current;
    const current = cur.list[cur.idx];
    if (current?.path === propPath && current.match === sourceMatch) return;
    const list = [...cur.list.slice(0, cur.idx + 1), { path: propPath, match: sourceMatch }];
    histRef.current = { list, idx: list.length - 1 };
    setHistTick((t) => t + 1);
  }, [propPath, linesProp, sourceMatch]);
  const { list: histList, idx: histIdx } = histRef.current;
  const location = !linesProp && histIdx >= 0 ? histList[histIdx] : undefined;
  const selectionPath = location?.path ?? propPath;
  const matchTarget = location?.match;
  const addToChat = !matchTarget || matchTarget.sessionId === activeSessionId ? onAddToChat : undefined;
  const addToSideChat = matchTarget ? undefined : onAddToSideChat;
  const canBack = !linesProp && histIdx > 0;
  const canForward = !linesProp && histIdx >= 0 && histIdx < histList.length - 1;
  const goHistory = (delta: number) => {
    histRef.current = { ...histRef.current, idx: histRef.current.idx + delta };
    setHistTick((t) => t + 1);
  };
  const liveFile = useProjectFile(
    linesProp ? null : selectionPath ?? null, useFilesChangedRefresh(), matchTarget, workspace,
  );
  // No selection inside Tauri: honest empty state, never fixture code
  // masquerading as a live file. Fixture lines remain browser-preview only.
  const showSelectFile = !linesProp && !selectionPath && isTauriAvailable();
  const crumbs = showSelectFile ? []
    : selectionPath && liveFile.status !== 'fixture' ? selectionPath.split('/')
    : crumbsProp ?? EDITOR_CRUMBS;
  const sameTarget = liveFile.status !== 'fixture'
    && liveFile.path === selectionPath && liveFile.matchNonce === matchTarget?.nonce;
  const liveLines = liveFile.status === 'ready' && sameTarget
    ? liveFile.lines
    : undefined;
  const lines = linesProp ?? liveLines ?? (showSelectFile ? [] : EDITOR_LINES);
  const liveMismatch = selectionPath !== undefined && isTauriAvailable() && !sameTarget;
  const showLiveStatus = !linesProp && (liveMismatch
    || ((liveFile.status === 'loading' || liveFile.status === 'error')
      && liveFile.path === selectionPath));
  const liveStatusText = liveFile.status === 'error' && sameTarget
    ? liveFile.error
    : 'Loading file…';
  // Find in file over the loaded lines (local, real): counts matches,
  // steps through them and scrolls the current hit into view.
  const [findOpen, setFindOpen] = useState(false);
  const [openCrumb, setOpenCrumb] = useState<number | null>(null);
  const [treeOpen, setTreeOpen] = useState(() => {
    try { return localStorage.getItem('redchats.agent.editor-tree') !== '0'; } catch { return true; }
  });
  useEffect(() => { setOpenCrumb(null); }, [selectionPath]);
  useEffect(() => {
    try { localStorage.setItem('redchats.agent.editor-tree', treeOpen ? '1' : '0'); } catch { /* storage unavailable */ }
  }, [treeOpen]);
  const [findQuery, setFindQuery] = useState('');
  const [findIdx, setFindIdx] = useState(0);
  const needle = findQuery.trim().toLowerCase();
  const matchNos = needle
    ? lines.flatMap((l) => (l.toks.map((t) => t.text).join('').toLowerCase().includes(needle) ? [l.no] : []))
    : [];
  const currentMatch = matchNos.length > 0 ? matchNos[Math.min(findIdx, matchNos.length - 1)] : undefined;
  const stepMatch = (dir: 1 | -1) => {
    if (matchNos.length === 0) return;
    setFindIdx((i) => (((i + dir) % matchNos.length) + matchNos.length) % matchNos.length);
  };
  useEffect(() => {
    if (currentMatch === undefined) return;
    rootRef.current
      ?.querySelector(`[data-line-no="${currentMatch}"]`)
      ?.scrollIntoView({ block: 'center' });
  }, [currentMatch]);
  const targetLine = matchTarget?.line;
  useEffect(() => {
    if (!liveLines || targetLine === undefined) return;
    rootRef.current?.querySelector(`[data-line-no="${targetLine}"]`)?.scrollIntoView({ block: 'center' });
  }, [liveLines, targetLine]);
  const fileName = crumbs[crumbs.length - 1] ?? 'file';
  const { pill, clearSelection } = useSelectionPill(rootRef, (start, end) =>
    selectionRefFromLines(selectionPath ?? fileName, [start.line, end.line]));

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!(e.metaKey || e.ctrlKey) || !pill) return;
    const key = e.key.toLowerCase();
    if (key === 'l') {
      e.preventDefault();
      addToChat?.(pill.ref);
      clearSelection();
    } else if (e.shiftKey && key === 's') {
      e.preventDefault();
      addToSideChat?.(pill.ref);
      clearSelection();
    }
  };

  return (
    <div
      className="rp"
      aria-label="Editor"
      ref={rootRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onDragStart={(e) => { if (pill) setSelectionRefDrag(e, pill.ref); }}
    >
      <EditorCrumbs
        crumbs={crumbs}
        canBack={canBack}
        canForward={canForward}
        backTitle={canBack ? `Back to ${histList[histIdx - 1].path}` : 'No earlier file in this pane'}
        forwardTitle={canForward ? `Forward to ${histList[histIdx + 1].path}` : 'No later file in this pane'}
        onBack={() => goHistory(-1)}
        onForward={() => goHistory(1)}
        findOpen={findOpen}
        findDisabled={lines.length === 0}
        onToggleFind={() => setFindOpen((v) => !v)}
        treeOpen={treeOpen}
        onToggleTree={() => setTreeOpen((v) => !v)}
        openCrumb={openCrumb}
        onCrumbClick={(i) => setOpenCrumb((v) => (v === i ? null : i))}
        crumbMenu={openCrumb !== null && onOpenPath && selectionPath ? (
          <CrumbNavigator
            workspace={workspace}
            dirPath={crumbs.slice(0, openCrumb + 1).join('/')}
            currentPath={selectionPath}
            onOpenFile={(path) => { onOpenPath(path); setOpenCrumb(null); }}
            onClose={() => setOpenCrumb(null)}
          />
        ) : null}
      />

      {findOpen ? (
        <EditorFindBar
          query={findQuery}
          onQuery={(v) => { setFindQuery(v); setFindIdx(0); }}
          status={needle
            ? (matchNos.length > 0 ? `${Math.min(findIdx + 1, matchNos.length)} of ${matchNos.length}` : 'No matches')
            : ''}
          onStep={stepMatch}
          onClose={() => setFindOpen(false)}
        />
      ) : null}

      {properties && properties.length > 0 && (
        <div className="rp-props" aria-label="Properties">
          <div className="rp-props-title">Properties</div>
          {properties.map((p) => (
            <div className="rp-prop-row" key={p.name}>
              <span className="rp-prop-key">{p.name}</span>
              <span>{p.description}</span>
            </div>
          ))}
          <button type="button" className="rp-prop-add">
            <Plus aria-hidden style={{ width: 12, height: 12, verticalAlign: -2 }} /> Add property
          </button>
        </div>
      )}

      <div className="rp-body-row">
        <div className="rp-body-col">
      {showSelectFile ? (
        <div className="rp-empty">
          <FileCode2 aria-hidden />
          <span>Select a file</span>
        </div>
      ) : showLiveStatus ? (
        <div className="rp-empty">
          <FileCode2 aria-hidden />
          <span>{liveStatusText}</span>
        </div>
      ) : lines.length === 0 ? (
        <div className="rp-empty">
          <FileCode2 aria-hidden />
          <span>No file open</span>
        </div>
      ) : (
        <div className="rp-code-scroll">
          {matchTarget && liveLines ? (
            <div className="rp-source-window">
              Lines {liveLines[0]?.no}–{liveLines.at(-1)?.no}
              {liveFile.status === 'ready' && liveFile.clipped ? ' · Long lines clipped' : ''}
            </div>
          ) : null}
          <div className="rp-code" role="presentation">
            {lines.map((line, i) => (
              <div
                key={`${line.no}-${i}`}
                draggable={!!pill}
                data-line-no={line.no}
                style={line.no === currentMatch
                  ? { background: 'var(--hover, #f0f0f0)', outline: '1px solid var(--border, #e8e8e8)' }
                  : matchNos.includes(line.no) ? { background: 'var(--hover, #f0f0f0)' } : undefined}
                className={`rp-line${line.no === (targetLine ?? selectedNo) ? ' is-selected' : ''}${
                  diff && line.kind === 'add' ? ' is-add' : diff && line.kind === 'del' ? ' is-del' : ''
                }`}
              >
                <span className="rp-gutter">{line.no}</span>
                {diff && <span className="rp-sign">{line.sign || ' '}</span>}
                <span>{renderToks(line.toks)}{line.toks.length === 0 ? ' ' : null}</span>
              </div>
            ))}
          </div>
        </div>
      )}
        </div>
        {treeOpen && onOpenPath ? (
          <EditorFileTree workspace={workspace} currentPath={selectionPath ?? ''}
            onOpenFile={onOpenPath} />
        ) : null}
      </div>

      {pill && (addToChat || addToSideChat) ? (
        <SelectionPill pill={pill} onAddToChat={addToChat} onAddToSideChat={addToSideChat}
          onPick={() => clearSelection()} />
      ) : null}
    </div>
  );
}

export { MARKDOWN_PROPERTIES };
