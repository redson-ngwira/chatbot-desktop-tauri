import {
  GroupCard, SettingRow, SettingText, SettingsSelect,
} from '../controls.tsx';
import { useStoredSetting } from '../storedSetting.ts';

/** Beta settings (screenshot 00_13_24), persisted locally. */
export default function BetaSection() {
  const [updateAccess, setUpdateAccess] = useStoredSetting('beta.updateAccess', 'Default');
  const [windowType, setWindowType] = useStoredSetting('beta.windowType', 'Default');

  return (
    <GroupCard>
      <SettingRow>
        <SettingText
          label="Update Access"
          desc="By default, get notifications for stable updates. In Early Access, pre-release builds may be unstable for production work."
        />
        <SettingsSelect
          label="Update Access"
          options={['Default', 'Nightly']}
          value={updateAccess}
          onChange={setUpdateAccess}
        />
      </SettingRow>
      <SettingRow>
        <SettingText
          label="Agents Window Type"
          desc="Try the beta Agents Window before it reaches everyone. Switching restarts Redchats, or waits for Update while an agent or terminal is running."
        />
        <SettingsSelect
          label="Agents Window Type"
          options={['Default', 'Nightly']}
          value={windowType}
          onChange={setWindowType}
        />
      </SettingRow>
    </GroupCard>
  );
}
