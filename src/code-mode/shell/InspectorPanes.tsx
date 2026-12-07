// Real inspector panes (SurfaceHost tab strip): Files → FilesPane,
// Review → ProposalReview + GitChanges + WorktreePanel +
// PullRequestPanel (stacked scroll, inside the ReviewPopout seam),
// Search → ProjectSearchPanel (hits route to the Files pane via the
// composition root's reveal state), Verification → TerminalSurface +
// BrowserPreview + TraceLedger + TransportStrip. Every component is
// consumed through its exported props with its own bridge-port
// defaults (account+root supplied where the seam requires them); no
// feature logic lives here beyond pane composition.

import { useState } from 'react';
import { SurfaceHost } from './SurfaceHost.tsx';
import { ReviewPopout } from './ReviewPopout.tsx';
import { FilesPane } from './FilesPane.tsx';
import { ProposalReview } from '../review/ProposalReview.tsx';
import { GitChanges } from '../review/GitChanges.tsx';
import { WorktreePanel } from '../review/WorktreePanel.tsx';
import { PullRequestPanel } from '../review/PullRequestPanel.tsx';
import { ProjectSearchPanel } from '../search/ProjectSearchPanel.tsx';
import { TerminalSurface } from '../verification/TerminalSurface.tsx';
import { BrowserPreview } from '../verification/BrowserPreview.tsx';
import { TraceLedger } from '../verification/TraceLedger.tsx';
import { TransportStrip } from '../verification/TransportStrip.tsx';
import type { EvidenceInput } from '../verification/EvidenceRefs.ts';
import type { PickerTrayChip } from '../verification/ElementPicker.ts';
import type { SelectionScope } from '../files/DocumentView.tsx';
import type { RevealRequest } from '../files/OpenTabs.tsx';
import type { InspectorPaneDef } from './SurfaceHost.tsx';

export interface InspectorPanesProps {
  account: string;
  root: string | null;
  reveal: RevealRequest | null;
  quickOpenOpen: boolean;
  onQuickOpenChange?(open: boolean): void;
  onOpenFolder?(): void;
  /** Route a path (+ optional line) into the Files pane. */
  onOpenFile?(path: string, line?: number | null): void;
  onSelectionToComposer?(scope: SelectionScope): void;
  /** Plain-text composer insertion (terminal selection/report). */
  onComposerInsert?(text: string): void;
  onPickAttachment?(chip: PickerTrayChip): void;
  onQueueHunkComment?(message: string): void;
  busy?: boolean;
  editorDirty?: boolean;
  evidence?: readonly EvidenceInput[];
  onSwitchedWorktree?(root: string): void;
  reviewPopOutAvailable?: boolean;
  onReviewPopOutRequest?: () => void;
  onEditorDirtyChange?(dirty: boolean): void;
  // SurfaceHost passthrough (controlled active pane etc.)
  activeId?: string | null;
  onActiveChange?(id: string): void;
  onClose?(): void;
  contextSection?: React.ReactNode;
  contextSectionPaneId?: string;
}

const STACK_STYLE: React.CSSProperties = {
  overflowY: 'auto', height: '100%', minHeight: 0,
};

export function InspectorPanes(props: InspectorPanesProps) {
  const [reviewOpen, setReviewOpen] = useState(false);
  const { account, root } = props;
  const rootOrNull = root;

  const panes: InspectorPaneDef[] = [
    {
      id: 'files',
      label: 'Files',
      content: (
        <FilesPane
          account={account}
          root={rootOrNull}
          reveal={props.reveal}
          quickOpenOpen={props.quickOpenOpen}
          {...(props.onQuickOpenChange !== undefined
            ? { onQuickOpenChange: props.onQuickOpenChange } : {})}
          {...(props.onOpenFolder !== undefined ? { onOpenFolder: props.onOpenFolder } : {})}
          {...(props.onEditorDirtyChange !== undefined
            ? { onEditorDirtyChange: props.onEditorDirtyChange } : {})}
          {...(props.onSelectionToComposer !== undefined
            ? { onSelectionToComposer: props.onSelectionToComposer } : {})}
        />
      ),
    },
    {
      id: 'review',
      label: 'Review',
      content: (
        <ReviewPopout
          available={props.reviewPopOutAvailable}
          open={reviewOpen}
          onOpenChange={setReviewOpen}
          onRequestPopOut={props.onReviewPopOutRequest}
        >
          <div style={STACK_STYLE}>
            <ProposalReview
              account={account}
              {...(rootOrNull !== null ? { root: rootOrNull } : {})}
              {...(props.onQueueHunkComment !== undefined
                ? { onQueueHunkComment: (message: string) => props.onQueueHunkComment?.(message) }
                : {})}
            />
            <GitChanges
              {...(rootOrNull !== null ? { root: rootOrNull } : {})}
              {...(props.onOpenFile !== undefined
                ? { onOpenFile: (path: string) => props.onOpenFile?.(path) } : {})}
            />
            <WorktreePanel
              {...(rootOrNull !== null ? { root: rootOrNull } : {})}
              runActive={props.busy === true}
              editorDirty={props.editorDirty === true}
              {...(props.onSwitchedWorktree !== undefined
                ? { onSwitched: (result) => props.onSwitchedWorktree?.(result.root) } : {})}
            />
            <PullRequestPanel {...(rootOrNull !== null ? { root: rootOrNull } : {})} />
          </div>
        </ReviewPopout>
      ),
    },
    {
      id: 'search',
      label: 'Search',
      content: (
        <ProjectSearchPanel
          root={rootOrNull}
          account={account}
          {...(props.onOpenFile !== undefined
            ? { onOpenResult: (match) => props.onOpenFile?.(match.path, match.line) } : {})}
          {...(props.onOpenFile !== undefined
            ? { onOpenPath: (path: string) => props.onOpenFile?.(path) } : {})}
        />
      ),
    },
    {
      id: 'verification',
      label: 'Verification',
      badge: props.busy === true ? 'running' : null,
      badgeKind: 'running',
      content: (
        <div style={STACK_STYLE}>
          {rootOrNull !== null ? (
            <>
              <TerminalSurface
                owner={account}
                project={rootOrNull}
                onSelectionToComposer={(text) => props.onComposerInsert?.(text)}
                onTerminalMention={(ctx) => props.onComposerInsert?.(
                  `@Terminal (${ctx.shellLabel ?? ctx.sessionId})`)}
              />
              <BrowserPreview
                owner={account}
                project={rootOrNull}
                {...(props.onPickAttachment !== undefined
                  ? { onPickAttachment: props.onPickAttachment } : {})}
                onSendReport={(text) => props.onComposerInsert?.(text)}
              />
            </>
          ) : (
            <p className="cm-files-note" role="status">
              Open a project folder for terminal and browser preview.
            </p>
          )}
          <TraceLedger
            evidence={props.evidence ?? []}
            {...(props.onOpenFile !== undefined
              ? { onOpenFile: (path: string) => props.onOpenFile?.(path) } : {})}
          />
          <TransportStrip />
        </div>
      ),
    },
  ];

  return (
    <SurfaceHost
      panes={panes}
      activeId={props.activeId}
      onActiveChange={props.onActiveChange}
      onClose={props.onClose}
      contextSection={props.contextSection}
      contextSectionPaneId={props.contextSectionPaneId}
    />
  );
}
