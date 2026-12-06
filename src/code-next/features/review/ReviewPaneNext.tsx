import { RefreshCw } from 'lucide-react';
import ProposedChangesNext from './ProposedChangesNext';
import GitChangesNext from './GitChangesNext';
import type {
  ChangeView,
  GitAction,
  GitSummary,
} from '../../bridge/types';

/**
 * Review pane: proposed file edits awaiting a decision, plus the working
 * tree and the Git index (staged files) with stage/unstage and commit.
 *
 * Fully props-driven — no fetching and no Tauri calls here. The integrator
 * owns data and commands (bridge `reviewChange` / `undoChange` /
 * `forgetEdit` / `gitAction` / `gitStatus`):
 * - `workingTree` is the `gitStatus(false)` summary and `staged` the
 *   `gitStatus(true)` summary. Both are required (nullable) because the
 *   old one-view-at-a-time hook cannot populate both lists: fetch both.
 *   `null` means "not loaded yet" and renders a reading state.
 * - `busy` = a mutation is in flight: it disables every mutating control
 *   (Apply/Discard/Undo/Forget/Stage/Unstage/Commit) and Refresh, but
 *   leaves read-only navigation (open file, expanders, filter) usable.
 * - `disabled` = the pane is inert (e.g. no project scope): it disables
 *   mutating controls *and* navigation.
 *
 * Proposed-change states mirror the old `Changes.tsx`:
 * - pending (`!applied && !conflict`): Apply (`onReview(id, revision, true)`)
 *   and Discard (`onReview(id, revision, false)`).
 * - applied and/or conflict: Undo (applied only) and Forget, behind an
 *   inline confirm. Conflicts additionally show the "no longer matches
 *   either saved version" notice and get no Apply/Discard. A pending
 *   `created` file's Open button is hidden (it does not exist on disk
 *   yet); it appears once applied or conflicted. An applied-and-conflicted
 *   record is listed only under conflicts (the old pane listed it twice).
 *
 * Git file rows mirror the old `DiffFile.tsx`: expandable verbatim patch,
 * Stage/Unstage button, and no Open button for deleted files (patch
 * contains `+++ /dev/null`). The commit block mirrors the old
 * `GitCommit.tsx`, including the hidden-staged-files and
 * missing-snapshot notices; the message is cleared only when
 * `onGitAction` resolves to something other than `false`.
 *
 * Class names (`cn-review__*`) are styling hooks for the shell slice;
 * this file ships no CSS.
 */

export interface ReviewNotice {
  error?: string;
  status?: string;
}

export interface ReviewPaneNextProps {
  /** All staged-for-review edits (pending, applied and conflicted). */
  changes: ChangeView[];
  /** `gitStatus(false)` summary, or `null` while loading. */
  workingTree: GitSummary | null;
  /** `gitStatus(true)` summary, or `null` while loading. */
  staged: GitSummary | null;
  /** Git load failure, shown once above both git lists. */
  gitError?: string | null;
  /** Post-action feedback from the git hook (commit created, failures). */
  notice?: ReviewNotice | null;
  onReview: (id: string, revision: number, approve: boolean) => void;
  onUndo: (id: string) => void;
  onForget: (id: string) => void;
  onOpenFile: (path: string) => void;
  onGitAction: (action: GitAction) => Promise<boolean> | boolean;
  onRefresh: () => void;
  /** A mutation is in flight — disables mutating controls only. */
  busy?: boolean;
  /** The pane is inert — disables mutating controls and navigation. */
  disabled?: boolean;
}

export default function ReviewPaneNext({
  changes,
  workingTree,
  staged,
  gitError,
  notice,
  onReview,
  onUndo,
  onForget,
  onOpenFile,
  onGitAction,
  onRefresh,
  busy = false,
  disabled = false,
}: ReviewPaneNextProps) {
  const mutatingDisabled = busy || disabled;
  const navDisabled = disabled;

  return (
    <section className="cn-review" aria-label="Review">
      <header className="cn-review__head">
        <strong>Review</strong>
        <button
          type="button"
          className="cn-review__icon-button"
          onClick={onRefresh}
          disabled={mutatingDisabled}
          aria-label="Refresh review"
        >
          <RefreshCw size={16} aria-hidden />
        </button>
      </header>

      <ProposedChangesNext
        changes={changes}
        mutatingDisabled={mutatingDisabled}
        navDisabled={navDisabled}
        onReview={onReview}
        onUndo={onUndo}
        onForget={onForget}
        onOpenFile={onOpenFile}
      />
      <GitChangesNext
        workingTree={workingTree}
        staged={staged}
        gitError={gitError}
        notice={notice}
        mutatingDisabled={mutatingDisabled}
        navDisabled={navDisabled}
        onOpenFile={onOpenFile}
        onGitAction={onGitAction}
      />
    </section>
  );
}
