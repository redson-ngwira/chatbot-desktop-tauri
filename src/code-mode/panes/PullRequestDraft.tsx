import { useRef, useState } from 'react';
import { codeCreatePullRequest } from '../bridge/ports/versioning.ts';
import type { CreatePullRequest, CreatedPullRequest } from '../bridge/shapes/versioning.ts';

type Branch = Pick<CreatePullRequest, 'repository' | 'branch' | 'headSha' | 'baseBranch'>;

export function PullRequestDraft({ root, branch, onCreated, onCancel }: {
  root: string;
  branch: Branch;
  onCreated: (created: CreatedPullRequest) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const [baseBranch, setBaseBranch] = useState(branch.baseBranch);
  const [body, setBody] = useState('');
  const [draft, setDraft] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const sending = useRef(false);

  async function create() {
    if (sending.current) return;
    sending.current = true;
    setSaving(true);
    setError(undefined);
    try {
      onCreated(await codeCreatePullRequest({
        root, request: { ...branch, baseBranch: baseBranch.trim(), title: title.trim(), body, draft },
      }));
    } catch (failure) {
      setError(String(failure));
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="brw-pr-form" onSubmit={(event) => { event.preventDefault(); void create(); }}>
      <strong>New pull request</strong>
      <p>From <strong>{branch.branch}</strong> on {branch.repository.replace(/^github\.com\//, '')}. Push the branch before submitting.</p>
      <fieldset disabled={saving}>
        <label>Base branch <input required value={baseBranch} maxLength={1024} onChange={(event) => setBaseBranch(event.target.value)} /></label>
        <label>Title <input required value={title} maxLength={256} onChange={(event) => setTitle(event.target.value)} /></label>
        <label>Description <textarea rows={5} value={body} maxLength={24000} onChange={(event) => setBody(event.target.value)} /></label>
        <label className="brw-pr-draft-option"><input type="checkbox" checked={draft} onChange={(event) => setDraft(event.target.checked)} /> Create as draft</label>
        <div className="brw-pr-actions">
          <button type="button" className="rp-btn" onClick={onCancel}>Cancel</button>
          <button type="submit" className="rp-btn rp-btn-primary"
            disabled={!title.trim() || !baseBranch.trim() || baseBranch.trim() === branch.branch}>
            {saving ? 'Creating…' : 'Create pull request'}
          </button>
        </div>
      </fieldset>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  );
}
