// Files inspector pane composition (real F8/F11-files surfaces):
// ProjectTree (lazy bridge listing) over OpenTabs (preview/dirty
// tab model, every open document mounted-but-hidden) rendering
// DocumentView by default with a per-tab DocumentEditor switch, plus
// the QuickOpen dialog owned here (open state arrives from the
// composition root's quick-open action consumer). Document text
// loads via the bridge `code_read_document` port — the same default
// the viewer components are specified against; staging goes through
// DocumentEditor's default `code_stage_document` seam.

import { useEffect, useRef, useState } from 'react';
import { codeReadDocument } from '../bridge/ports/projects.ts';
import type { DocumentContent } from '../bridge/shapes/project.ts';
import { ProjectTree } from '../files/ProjectTree.tsx';
import { OpenTabs, type RevealRequest, type TabRenderHelpers } from '../files/OpenTabs.tsx';
import { DocumentView, type SelectionScope } from '../files/DocumentView.tsx';
import { DocumentEditor } from '../files/DocumentEditor.tsx';
import { QuickOpen } from '../files/QuickOpen.tsx';
import type { OpenTab } from '../files/openTabsModel.ts';
import {
  EMPTY_REVEAL_STATE, revealForPath, type RevealState,
} from './compositionModel.ts';

export interface FilesPaneProps {
  account?: string;
  root: string | null;
  /** External open/reveal (search hits, timeline paths, trace rows). */
  reveal: RevealRequest | null;
  quickOpenOpen: boolean;
  onQuickOpenChange?(open: boolean): void;
  onOpenFolder?(): void;
  /** Any open editor tab dirty (worktree-switch guard input). */
  onEditorDirtyChange?(dirty: boolean): void;
  onSelectionToComposer?(scope: SelectionScope): void;
}

function DocumentLoader(props: {
  path: string;
  root: string | null;
  account?: string;
  goToLine?: number | null;
  helpers: TabRenderHelpers;
  onSelectionToComposer?(scope: SelectionScope): void;
}) {
  const { path, root } = props;
  const [document, setDocument] = useState<DocumentContent | null>(null);
  const [loading, setLoading] = useState(root !== null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setEditing(false);
    if (root === null) { setDocument(null); setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void codeReadDocument({ root, path })
      .then((doc) => { if (!cancelled) setDocument(doc); })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error && cause.message !== ''
            ? cause.message : 'Could not load this document.');
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [root, path]);

  const editable = document !== null && document.text !== null &&
    !document.binary && !document.oversized && !document.missing;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: '1 1 auto' }}>
      <div className="cm-files-toolbar">
        <span className="cm-files-seg" role="group" aria-label="Document mode">
          <button type="button" className={`cm-files-btn${!editing ? ' cm-files-btn--active' : ''}`}
            aria-pressed={!editing} onClick={() => setEditing(false)}>View</button>
          <button type="button" className={`cm-files-btn${editing ? ' cm-files-btn--active' : ''}`}
            aria-pressed={editing} disabled={!editable}
            title={editable ? 'Edit (Stage is the only write)' : 'No editable text is loaded for this file'}
            onClick={() => setEditing(true)}>Edit</button>
        </span>
      </div>
      {editing && editable ? (
        <DocumentEditor
          path={path}
          text={document.text as string}
          {...(props.account !== undefined ? { account: props.account } : {})}
          {...(root !== null ? { root } : {})}
          goToLine={props.goToLine ?? null}
          onDirtyChange={(p, dirty) => props.helpers.setDirty(p, dirty)}
          {...(props.onSelectionToComposer !== undefined
            ? { onSelectionToComposer: props.onSelectionToComposer } : {})}
        />
      ) : (
        <DocumentView
          path={path}
          document={document}
          loading={loading}
          error={error}
          goToLine={props.goToLine ?? null}
          {...(props.onSelectionToComposer !== undefined
            ? { onAskAboutSelection: props.onSelectionToComposer } : {})}
        />
      )}
    </div>
  );
}

export function FilesPane(props: FilesPaneProps) {
  const [localReveal, setLocalReveal] = useState<RevealState>(EMPTY_REVEAL_STATE);
  const lastParentNonce = useRef<number | null>(null);

  useEffect(() => {
    const incoming = props.reveal;
    if (incoming !== null && incoming.nonce !== lastParentNonce.current) {
      lastParentNonce.current = incoming.nonce;
      setLocalReveal((prev) => ({
        nonce: Math.max(prev.nonce, incoming.nonce) + 1,
        reveal: incoming,
      }));
    }
  }, [props.reveal]);

  const openPath = (path: string, opts: { line?: number | null; preview?: boolean } = {}): void => {
    setLocalReveal((prev) => revealForPath(prev, path, opts));
  };

  const reveal = localReveal.reveal;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {props.root !== null ? (
        <div style={{
          height: '38%', minHeight: 110, overflow: 'hidden', display: 'flex',
          flexDirection: 'column', borderBottom: '1px solid var(--cm-border, #d7dbe0)',
        }}>
          <ProjectTree
            root={props.root}
            selectedPath={reveal?.path ?? null}
            reveal={reveal !== null ? { path: reveal.path, nonce: reveal.nonce } : null}
            onOpenPath={(path, opts) => openPath(path, { preview: opts.preview })}
            {...(props.onOpenFolder !== undefined ? { onOpenFolder: props.onOpenFolder } : {})}
          />
        </div>
      ) : null}
      <div style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <OpenTabs
          reveal={reveal}
          hasRoot={props.root !== null}
          {...(props.onOpenFolder !== undefined ? { onOpenFolder: props.onOpenFolder } : {})}
          onQuickOpen={() => props.onQuickOpenChange?.(true)}
          onTabsChange={(state) => {
            props.onEditorDirtyChange?.(state.tabs.some((t) => t.dirty));
          }}
          renderDocument={(tab: OpenTab, helpers: TabRenderHelpers) => (
            <DocumentLoader
              path={tab.path}
              root={props.root}
              {...(props.account !== undefined ? { account: props.account } : {})}
              goToLine={reveal !== null && reveal.path === tab.path ? (reveal.line ?? null) : null}
              helpers={helpers}
              {...(props.onSelectionToComposer !== undefined
                ? { onSelectionToComposer: props.onSelectionToComposer } : {})}
            />
          )}
        />
      </div>
      <QuickOpen
        open={props.quickOpenOpen}
        root={props.root}
        onClose={() => props.onQuickOpenChange?.(false)}
        onOpenPath={(path) => {
          openPath(path, { preview: true });
          props.onQuickOpenChange?.(false);
        }}
      />
    </div>
  );
}
