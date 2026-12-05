/**
 * Code-next client state store: one React context + `useReducer`, no deps.
 *
 * Shape (per `docs/code-agent-redesign.md` §5 "state/"):
 * - `useReducer` owns the task/project collections and the shell view.
 * - `useState` pieces in the provider own `activeTaskId`,
 *   `activeProjectId` and `panel` (ephemeral selection).
 * - A second `useReducer` (profile-tagged) owns the persisted layout so a
 *   profile switch can never write one profile's layout into another's key.
 * - Selector hooks (`useLayoutState`, `useShellView`, `usePanel`, ...)
 *   read from the context; they must be called under `<CodeStoreProvider>`.
 *
 * Layout persistence keeps the frozen key
 * `redchats:code-layout:v1:<profile>` and reads the same
 * `{ width, inspector, tasks }` JSON the old workspace layout used, so
 * saved preferences survive the rewrite with no migration.
 */
import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useState,
  type ReactNode,
} from 'react';
import type {
  CodeStoreAction,
  CodeStoreContextValue,
  CodeStoreState,
  InspectorPanel,
  LayoutState,
  LayoutStateControls,
  ProjectSummary,
  ShellView,
  TaskSummary,
} from './types';

export const LAYOUT_MIN_WIDTH = 320;
export const LAYOUT_MAX_WIDTH = 760;
export const LAYOUT_DEFAULT_WIDTH = 460;

/** Aliases matching the old inspector-width naming, for shell code. */
export const MIN_LAYOUT_WIDTH = LAYOUT_MIN_WIDTH;
export const MAX_LAYOUT_WIDTH = LAYOUT_MAX_WIDTH;
export const DEFAULT_LAYOUT_WIDTH = LAYOUT_DEFAULT_WIDTH;

const DEFAULT_LAYOUT: LayoutState = {
  width: LAYOUT_DEFAULT_WIDTH,
  inspector: true,
  tasks: true,
};

export function layoutStorageKey(profile: string): string {
  return `redchats:code-layout:v1:${profile}`;
}

/** Round and clamp a width into the supported inspector range. */
export function boundLayoutWidth(width: number): number {
  if (!Number.isFinite(width)) return LAYOUT_DEFAULT_WIDTH;
  return Math.max(
    LAYOUT_MIN_WIDTH,
    Math.min(LAYOUT_MAX_WIDTH, Math.round(width)),
  );
}

/**
 * Read one profile's persisted layout. Tolerant by design: any missing
 * or malformed field falls back to the default (visible panes, 460px),
 * matching the previous layout reader. Never throws.
 */
export function readLayoutState(profile: string): LayoutState {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(layoutStorageKey(profile)) ?? 'null',
    );
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_LAYOUT };
    const value = parsed as Partial<LayoutState>;
    return {
      width:
        typeof value.width === 'number'
          ? boundLayoutWidth(value.width)
          : LAYOUT_DEFAULT_WIDTH,
      inspector: value.inspector !== false,
      tasks: value.tasks !== false,
    };
  } catch {
    return { ...DEFAULT_LAYOUT };
  }
}

// ---------------------------------------------------------------------------
// Collections reducer (tasks / projects / shell view)
// ---------------------------------------------------------------------------

function codeStoreReducer(
  state: CodeStoreState,
  action: CodeStoreAction,
): CodeStoreState {
  switch (action.type) {
    case 'tasks/set':
      return { ...state, tasks: [...action.tasks] };
    case 'tasks/upsert': {
      if (!action.task?.id) return state;
      const index = state.tasks.findIndex((task) => task.id === action.task.id);
      if (index === -1) return { ...state, tasks: [action.task, ...state.tasks] };
      const tasks = [...state.tasks];
      tasks[index] = action.task;
      return { ...state, tasks };
    }
    case 'tasks/remove':
      return { ...state, tasks: state.tasks.filter((task) => task.id !== action.id) };
    case 'projects/set':
      return { ...state, projects: [...action.projects] };
    case 'projects/upsert': {
      if (!action.project?.id) return state;
      const index = state.projects.findIndex(
        (project) => project.id === action.project.id,
      );
      if (index === -1) {
        return { ...state, projects: [action.project, ...state.projects] };
      }
      const projects = [...state.projects];
      projects[index] = action.project;
      return { ...state, projects };
    }
    case 'projects/remove':
      return {
        ...state,
        projects: state.projects.filter((project) => project.id !== action.id),
      };
    case 'view/set':
      return { ...state, view: action.view };
  }
}

