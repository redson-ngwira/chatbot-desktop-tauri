import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { isTauriEnvironment } from '../../../app/tauriEnv.ts';
import { GroupCard, SettingRow, SettingText } from '../controls.tsx';

interface ManagedWorktree {
  id: string;
  repository: string;
  checkout: string;
  applied: boolean;
}

export default function SourceControlSection() {
  const [worktrees, setWorktrees] = useState<ManagedWorktree[]>();
  const [error, setError] = useState<string>();
  const desktop = isTauriEnvironment();
  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void invoke<ManagedWorktree[]>('code_managed_worktrees').then(
      (result) => { if (active) setWorktrees(result); },
      (failure: unknown) => { if (active) setError(String(failure)); },
    );
    return () => { active = false; };
  }, [desktop]);

  return (
    <>
      <GroupCard label="Pull requests">
        <SettingRow>
          <SettingText label="GitHub" desc="Create and review pull requests in the Pull requests pane. Desktop uses your local GitHub CLI sign-in." />
        </SettingRow>
      </GroupCard>
      <GroupCard label="Managed worktrees">
        {!desktop ? <SettingRow><SettingText label="Open desktop to view local worktrees" /></SettingRow> : null}
        {error ? <div className="cm-set-empty-card" role="alert">{error}</div> : null}
        {!worktrees && !error && desktop ? <div className="cm-set-empty-card" role="status">Loading worktrees…</div> : null}
        {worktrees?.length === 0 ? <div className="cm-set-empty-card">No managed worktrees yet.</div> : null}
        {worktrees?.map((worker) => (
          <SettingRow key={worker.id}>
            <SettingText label={worker.repository} desc={worker.checkout} />
            <span className="cm-set-desc">{worker.applied ? 'Applied previously' : 'Review in conversation'}</span>
          </SettingRow>
        ))}
      </GroupCard>
    </>
  );
}
