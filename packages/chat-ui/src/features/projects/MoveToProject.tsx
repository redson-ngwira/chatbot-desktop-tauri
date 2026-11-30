import { useState } from 'react';
import Modal from '../../shared/ui/Modal';
import { workspace } from '../../shared/graphql/workspace';
import type { Conversation } from '../../shared/types';
import { projectChanged, type ProjectsState } from './state';
export default function MoveToProject({
  conversation,
  state,
  userId,
  busy,
  onClose,
}: {
  conversation: Conversation;
  state: ProjectsState;
  userId: string;
  busy: boolean;
  onClose: () => void;
}) {
  const [id, setId] = useState(conversation.projectId ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal title="Move conversation" onClose={saving ? () => {} : onClose}>
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (saving || busy) return;
          setSaving(true);
          setError('');
          void workspace
            .assignProject(conversation.id, id)
            .then(() => {
              projectChanged({ userId, conversationId: conversation.id });
              onClose();
            })
            .catch((e) => setError(e.message))
            .finally(() => setSaving(false));
        }}
      >
        <p>
          Choose where “{conversation.title}” belongs. Project instructions and reference files
          apply to future responses. Previous messages stay as they are.
        </p>
        <label>
          Project
          <select
            value={id}
            onChange={(e) => setId(e.target.value)}
            disabled={saving || busy || state.loading}
          >
            <option value="">No project</option>
            {state.items.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {state.error && (
          <p className="form-error" role="alert">
            {state.error}{' '}
            <button type="button" onClick={state.reload}>
              Reload projects
            </button>
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="primary-button"
          disabled={saving || busy || state.loading || !!state.error}
        >
          {saving ? 'Moving…' : 'Save location'}
        </button>
      </form>
    </Modal>
  );
}
