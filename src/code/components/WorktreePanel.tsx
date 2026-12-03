import { useState } from 'react';
import { GitBranch, RefreshCw } from 'lucide-react';
import type { useWorktrees, WorktreeAction } from '../hooks/useWorktrees';

interface Props {
  worktrees: ReturnType<typeof useWorktrees>;
  disabled: boolean;
  onSwitch: (action: WorktreeAction) => Promise<boolean>;
}

export default function WorktreePanel({ worktrees, disabled, onSwitch }: Props) {
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);

  async function create() {
    const branch = name.trim();
    if (!branch) return;
    if (await onSwitch({ type: 'create', name: branch })) {
      setName('');
      setCreating(false);
    } else {
      worktrees.refresh();
    }
  }

  return (
    <section className="code-worktrees" aria-label="Git worktrees">
      <header>
        <strong><GitBranch size={15} aria-hidden /> Worktrees</strong>
        <button type="button" onClick={worktrees.refresh} disabled={disabled || worktrees.loading}
          aria-label="Refresh worktrees"><RefreshCw size={14} aria-hidden /></button>
      </header>
      {worktrees.loading && <p role="status">Reading worktrees…</p>}
      {worktrees.error && <p role="status">{worktrees.error}</p>}
      {worktrees.items.length > 0 && (
        <>
          <ul>
            {worktrees.items.map((item) => (
              <li key={item.path}>
                <div title={item.path}>
                  <strong>{item.branch || 'Detached HEAD'}</strong>
                  <small>{item.primary ? 'Primary checkout' : 'Linked checkout'}</small>
                </div>
                {item.active ? <span aria-current="true">Current</span> : (
                  <button type="button" disabled={disabled}
                    onClick={() => void onSwitch({ type: 'open', path: item.path })}>
                    Open
                  </button>
                )}
              </li>
            ))}
          </ul>
          {creating ? (
            <form onSubmit={(event) => { event.preventDefault(); void create(); }}>
              <label htmlFor="worktree-name">Branch name</label>
              <div>
                <input id="worktree-name" value={name} onChange={(event) => setName(event.target.value)}
                  placeholder="fix-rendering" autoComplete="off" maxLength={48} required disabled={disabled} />
                <button type="submit" disabled={disabled || !name.trim()}>Create</button>
                <button type="button" disabled={disabled} onClick={() => setCreating(false)}>Cancel</button>
              </div>
              <p>Starts from the current commit. Uncommitted changes stay in their checkout.</p>
            </form>
          ) : (
            <button type="button" disabled={disabled} onClick={() => setCreating(true)}>New worktree</button>
          )}
        </>
      )}
    </section>
  );
}