// ---------------------------------------------------------------------------
// Layout reducer (profile-tagged so profile switches stay isolated)
// ---------------------------------------------------------------------------

interface LayoutRecord {
  profile: string;
  layout: LayoutState;
}

type LayoutAction =
  | { type: 'set'; profile: string; layout: LayoutState }
  | { type: 'patch'; profile: string; patch: Partial<LayoutState> };

function layoutReducer(state: LayoutRecord, action: LayoutAction): LayoutRecord {
  // If the record belongs to another profile, base the next value on that
  // profile's freshly-read layout instead of the previous profile's.
  const base =
    state.profile === action.profile
      ? state.layout
      : readLayoutState(action.profile);
  const next: LayoutState =
    action.type === 'set'
      ? {
          width: boundLayoutWidth(action.layout.width),
          inspector: action.layout.inspector !== false,
          tasks: action.layout.tasks !== false,
        }
      : {
          width:
            action.patch.width === undefined
              ? base.width
              : boundLayoutWidth(action.patch.width),
          inspector: action.patch.inspector ?? base.inspector,
          tasks: action.patch.tasks ?? base.tasks,
        };
  return { profile: action.profile, layout: next };
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export interface CodeStoreProviderProps {
  /**
   * Profile scoping the persisted layout key. Empty/omitted falls back
   * to `'default'` (key `redchats:code-layout:v1:default`).
   */
  profile?: string;
  children: ReactNode;
  initialTasks?: TaskSummary[];
  initialProjects?: ProjectSummary[];
  initialActiveTaskId?: string | null;
  initialActiveProjectId?: string | null;
  initialPanel?: InspectorPanel;
  initialView?: ShellView;
}

export const CodeStoreContext =
  createContext<CodeStoreContextValue | null>(null);

export function CodeStoreProvider({
  profile,
  children,
  initialTasks,
  initialProjects,
  initialActiveTaskId = null,
  initialActiveProjectId = null,
  initialPanel = 'files',
  initialView = 'conversation',
}: CodeStoreProviderProps) {
  const effectiveProfile = profile && profile.trim() ? profile : 'default';

  const [state, dispatch] = useReducer(codeStoreReducer, {
    tasks: initialTasks ? [...initialTasks] : [],
    projects: initialProjects ? [...initialProjects] : [],
    view: initialView,
  });

  const [layoutRecord, dispatchLayout] = useReducer(layoutReducer, {
    profile: effectiveProfile,
    layout: readLayoutState(effectiveProfile),
  });

  const [activeTaskId, setActiveTaskId] = useState<string | null>(
    initialActiveTaskId,
  );
  const [activeProjectId, setActiveProjectId] = useState<string | null>(
    initialActiveProjectId,
  );
  const [panel, setPanel] = useState<InspectorPanel>(initialPanel);

  // Derived synchronously so a profile prop change reads the new
  // profile's layout on the first render under that profile.
  const layout =
    layoutRecord.profile === effectiveProfile
      ? layoutRecord.layout
      : readLayoutState(effectiveProfile);

  // Persist only records owned by the current profile. After a profile
  // switch the stale record is left alone until the user actually
  // changes a pane, so reading never rewrites the other profile's key.
  useEffect(() => {
    if (layoutRecord.profile !== effectiveProfile) return;
    try {
      localStorage.setItem(
        layoutStorageKey(effectiveProfile),
        JSON.stringify(layoutRecord.layout),
      );
    } catch {
      // Pane controls still work when the webview cannot save preferences.
    }
  }, [effectiveProfile, layoutRecord]);

  const patchLayout = (patch: Partial<LayoutState>) =>
    dispatchLayout({ type: 'patch', profile: effectiveProfile, patch });

  const setLayout = (next: LayoutState) =>
    dispatchLayout({ type: 'set', profile: effectiveProfile, layout: next });

  const resize = (width: number) => patchLayout({ width: boundLayoutWidth(width) });
  const setInspectorVisible = (visible: boolean) => patchLayout({ inspector: visible });
  const toggleInspector = () => patchLayout({ inspector: !layout.inspector });
  const setTasksVisible = (visible: boolean) => patchLayout({ tasks: visible });
  const toggleTasks = () => patchLayout({ tasks: !layout.tasks });

  const setView = (view: ShellView) => dispatch({ type: 'view/set', view });
  const showView = (view: ShellView) => {
    dispatch({ type: 'view/set', view });
    if (view === 'inspector') patchLayout({ inspector: true });
    if (view === 'tasks') patchLayout({ tasks: true });
  };

  const setTasks = (tasks: TaskSummary[]) => dispatch({ type: 'tasks/set', tasks });
  const upsertTask = (task: TaskSummary) => dispatch({ type: 'tasks/upsert', task });
  const removeTask = (id: string) => {
    dispatch({ type: 'tasks/remove', id });
    setActiveTaskId((current) => (current === id ? null : current));
  };

  const setProjects = (projects: ProjectSummary[]) =>
    dispatch({ type: 'projects/set', projects });
  const upsertProject = (project: ProjectSummary) =>
    dispatch({ type: 'projects/upsert', project });
  const removeProject = (id: string) => {
    dispatch({ type: 'projects/remove', id });
    setActiveProjectId((current) => (current === id ? null : current));
  };

  const value: CodeStoreContextValue = {
    state,
    dispatch,
    activeTaskId,
    setActiveTaskId,
    activeProjectId,
    setActiveProjectId,
    panel,
    setPanel,
    layout,
    showView,
    setView,
    setTasks,
    upsertTask,
    removeTask,
    setProjects,
    upsertProject,
    removeProject,
    setLayout,
    resize,
    setInspectorVisible,
    toggleInspector,
    setTasksVisible,
    toggleTasks,
  };

  return (
    <CodeStoreContext.Provider value={value}>{children}</CodeStoreContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Selector hooks (all must be used under <CodeStoreProvider>)
// ---------------------------------------------------------------------------

export function useCodeStore(): CodeStoreContextValue {
  const store = useContext(CodeStoreContext);
  if (!store) {
    throw new Error('useCodeStore must be used within <CodeStoreProvider>.');
  }
  return store;
}

/** Persisted pane layout for the provider's profile, plus its setters. */
export function useLayoutState(): LayoutStateControls {
  const store = useCodeStore();
  return {
    width: store.layout.width,
    inspector: store.layout.inspector,
    tasks: store.layout.tasks,
    layout: store.layout,
    setLayout: store.setLayout,
    resize: store.resize,
    setWidth: store.resize,
    setInspectorVisible: store.setInspectorVisible,
    setInspector: store.setInspectorVisible,
    toggleInspector: store.toggleInspector,
    setTasksVisible: store.setTasksVisible,
    toggleTasks: store.toggleTasks,
  };
}

/** Current shell view; `show` also un-hides the requested pane. */
export function useShellView(): {
  view: ShellView;
  show: (view: ShellView) => void;
  setView: (view: ShellView) => void;
} {
  const store = useCodeStore();
  return { view: store.state.view, show: store.showView, setView: store.setView };
}

export function useActiveTaskId(): {
  activeTaskId: string | null;
  setActiveTaskId: (id: string | null) => void;
} {
  const store = useCodeStore();
  return { activeTaskId: store.activeTaskId, setActiveTaskId: store.setActiveTaskId };
}

export function useActiveProjectId(): {
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
} {
  const store = useCodeStore();
  return {
    activeProjectId: store.activeProjectId,
    setActiveProjectId: store.setActiveProjectId,
  };
}

export function usePanel(): {
  panel: InspectorPanel;
  setPanel: (panel: InspectorPanel) => void;
} {
  const store = useCodeStore();
  return { panel: store.panel, setPanel: store.setPanel };
}

export function useTasks(): {
  tasks: TaskSummary[];
  setTasks: (tasks: TaskSummary[]) => void;
  upsertTask: (task: TaskSummary) => void;
  removeTask: (id: string) => void;
} {
  const store = useCodeStore();
  return {
    tasks: store.state.tasks,
    setTasks: store.setTasks,
    upsertTask: store.upsertTask,
    removeTask: store.removeTask,
  };
}

export function useProjects(): {
  projects: ProjectSummary[];
  setProjects: (projects: ProjectSummary[]) => void;
  upsertProject: (project: ProjectSummary) => void;
  removeProject: (id: string) => void;
} {
  const store = useCodeStore();
  return {
    projects: store.state.projects,
    setProjects: store.setProjects,
    upsertProject: store.upsertProject,
    removeProject: store.removeProject,
  };
}

/** Derived selector: the selected task summary, if any. */
export function useActiveTask(): TaskSummary | undefined {
  const store = useCodeStore();
  return store.state.tasks.find((task) => task.id === store.activeTaskId);
}

/** Derived selector: the selected project summary, if any. */
export function useActiveProject(): ProjectSummary | undefined {
  const store = useCodeStore();
  return store.state.projects.find(
    (project) => project.id === store.activeProjectId,
  );
}
