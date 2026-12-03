import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import type { CodingModel } from '../context/modelLimits';
import { noExecution, readExecutionCapabilities } from '../executionCapabilities';

const localProfile = 'redchats:desktop-local:v1';

export function useLocalCodeProfile(enabled: boolean) {
  const [attempt, setAttempt] = useState(0);
  const [models, setModels] = useState<CodingModel[]>([]);
  const [execution, setExecution] = useState(noExecution);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    setLoading(true);
    setError('');
    setModels([]);
    void Promise.all([
      invoke<CodingModel[]>('code_local_models'),
      readExecutionCapabilities(),
    ])
      .then(([models, capabilities]) => {
        if (!current) return;
        setModels(models);
        setExecution(capabilities);
        if (!models.length) setError('Install a local Ollama model that supports tools, then refresh.');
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

  return {
    account: { id: localProfile, models, projectContext: true, execution },
    loading,
    error,
    refresh: () => setAttempt((value) => value + 1),
  };
}
