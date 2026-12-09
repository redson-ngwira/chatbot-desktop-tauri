import {
  GroupCard, SettingRow, SettingText, SettingsSelect, Toggle,
} from '../controls.tsx';
import { useStoredSetting } from '../storedSetting.ts';

/** Browser & Network settings (screenshots 00_13_48+), persisted locally. */
export default function BrowserSection() {
  const [automation, setAutomation] = useStoredSetting('browser.automation', 'Browser Tab');
  const [protection, setProtection] = useStoredSetting('browser.protection', false);
  const [localLinks, setLocalLinks] = useStoredSetting('browser.localLinks', true);
  const [webLinks, setWebLinks] = useStoredSetting('browser.webLinks', false);
  const [httpMode, setHttpMode] = useStoredSetting('browser.httpMode', 'HTTP/2');

  return (
    <>
      <GroupCard>
        <SettingRow>
          <SettingText label="Browser Automation" desc="Connected to Browser Tab" />
          <SettingsSelect
            label="Browser Automation"
            options={['Off', 'Browser Tab']}
            value={automation}
            onChange={setAutomation}
          />
        </SettingRow>
        <SettingRow>
          <SettingText label="Browser Protection" desc="Prevent Agent from automatically running Browser tools" />
          <Toggle label="Browser Protection" checked={protection} onChange={setProtection} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Open Local Links in Redchats Browser" desc="Automatically open localhost links in the Browser Tab" />
          <Toggle label="Open Local Links in Redchats Browser" checked={localLinks} onChange={setLocalLinks} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Open Web Links in Redchats Browser" desc="Automatically open http and https links in the Browser Tab" />
          <Toggle label="Open Web Links in Redchats Browser" checked={webLinks} onChange={setWebLinks} />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Network">
        <SettingRow>
          <SettingText
            label="HTTP Compatibility Mode"
            desc="HTTP/2 is recommended for low-latency streaming. In some corporate proxy and VPN environments, the compatibility mode may need to be lowered."
          />
          <SettingsSelect
            label="HTTP Compatibility Mode"
            options={['HTTP/2', 'HTTP/1.1', 'HTTP/1.0']}
            value={httpMode}
            onChange={setHttpMode}
          />
        </SettingRow>
        <SettingRow>
          <SettingText
            label="Required Domains"
            desc="These domains must be accessible for Redchats to function. Add them to your firewall or proxy allowlist."
          />
        </SettingRow>
      </GroupCard>
    </>
  );
}
