export { PaneTabs } from './PaneTabs.tsx';
export type { PaneTabsProps } from './PaneTabs.tsx';
export { EditorPane } from './EditorPane.tsx';
export type { EditorPaneProps } from './EditorPane.tsx';
export { DiffReviewPane } from './DiffReviewPane.tsx';
export type { DiffReviewPaneProps } from './DiffReviewPane.tsx';
export { TerminalPane } from './TerminalPane.tsx';
export type { TerminalPaneProps } from './TerminalPane.tsx';
export { BrowserPane } from './BrowserPane.tsx';
export type { BrowserPaneProps } from './BrowserPane.tsx';
export { PlanDocPane } from './PlanDocPane.tsx';
export type { PlanDocPaneProps } from './PlanDocPane.tsx';
export { SideChatPane } from './SideChatPane.tsx';
export type { SideChatPaneProps } from './SideChatPane.tsx';
export { FilesPane } from './FilesPane.tsx';
export type { FilesPaneProps } from './FilesPane.tsx';
export { CanvasPane } from './CanvasPane.tsx';
export { PullRequestsPane } from './PullRequestsPane.tsx';
export { useFilesChangedRefresh } from './useFilesChangedRefresh.ts';
export {
  highlightByPath, highlightEditorLines, highlightHunkLines, highlightLine,
  highlightLines, highlightSource, languageFromPath, listHighlightLanguages,
  resolveLanguage, tokClassName, MAX_HIGHLIGHT_CHARS,
} from './codeHighlight.ts';
export type { CodeToken, CodeTokenClass, HunkLineLike } from './codeHighlight.ts';
export { SelectionPill, useSelectionPill } from './selectionPill.tsx';
export type { SelectionPillProps, SelectionPillState } from './selectionPill.tsx';
