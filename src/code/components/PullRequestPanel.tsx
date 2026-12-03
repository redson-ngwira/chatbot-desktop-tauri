import { useState } from 'react';
import { GitPullRequest } from 'lucide-react';
import type { PullRequestSelection, usePullRequest } from '../hooks/usePullRequest';

type Controller = ReturnType<typeof usePullRequest>;

export default function PullRequestPanel({ controller, disabled }: {
  controller: Controller;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const context = controller.context;

  return (
    <section className="code-pr-panel" aria-label="Pull request">
      <button type="button" aria-expanded={open} disabled={disabled || controller.publishing}
        onClick={() => {
          setOpen(!open);
          if (!open) void controller.load();
        }}>
        <GitPullRequest size={15} aria-hidden /> Pull request
      </button>
      {open && <>
        {controller.loading && <p role="status">Reading Git remotes…</p>}
        {controller.error && <p role="alert">{controller.error}</p>}
        {controller.notice && <p role="status">{controller.notice}</p>}
        {context && (context.remotes.some((remote) => remote.pushRepository)
          ? <PullRequestForm key={context.commit} context={context} controller={controller} disabled={disabled} />
          : <p>Add a GitHub remote with one SSH or HTTPS push destination to prepare a pull request.</p>)}
        {controller.error && (
          <button type="button" disabled={disabled || controller.loading}
            onClick={() => void controller.load()}>Refresh details</button>
        )}
      </>}
    </section>
  );
}

function PullRequestForm({ context, controller, disabled }: {
  context: NonNullable<Controller['context']>;
  controller: Controller;
  disabled: boolean;
}) {
  const headOptions = context.remotes.filter((remote) => remote.pushRepository);
  const defaultHead = headOptions.find((remote) => remote.name === 'origin') ?? headOptions[0];
  const defaultBase = context.remotes.find((remote) => remote.name === 'upstream') ?? defaultHead;
  const [selection, setSelection] = useState<PullRequestSelection>({
    headRemote: defaultHead.name,
    baseRemote: defaultBase.name,
    baseBranch: defaultBase.defaultBranch,
  });
  const [confirming, setConfirming] = useState(false);
  const head = headOptions.find((remote) => remote.name === selection.headRemote);
  const base = context.remotes.find((remote) => remote.name === selection.baseRemote);
  const ready = !!selection.baseBranch.trim() && !!head && !!base &&
    !(head.pushRepository?.toLowerCase() === base.repository.toLowerCase() &&
      context.branch === selection.baseBranch.trim());
  const blocked = disabled || controller.publishing;

  function update(next: Partial<PullRequestSelection>) {
    setConfirming(false);
    setSelection((value) => ({ ...value, ...next }));
  }

  return (
    <div className="code-pr-form">
      <p>Head <strong>{context.branch}</strong> · <code>{context.commit.slice(0, 10)}</code></p>
      <label>Head remote
        <select value={selection.headRemote} disabled={blocked}
          onChange={(event) => update({ headRemote: event.target.value })}>
          {headOptions.map((remote) =>
            <option key={remote.name} value={remote.name}>{remote.name} · {remote.pushRepository}</option>)}
        </select>
      </label>
      <label>Base repository
        <select value={selection.baseRemote} disabled={blocked} onChange={(event) => {
          const remote = context.remotes.find((item) => item.name === event.target.value);
          if (remote) update({ baseRemote: remote.name, baseBranch: remote.defaultBranch });
        }}>
          {context.remotes.map((remote) =>
            <option key={remote.name} value={remote.name}>{remote.name} · {remote.repository}</option>)}
        </select>
      </label>
      <label>Base branch
        <input value={selection.baseBranch} maxLength={240} autoComplete="off" disabled={blocked}
          onChange={(event) => update({ baseBranch: event.target.value })} placeholder="main" />
      </label>
      {confirming ? (
        <div role="group" aria-label="Confirm branch publication">
          <p>Publish <strong>{context.branch}</strong> at <code>{context.commit.slice(0, 10)}</code> to <strong>{head?.pushRepository}</strong>?</p>
          <button type="button" disabled={blocked || !ready} onClick={() => {
            setConfirming(false);
            void controller.open(selection, true);
          }}>Publish branch</button>
          <button type="button" disabled={blocked} onClick={() => setConfirming(false)}>Cancel</button>
        </div>
      ) : (
        <div className="code-pr-actions">
          <button type="button" disabled={blocked || !ready} onClick={() => void controller.open(selection, false)}>
            Open GitHub comparison
          </button>
          <button type="button" disabled={blocked || !ready} onClick={() => setConfirming(true)}>
            Publish and compare
          </button>
        </div>
      )}
      {controller.publishing && <p role="status">Waiting for Git…</p>}
    </div>
  );
}
