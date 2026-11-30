import { createContext, useContext, type ReactNode } from 'react';
import type {
  Presentation,
  WidgetState,
  PresentationState,
} from '../../../shared/lib/presentation';
import type { Source } from '../../../shared/types';
import { useInteractionState } from './useInteractionState';
const Context = createContext<{
  state: PresentationState;
  update: (id: string, state: WidgetState | ((previous: WidgetState) => WidgetState)) => void;
  sources?: Source[];
  conversationId?: string;
  readOnly: boolean;
} | null>(null);
export function InteractionProvider({
  view,
  savePath,
  readOnly = false,
  sources,
  children,
}: {
  view: Presentation;
  savePath?: string;
  readOnly?: boolean;
  sources?: Source[];
  children: ReactNode;
}) {
  const { state, update, saving, error, retry, canRetry } = useInteractionState(
    view,
    readOnly ? undefined : savePath,
  );
  const interactive = view.blocks.some((b) => b.type === 'quiz' || b.type === 'function_graph');
  return (
    <Context.Provider
      value={{
        state,
        update,
        sources,
        readOnly,
        conversationId: savePath?.match(/^\/conversations\/([^/]+)\/messages\//)?.[1],
      }}
    >
      {children}
      {interactive && (
        <div className="visual-save-status" aria-live="polite">
          {error ? (
            <>
              <span>{error}</span>
              {canRetry && (
                <button type="button" onClick={retry}>
                  Retry saving
                </button>
              )}
            </>
          ) : saving ? (
            'Saving interactions…'
          ) : !savePath || readOnly ? (
            'Changes in this preview are not saved.'
          ) : (
            'Interactions save to this conversation.'
          )}
        </div>
      )}
    </Context.Provider>
  );
}
export function useInteraction() {
  const context = useContext(Context);
  if (!context) throw new Error('Missing interaction context');
  return context;
}
