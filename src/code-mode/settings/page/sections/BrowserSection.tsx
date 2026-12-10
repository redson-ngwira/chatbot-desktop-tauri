import { GroupCard, SettingRow, SettingText, Toggle } from '../controls.tsx';
import { useStoredSetting } from '../storedSetting.ts';
import { AUTO_OPEN_DEV_PREVIEW } from '../preferences.ts';

export default function BrowserSection() {
  const [autoOpen, setAutoOpen] = useStoredSetting(AUTO_OPEN_DEV_PREVIEW, true);
  return (
    <GroupCard label="Development preview">
      <SettingRow>
        <SettingText label="Open development previews automatically"
          desc="Open Browser as soon as an Agent-started local server responds. The preview also appears in the conversation." />
        <Toggle label="Open development previews automatically" checked={autoOpen} onChange={setAutoOpen} />
      </SettingRow>
      <SettingRow>
        <SettingText label="Browser access" desc="Share a local page from the Browser toolbar. Approve individual navigation, reload, click, and text-entry actions in the desktop window." />
      </SettingRow>
    </GroupCard>
  );
}
