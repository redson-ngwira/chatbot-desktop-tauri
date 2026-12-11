// EditorPane props (split from EditorPane.tsx).

import type { EditorLine, SelectionRef } from './paneModel.ts';
import type { SourceMatchTarget } from './projectScope.ts';

export interface EditorPaneProps {
  crumbs?: string[];
  lines?: EditorLine[];
  /**
   * Project-relative file selection (e.g. from FilesPane). Inside
   * Tauri it is read live via `code_read_file`; an explicit `lines`
   * prop always wins, and with no selection inside Tauri an honest
   * "Select a file" empty state renders. Outside Tauri (browser
   * preview) the fixture lines render unchanged.
   */
  filePath?: string;
  workspace?: string;
  sourceMatch?: SourceMatchTarget;
  activeSessionId?: string;
  /** Show +/- gutter signs (diff mode). */
  diff?: boolean;
  selectedNo?: number;
  /** Markdown front-matter style properties block (screenshot 22_55_47). */
  properties?: { name: string; description: string }[];
  /** Editor selection handed to the main chat composer (⌘L / "Add to Chat"). */
  onAddToChat?: (ref: SelectionRef) => void;
  /** Editor selection handed to a side chat ("Add to Side Chat"). */
  onAddToSideChat?: (ref: SelectionRef) => void;
  /** Open a project-relative file in this pane (breadcrumb/tree picks). */
  onOpenPath?: (path: string) => void;
}
