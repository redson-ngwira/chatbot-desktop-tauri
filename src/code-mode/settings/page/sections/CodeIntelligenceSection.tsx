import { GroupCard, SettingRow, SettingText } from '../controls.tsx';

export default function CodeIntelligenceSection() {
  return (
    <GroupCard label="Code intelligence">
      <SettingRow>
        <SettingText label="Workspace search" desc="Search files and source text locally, including regular expressions." />
        <span>Available</span>
      </SettingRow>
      <SettingRow>
        <SettingText label="Language servers" desc="Definition lookup and live language diagnostics are not connected." />
        <span>Unavailable</span>
      </SettingRow>
      <SettingRow>
        <SettingText label="Inline completions" desc="Agent can edit files through a conversation. Inline Tab suggestions are not connected." />
        <span>Unavailable</span>
      </SettingRow>
    </GroupCard>
  );
}
