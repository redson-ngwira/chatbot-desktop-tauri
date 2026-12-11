import { useState } from 'react';
import type { User } from '../../../shared/types';
import { profileAPI } from '../../account/api';
import AgentUsage from '../components/AgentUsage';
import DeleteAccount from '../components/DeleteAccount';
import { SettingRow, SettingsNotice, SettingsSection } from '../components/SettingsSection';
export default function AccountPage({
  user,
  onUser,
  onDeleted,
}: {
  user: User;
  onUser: (value: User) => void;
  onDeleted: () => void;
}) {
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function save() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      onUser(await profileAPI.saveName(name));
      setNotice('Profile saved.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <SettingsSection title="Profile" description="Your account details.">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <SettingRow title="Display name">
            <input
              aria-label="Display name"
              value={name}
              maxLength={60}
              required
              disabled={busy}
              onChange={(e) => {
                setName(e.target.value);
                setNotice('');
              }}
            />
          </SettingRow>
          <SettingRow title="Email">
            <span className="settings-email">{user.email}</span>
          </SettingRow>
          <SettingsNotice error={error} notice={notice} />
          <button className="primary-button small" disabled={busy || !name.trim()}>
            {busy ? 'Saving…' : 'Save profile'}
          </button>
        </form>
      </SettingsSection>
      <SettingsSection title="Agent usage">
        <AgentUsage />
      </SettingsSection>
      <DeleteAccount email={user.email} onDeleted={onDeleted} />
    </>
  );
}
