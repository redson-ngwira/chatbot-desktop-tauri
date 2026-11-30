import { useState } from 'react';
import { GitBranch, LoaderCircle } from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import type { Message } from '../../shared/types';

export default function EditPrompt({
  message,
  onClose,
  onSave,
}: {
  message: Message;
  onClose: () => void;
  onSave: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState(message.content);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal title="Take this in a new direction" onClose={onClose} wide>
      <p className="modal-description">
        Edit your prompt and continue in a new conversation. Your original chat and its answers stay
        saved. Any files on this message are kept.
      </p>
      <form
        className="form-stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await onSave(text);
          } catch (error) {
            setError((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Your prompt
          <textarea
            data-autofocus
            rows={7}
            value={text}
            maxLength={32000}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            className="primary-button"
            disabled={busy || (!text.trim() && !message.attachments?.length)}
          >
            {busy ? <LoaderCircle className="spin" size={16} /> : <GitBranch size={16} />}Save &
            send
          </button>
        </div>
      </form>
    </Modal>
  );
}
