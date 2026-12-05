/**
 * New local types for the code-next client state store.
 *
 * These are intentionally defined fresh in this tree (no imports from the
 * old code tree) so the rewrite slice can evolve behind the bridge
 * boundary without being coupled to the old hook graph.
 */
import type { Dispatch, SetStateAction } from 'react';

/** One row in the task list. `pending` marks work awaiting a decision. */
export interface TaskSummary {
  id: string;
  title: string;
  updatedAt: number;
  pending?: boolean;
}

/** One remembered project / folder in the workspace switcher. */
export interface ProjectSummary {
  id: string;
  name: string;
  root: string;
}

/**
 * Persisted pane layout (see the frozen contract in
 * `docs/code-rewrite-p0.md`): one inspector width plus visibility flags
 * for the inspector and tasks panes.
 */
export interface LayoutState {
  width: number;
  inspector: boolean;
  tasks: boolean;
}

/** Which of the three shell regions is in front on a narrow layout. */
export type ShellView = 'tasks' | 'conversation' | 'inspector';

/** Inspector tabs in the right-hand pane. */
export type InspectorPanel =
  | 'files'
  | 'search'
  | 'review'
  | 'checks'
  | 'terminal'
  | 'browser';

/** Short alias for {@link InspectorPanel}. */
export type Panel = InspectorPanel;

/**
 * Reducer-owned portion of the store. Selection pieces
 * (`activeTaskId` / `activeProjectId` / `panel`) and the persisted
 * `layout` are kept as separate `useState`/`useReducer` pieces inside
 * the provider and combined into {@link CodeStoreContextValue}.
 */
export interface CodeStoreState {
  tasks: TaskSummary[];
  projects: ProjectSummary[];
  view: ShellView;
}

export type CodeStoreAction =
  | { type: 'tasks/set'; tasks: TaskSummary[] }
  | { type: 'tasks/upsert'; task: TaskSummary }
  | { type: 'tasks/remove'; id: string }
  | { type: 'projects/set'; projects: ProjectSummary[] }
  | { type: 'projects/upsert'; project: ProjectSummary }
  | { type: 'projects/remove'; id: string }
  | { type: 'view/set'; view: ShellView };

/** Everything `useCodeStore()` (and the per-pane selector hooks) expose. */
export interface CodeStoreContextValue {
  /** Reducer state: task/project lists and the current shell view. */
  state: CodeStoreState;
  dispatch: Dispatch<CodeStoreAction>;

  /** Currently selected task (`useState` piece in the provider). */
  activeTaskId: string | null;
  setActiveTaskId: Dispatch<SetStateAction<string | null>>;

  /** Currently selected project (`useState` piece in the provider). */
  activeProjectId: string | null;
  setActiveProjectId: Dispatch<SetStateAction<string | null>>;

  /** Active inspector tab (`useState` piece in the provider). */
  panel: InspectorPanel;
  setPanel: Dispatch<SetStateAction<InspectorPanel>>;

  /** Persisted layout for the provider's current profile. */
  layout: LayoutState;

  /** Set the shell view, un-hiding the tasks/inspector pane when asked. */
  showView: (view: ShellView) => void;
  /** Set the shell view without touching pane visibility. */
  setView: (view: ShellView) => void;

  setTasks: (tasks: TaskSummary[]) => void;
  upsertTask: (task: TaskSummary) => void;
  /** Prefer over raw `tasks/remove` dispatch: also clears the selection. */
  removeTask: (id: string) => void;

  setProjects: (projects: ProjectSummary[]) => void;
  upsertProject: (project: ProjectSummary) => void;
  /** Prefer over raw `projects/remove` dispatch: also clears the selection. */
  removeProject: (id: string) => void;

  setLayout: (layout: LayoutState) => void;
  resize: (width: number) => void;
  setInspectorVisible: (visible: boolean) => void;
  toggleInspector: () => void;
  setTasksVisible: (visible: boolean) => void;
  toggleTasks: () => void;
}

/**
 * Return shape of the `useLayoutState()` selector hook: the layout
 * fields spread flat (mirroring {@link LayoutState}) plus its setters.
 */
export interface LayoutStateControls extends LayoutState {
  layout: LayoutState;
  setLayout: (layout: LayoutState) => void;
  /** Bounded to 320..760, rounded; see `boundLayoutWidth` in store.tsx. */
  resize: (width: number) => void;
  setWidth: (width: number) => void;
  setInspectorVisible: (visible: boolean) => void;
  /** Alias of `setInspectorVisible`. */
  setInspector: (visible: boolean) => void;
  toggleInspector: () => void;
  setTasksVisible: (visible: boolean) => void;
  toggleTasks: () => void;
}
