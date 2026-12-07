import { useState } from 'react';
import {
  GroupCard, SettingRow, SettingText, SettingsSelect, Toggle,
} from '../controls.tsx';

/** Browser & Network settings (screenshots 00_13_48+), local state. */
export default function BrowserSection() {
  const [automation, setAutomation] = useState('Browser Tab');
  const [protection, setProtection] = useState(false);
  const [localLinks, setLocalLinks] = useState(true);
  const [webLinks, setWebLinks] = useState(false);
  const [httpMode, setHttpMode] = useState('HTTP/2');

  return (
    <>
      <GroupCard>
        <SettingRow>
          <SettingText label="Browser Automation" desc="Connected to Browser Tab" />
          <SettingsSelect
            label="Browser Automation"
            options={['Browser Tab', 'Off']}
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
          <span style={{ display: 'inline-flex', gap: 14, flex: 'none' }}>
            <button
              type="button"
              className="cm-set-expand-btn"
              aria-disabled="true"
              title="Required domains aren't listed in this preview"
              onClick={(event) => event.preventDefault()}
            >
              Copy Domains
            </button>
            <button
              type="button"
              className="cm-set-expand-btn"
              aria-disabled="true"
              title="Required domains aren't listed in this preview"
              onClick={(event) => event.preventDefault()}
            >
              Show
            </button>
          </span>
        </SettingRow>
        <SettingRow>
          <SettingText label="Network Diagnostics" desc="Check network connectivity to all Redchats services" />
          <button
            type="button"
            className="cm-set-expand-btn"
            aria-disabled="true"
            title="Network diagnostics aren't available in this preview"
            onClick={(event) => event.preventDefault()}
          >
            Run Diagnostic
          </button>
        </SettingRow>
      </GroupCard>
    </>
  );
}
