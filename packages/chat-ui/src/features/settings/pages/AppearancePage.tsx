import { useState } from 'react';
import { Sun, Moon, Monitor, Check } from 'lucide-react';
import type { PreferencesState, Theme } from '../types';
import { SettingRow, SettingsNotice, SettingsSection } from '../components/SettingsSection';
export default function AppearancePage({
  account,
  theme,
  setTheme,
  signedIn,
}: {
  account: PreferencesState;
  theme: Theme;
  setTheme: (value: Theme) => void;
  signedIn: boolean;
}) {
  const [selected, setSelected] = useState(theme);
  const [size, setSize] = useState(account.preferences.textSize);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function save() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (signedIn) await account.save({ ...account.preferences, theme: selected, textSize: size });
      else setTheme(selected);
      setNotice(signedIn ? 'Appearance saved.' : 'Appearance saved on this device.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <SettingsSection title="Visual style" description="Keep your workspace comfortable to read.">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset className="settings-fields" disabled={busy}>
          <div className="appearance-options">
            {(
              [
                ['light', 'Light', Sun],
                ['dark', 'Dark', Moon],
                ['system', 'System', Monitor],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                className={selected === id ? 'selected' : ''}
                aria-pressed={selected === id}
                onClick={() => {
                  setSelected(id);
                  setNotice('');
                }}
              >
                <span className={`theme-preview theme-preview-${id}`} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span>
                  <Icon size={16} />
                  {label}
                  {selected === id && <Check size={15} />}
                </span>
              </button>
            ))}
          </div>
          {signedIn && (
            <SettingRow
              title="Conversation text size"
              description="Changes message text, without changing the navigation."
            >
              <select
                aria-label="Conversation text size"
                value={size}
                onChange={(e) => {
                  setSize(e.target.value as typeof size);
                  setNotice('');
                }}
              >
                <option value="small">Small</option>
                <option value="standard">Standard</option>
                <option value="large">Large</option>
              </select>
            </SettingRow>
          )}
          <div
            className="text-preview appearance-conversation-preview"
            data-preview-theme={selected}
            style={{ fontSize: size === 'small' ? 14 : size === 'large' ? 18 : 16 }}
          >
            <div className="appearance-preview-user">Help me think this through.</div>
            <p>Start with what matters most. We can work through the details together.</p>
            <small>Appearance preview</small>
          </div>
        </fieldset>
        <SettingsNotice error={error} notice={notice} />
        <button className="primary-button small" disabled={busy}>
          {busy ? 'Saving…' : 'Save appearance'}
        </button>
      </form>
    </SettingsSection>
  );
}
