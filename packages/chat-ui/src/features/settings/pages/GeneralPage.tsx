import { useState } from 'react';
import type { Session } from '../../../shared/types';
import type { PreferencesState } from '../types';
import { SettingRow, SettingsNotice, SettingsSection } from '../components/SettingsSection';
const languages = [
  ['auto', 'Match my message'],
  ['en', 'English'],
  ['ny', 'Chichewa'],
  ['sw', 'Swahili'],
  ['fr', 'French'],
  ['es', 'Spanish'],
  ['pt', 'Portuguese'],
  ['ar', 'Arabic'],
  ['zh', 'Chinese'],
  ['hi', 'Hindi'],
];
export default function GeneralPage({
  session,
  account,
  onLogin,
}: {
  session: Session;
  account: PreferencesState;
  onLogin: () => void;
}) {
  const [draft, setDraft] = useState(account.preferences);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function save() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await account.save(draft);
      setNotice('General settings saved.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <SettingsSection title="Chat preferences" description="Choose how new conversations begin.">
        {session.user ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={busy} className="settings-fields">
              <SettingRow
                title="Default model"
                description="Used when you start a new conversation."
              >
                <select
                  aria-label="Default model"
                  value={draft.defaultModel}
                  onChange={(e) => {
                    setDraft({ ...draft, defaultModel: e.target.value });
                    setNotice('');
                  }}
                >
                  <option value="">Automatic selection</option>
                  {session.models.map((id) => (
                    <option
                      key={id}
                      value={id}
                      disabled={
                        session.modelCatalog?.find((model) => model.id === id)?.configured === false
                      }
                    >
                      {session.modelCatalog?.find((model) => model.id === id)?.label || id}
                    </option>
                  ))}
                </select>
              </SettingRow>
              <SettingRow
                title="Response language"
                description="You can request a different language in any message."
              >
                <select
                  aria-label="Response language"
                  value={draft.responseLanguage}
                  onChange={(e) => {
                    setDraft({ ...draft, responseLanguage: e.target.value });
                    setNotice('');
                  }}
                >
                  {languages.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </SettingRow>
              <SettingRow
                title="Send with Enter"
                description="When off, use Ctrl+Enter or the send button. Shift+Enter always adds a new line."
              >
                <input
                  type="checkbox"
                  className="settings-switch"
                  aria-label="Send messages with Enter"
                  checked={draft.sendWithEnter}
                  onChange={(e) => {
                    setDraft({ ...draft, sendWithEnter: e.target.checked });
                    setNotice('');
                  }}
                />
              </SettingRow>
            </fieldset>
            <SettingsNotice error={error} notice={notice} />
            <button className="primary-button small" disabled={busy}>
              {busy ? 'Saving…' : 'Save general settings'}
            </button>
          </form>
        ) : (
          <button className="secondary-button" onClick={onLogin}>
            Sign in to save preferences
          </button>
        )}
      </SettingsSection>
      <SettingsSection
        title="Available models"
        description={
          session.configured
            ? 'Your connected models are ready to use.'
            : 'A model connection is needed before you can chat.'
        }
      >
        {session.configured ? (
          <div className="settings-model-list">
            {session.models.map((id) => (
              <div key={id}>
                <span>{session.modelCatalog?.find((model) => model.id === id)?.label || id}</span>
                <span className="settings-badge">
                  {session.modelCatalog?.find((model) => model.id === id)?.configured === false
                    ? 'Unavailable'
                    : 'Available'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="setup-note">
            Configure provider keys on the server, then restart the API and refresh this page.
          </p>
        )}
      </SettingsSection>
    </>
  );
}
