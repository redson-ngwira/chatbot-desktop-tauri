import { useEffect, useState } from 'react';
import { callAPI } from '../../runtime';
import { noExecution, readExecutionCapabilities } from '../executionCapabilities';
import type { ExecutionCapabilities } from '../executionCapabilities';

interface Account {
  id: string;
  models: string[];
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
      modelCatalog?: { id: string; tools?: boolean; configured?: boolean }[];
    }>('/session', { signal: controller.signal })
      .then(async (session) => {
        if (controller.signal.aborted) return;
        const models = (session.models ?? []).filter((id) => {
          const item = session.modelCatalog?.find((entry) => entry.id === id);
          return item?.tools !== false && item?.configured !== false;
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
