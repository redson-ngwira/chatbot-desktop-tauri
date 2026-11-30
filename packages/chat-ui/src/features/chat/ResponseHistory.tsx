import { workspace } from '../../shared/graphql/workspace';
import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, LoaderCircle, RotateCcw } from 'lucide-react';
import { modelLabel } from '../../shared/lib/api';
import type { Message, ResponseVersion } from '../../shared/types';
import Modal from '../../shared/ui/Modal';
import MessageView from './MessageView';

export default function ResponseHistory({
  chatId,
  message,
  canRestore,
  onClose,
  onRestore,
}: {
  chatId: string;
  message: Message;
  canRestore: boolean;
  onClose: () => void;
  onRestore: (m: Message) => void;
}) {
  const [versions, setVersions] = useState<ResponseVersion[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    workspace
      .versions(chatId, message.id, controller.signal)
      .then((v) => {
        setVersions(v);
        setIndex(v.length - 1);
      })
      .catch((e) => {
        if (e.name !== 'AbortError') setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [chatId, message.id]);
  const selected = versions[index];
  async function restore() {
    setSaving(true);
    setError('');
    try {
      const updated = await workspace.restore(chatId, message.id, selected.id);
      onRestore(updated);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal title="Response history" onClose={onClose} wide>
      {loading ? (
        <div className="loading-chat">
          <LoaderCircle className="spin" size={20} />
          Loading versions…
        </div>
      ) : (
        selected && (
          <>
            <div className="version-controls">
              <button
                className="icon-button"
                aria-label="Previous version"
                disabled={index === 0}
                onClick={() => setIndex((i) => i - 1)}
              >
                <ChevronLeft size={18} />
              </button>
              <span>
                Version {index + 1} of {versions.length}
              </span>
              <button
                className="icon-button"
                aria-label="Next version"
                disabled={index === versions.length - 1}
                onClick={() => setIndex((i) => i + 1)}
              >
                <ChevronRight size={18} />
              </button>
              <small>{modelLabel(selected.meta?.actualModel || selected.model)}</small>
              {selected.current && (
                <span className="version-current">
                  <Check size={12} />
                  Current
                </span>
              )}
            </div>
            <div className="version-preview">
              <MessageView
                message={{
                  ...message,
                  ...selected,
                  id: message.id,
                  role: 'assistant',
                  versionCount: 1,
                }}
                last={false}
                busy={false}
                onRetry={() => {}}
              />
            </div>
            {canRestore && !selected.current && (
              <button
                className="primary-button small"
                disabled={saving}
                onClick={() => void restore()}
              >
                <RotateCcw size={15} />
                {saving ? 'Restoring…' : 'Use this response'}
              </button>
            )}
            {!canRestore && (
              <p className="field-help">
                Earlier responses are available to read and copy. Only the last response can replace
                the active answer.
              </p>
            )}
          </>
        )
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
