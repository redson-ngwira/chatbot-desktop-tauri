import { useState } from 'react';
import { workspace } from '../../../shared/graphql/workspace';
import type { User } from '../../../shared/types';
import MemorySettings from '../../memory/MemorySettings';
import { SettingsNotice, SettingsSection } from '../components/SettingsSection';
export default function PersonalizationPage({
  user,
  onUser,
}: {
  user: User;
  onUser: (value: User) => void;
}) {
  const [instructions, setInstructions] = useState(user.instructions);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function save() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      onUser(await workspace.profile(user.name, instructions));
      setNotice('Custom instructions saved.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <SettingsSection
        title="Custom instructions"
        description="Tell Redchats what to keep in mind when responding."
      >
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            How would you like Redchats to respond?
            <textarea
              value={instructions}
              rows={6}
              maxLength={3000}
              disabled={busy}
              placeholder="For example: Keep answers concise. Use Go for code examples."
              onChange={(e) => {
                setInstructions(e.target.value);
                setNotice('');
              }}
            />
          </label>
          <p className="field-help">
            Instructions apply to your conversations. Add only details you want sent to the
            connected model.
          </p>
          <SettingsNotice error={error} notice={notice} />
          <button className="primary-button small" disabled={busy}>
            {busy ? 'Saving…' : 'Save instructions'}
          </button>
        </form>
      </SettingsSection>
      <MemorySettings />
    </>
  );
}
