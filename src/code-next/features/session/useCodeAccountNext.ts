/**
 * Account profile for Code mode — fresh reimplementation for the rewrite.
 *
 * Transport mirrors the previous tree's account hook: `callAPI('/session')`
 * from the host runtime (`src/runtime`, reached here as `../../../runtime`
 * exactly as the previous hook pattern resolves via `src/runtime/index.ts`),
 * which issues `request('/api/session')` behind Rust — session cookies stay
 * in Rust and never reach webview JavaScript.
 *
 * The returned `account` maps directly onto `useCodeSessionNext`'s
 * positional parameters: `account.id` → accountId, `account.models` →
 * catalog, `account.projectContext` → supportsContext, and
 * `account.execution` → execution.
 */
import { useEffect, useState } from 'react';
import { callAPI } from '../../../runtime';
import { noExecution, readExecutionCapabilities } from '../../bridge/api';
import type { ExecutionCapabilities } from '../../bridge/types';
import type { CodingModel } from './contextBudget';

/** Account-shaped profile consumed by the session hook / workspace shell. */
export interface CodeAccount {
  id: string;
  models: CodingModel[];
  projectContext: boolean;
  execution: ExecutionCapabilities;
}

/** Alias under the previous tree's internal name for the same shape. */
export type Account = CodeAccount;

/** Shape of the JSON `/api/session` payload this hook reads. */
interface SessionPayload {
  user?: { id: string } | null;
  models?: string[];
  desktopProjectContext?: boolean;
  desktopProjectChecks?: boolean;
  desktopProjectCommands?: boolean;
  desktopWorkspaceCommands?: boolean;
  desktopDirectoryCreation?: boolean;
  modelCatalog?: {
    id: string;
    label?: string;
    tools?: boolean;
    configured?: boolean;
    codingInputTokens?: number;
  }[];
}

export function useCodeAccountNext(enabled: boolean) {
  const [account, setAccount] = useState<CodeAccount>();
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const accountChanged = () => {
      setAccount(undefined);
      setChecking(true);
      setAttempt((value) => value + 1);
    };
    window.addEventListener('redchats:account-changed', accountChanged);
    return () => window.removeEventListener('redchats:account-changed', accountChanged);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (!navigator.onLine) {
      setChecking(false);
      setError('Reconnect to use your account models.');
      const reconnect = () => setAttempt((value) => value + 1);
      window.addEventListener('online', reconnect, { once: true });
      return () => window.removeEventListener('online', reconnect);
    }
    const controller = new AbortController();
    setChecking(true);
    setError('');
    void (async () => {
      const session = await callAPI<SessionPayload>('/session', { signal: controller.signal });
      if (controller.signal.aborted) return;
      const metadata = new Map(session.modelCatalog?.map((entry) => [entry.id, entry]));
      const models: CodingModel[] = (session.models ?? []).flatMap((id) => {
        const item = metadata.get(id);
        return item?.tools === false || item?.configured === false
          ? []
          : [{ id, label: item?.label, inputTokens: item?.codingInputTokens }];
      });
      const execution = session.user && (session.desktopProjectChecks || session.desktopProjectCommands)
        ? await readExecutionCapabilities()
        : noExecution;
      if (controller.signal.aborted) return;
      setAccount(
        session.user
          ? {
              id: session.user.id,
              models,
              projectContext: session.desktopProjectContext === true,
              execution: {
                checks: session.desktopProjectChecks ? execution.checks : [],
                commands: session.desktopProjectCommands ? execution.commands : [],
                directoryCreation: session.desktopDirectoryCreation === true,
                workspaceCommands: session.desktopWorkspaceCommands === true && execution.workspaceCommands,
              },
            }
          : undefined,
      );
    })()
      .catch(() => {
        if (!controller.signal.aborted) {
          setError('Could not confirm your account.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    const reconnect = () => setAttempt((value) => value + 1);
    window.addEventListener('online', reconnect);
    return () => {
      controller.abort();
      window.removeEventListener('online', reconnect);
    };
  }, [attempt, enabled]);

  return { account, checking, error, retry: () => setAttempt((value) => value + 1) };
}
