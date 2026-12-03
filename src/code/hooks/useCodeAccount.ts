import { useEffect, useState } from 'react';
import { callAPI } from '../../runtime';
import type { CodingModel } from '../context/modelLimits';
import { noExecution, readExecutionCapabilities } from '../executionCapabilities';
import type { ExecutionCapabilities } from '../executionCapabilities';

interface Account {
  id: string;
  models: CodingModel[];
  projectContext: boolean;
  execution: ExecutionCapabilities;
}

export function useCodeAccount(visible: boolean) {
  const [account, setAccount] = useState<Account>();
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
    if (!visible) return;
    const controller = new AbortController();
    setChecking(true);
    setError('');
    void callAPI<{
      user?: { id: string } | null;
      models?: string[];
      desktopProjectContext?: boolean;
      desktopProjectChecks?: boolean;
      desktopProjectCommands?: boolean;
      desktopWorkspaceCommands?: boolean;
      modelCatalog?: {
        id: string;
        tools?: boolean;
        configured?: boolean;
        codingInputTokens?: number;
      }[];
    }>('/session', { signal: controller.signal })
      .then(async (session) => {
        if (controller.signal.aborted) return;
        const metadata = new Map(session.modelCatalog?.map((entry) => [entry.id, entry]));
        const models = (session.models ?? []).flatMap((id) => {
          const item = metadata.get(id);
          return item?.tools === false || item?.configured === false
            ? [] : [{ id, inputTokens: item?.codingInputTokens }];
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
                  workspaceCommands: session.desktopWorkspaceCommands === true && execution.workspaceCommands,
                },
              }
            : undefined,
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setAccount(undefined);
          setError('Could not confirm your account.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [attempt, visible]);

  return { account, checking, error, retry: () => setAttempt((value) => value + 1) };
}
