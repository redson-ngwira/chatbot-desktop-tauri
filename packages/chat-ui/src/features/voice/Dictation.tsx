import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Mic, Square } from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import { transcribeRecording } from '../../shared/lib/media';
import { MicrophoneCapture } from './capture';

export default function Dictation({
  onClose,
  onText,
}: {
  onClose: () => void;
  onText: (value: string) => void;
}) {
  const [phase, setPhase] = useState<'opening' | 'listening' | 'transcribing' | 'error'>('opening');
  const [error, setError] = useState('');
  const mic = useRef<MicrophoneCapture | undefined>(undefined);
  const latest = useRef({ onClose, onText });
  latest.current = { onClose, onText };
  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const capture = new MicrophoneCapture({
      manual: true,
      onSpeech: () => {},
      onError: (value) => {
        if (alive) {
          setError(value);
          setPhase('error');
        }
      },
      onRecording: (blob) => {
        capture.close();
        if (!alive) return;
        setPhase('transcribing');
        void transcribeRecording(blob, controller.signal)
          .then((text) => {
            if (alive) {
              latest.current.onText(text);
              latest.current.onClose();
            }
          })
          .catch((error) => {
            if (alive && error.name !== 'AbortError') {
              setError(error.message);
              setPhase('error');
            }
          });
      },
    });
    mic.current = capture;
    void capture
      .start()
      .then(() => {
        if (alive) setPhase('listening');
      })
      .catch((error) => {
        if (alive) {
          setError(
            error.name === 'NotAllowedError'
              ? 'Allow microphone access in your browser to dictate a message.'
              : error.message,
          );
          setPhase('error');
        }
      });
    return () => {
      alive = false;
      controller.abort();
      capture.close();
    };
  }, []);
  return (
    <Modal title="Dictate a message" onClose={onClose} className="dictation-dialog">
      <div className="dictation-status" role="status">
        {phase === 'listening' ? (
          <Mic size={26} />
        ) : phase !== 'error' ? (
          <LoaderCircle className="spin" size={26} />
        ) : null}
        <p>
          {phase === 'opening'
            ? 'Waiting for your microphone…'
            : phase === 'listening'
              ? 'Listening…'
              : phase === 'transcribing'
                ? 'Transcribing…'
                : 'Recording could not be completed'}
        </p>
      </div>
      <p className="field-help">
        Your words will be added to the draft so you can review them before sending.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button className="secondary-button" onClick={onClose}>
          Cancel
        </button>
        {phase === 'listening' && (
          <button className="primary-button" onClick={() => mic.current?.finish()}>
            <Square size={13} fill="currentColor" />
            Done
          </button>
        )}
      </div>
    </Modal>
  );
}
