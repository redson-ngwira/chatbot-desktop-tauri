import { useEffect, useState, type FormEvent } from 'react';
import { api, post } from '../../shared/lib/api';
import type { User } from '../../shared/types';
import Modal from '../../shared/ui/Modal';

export default function GoogleProfileSetup({ userId, active, onSaved }: {
  userId: string;
  active: boolean;
  onSaved: (user: User) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void api<{ pending: boolean; name: string }>('/auth/profile-setup', { signal: controller.signal })
      .then((value) => {
        if (controller.signal.aborted || !value.pending) return;
        setName(value.name);
        setOpen(true);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [userId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const user = await api<User>('/auth/profile-setup', post({ userId, name, age: age ? Number(age) : null }));
      if (user.id !== userId) return;
      onSaved(user);
      setOpen(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save your profile.');
    } finally {
      setBusy(false);
    }
  }

  if (!open || !active) return null;
  return (
    <Modal title="Set up your profile" onClose={() => { if (!busy) setOpen(false); }} className="auth-dialog">
      <form className="form-stack" onSubmit={(event) => void submit(event)}>
        <label>Name<input autoComplete="name" value={name} required maxLength={60}
          onChange={(event) => setName(event.target.value)} /></label>
        <label>Age (optional)<input type="number" min={1} max={120} step={1} inputMode="numeric"
          value={age} onChange={(event) => setAge(event.target.value)} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="primary-button" disabled={busy}>Continue</button>
      </form>
    </Modal>
  );
}
