/**
 * Local (Ollama) profile for Code mode — fresh reimplementation.
 *
 * Lists models through the bridge `localModels()` wrapper
 * (`code_local_models`). Tool-capable filtering happens below this layer:
 * the Rust `Ollama::models()` backing that command keeps only installed
 * models whose `/api/show` capabilities include `tools` (and which are not
 * remote/cloud), and the bridge `LocalModel` wire type
 * (`{ id, inputTokens }`) carries no `tools` flag to re-filter on in
 * TypeScript — so the list returned here is already tool-capable only.
 *
 * The returned `account` is the same account-shaped object
 * `useCodeAccountNext` produces, so either profile can feed
 * `useCodeSessionNext`: `account.id` → accountId, `account.models` →
 * catalog, `account.projectContext` → supportsContext (always `true` for
 * the local profile), and `account.execution` → execution.
 */
import { useEffect, useState } from 'react';
import { localModels, noExecution, readExecutionCapabilities } from '../../bridge/api';
import type { ExecutionCapabilities } from '../../bridge/types';
import type { CodingModel } from './contextBudget';
import type { CodeAccount } from './useCodeAccountNext';

/** Stable profile/scope id for the on-device local profile. */
export const LOCAL_PROFILE_ID = 'redchats:desktop-local:v1';

export function useLocalCodeProfileNext(enabled: boolean) {
  const [attempt, setAttempt] = useState(0);
  const [models, setModels] = useState<CodingModel[]>([]);
  const [execution, setExecution] = useState<ExecutionCapabilities>(noExecution);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    setLoading(true);
    setError('');
    setModels([]);
    void Promise.all([localModels(), readExecutionCapabilities()])
      .then(([available, capabilities]) => {
        if (!current) return;
        setModels(available);
        setExecution(capabilities);
        if (!available.length) {
          setError('Install a local Ollama model that supports tools, then refresh.');
        }
      })
      .catch((problem: unknown) => {
        if (current) setError(problem instanceof Error ? problem.message : String(problem));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [attempt, enabled]);

  const account: CodeAccount = {
    id: LOCAL_PROFILE_ID,
    models,
    projectContext: true,
    execution,
  };

  return {
    account,
    loading,
    error,
    refresh: () => setAttempt((value) => value + 1),
  };
}
