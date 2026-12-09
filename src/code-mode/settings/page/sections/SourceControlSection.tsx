import { Input } from '../../../ui/index.ts';
import {
  GroupCard, SettingRow, SettingText, SettingsSelect, Stepper, Toggle,
} from '../controls.tsx';
import { useStoredSetting } from '../storedSetting.ts';

/** Source Control settings (screenshot 00_14_06), persisted locally. */
export default function SourceControlSection() {
  const [provider, setProvider] = useStoredSetting('sourceControl.provider', 'GitHub');
  const [destination, setDestination] = useStoredSetting('sourceControl.destination', 'Inside Redchats');
  const [commitAttribution, setCommitAttribution] = useStoredSetting('sourceControl.commitAttribution', true);
  const [prAttribution, setPrAttribution] = useStoredSetting('sourceControl.prAttribution', true);
  const [branchPrefix, setBranchPrefix] = useStoredSetting('sourceControl.branchPrefix', '');
  const [maxWorktrees, setMaxWorktrees] = useStoredSetting('sourceControl.maxWorktrees', 25);
  const [maxSize, setMaxSize] = useStoredSetting('sourceControl.maxSize', 50);

  return (
    <>
      <GroupCard label="Pull Requests">
        <SettingRow>
          <SettingText
            label="Review Provider"
            desc="Choose Redchats, GitHub, or Graphite for pull request links on web and desktop"
          />
          <SettingsSelect
            label="Review Provider"
            options={['GitHub', 'Redchats', 'Graphite']}
            value={provider}
            onChange={setProvider}
          />
        </SettingRow>
        <SettingRow>
          <SettingText label="PR Link Destination" desc="Open pull request links inside Redchats or in the default browser" />
          <SettingsSelect
            label="PR Link Destination"
            options={['Inside Redchats', 'Default browser']}
            value={destination}
            onChange={setDestination}
          />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Attribution">
        <SettingRow>
          <SettingText label="Commit Attribution" desc="Mark Agent commits as co-authored by Redchats" />
          <Toggle label="Commit Attribution" checked={commitAttribution} onChange={setCommitAttribution} />
        </SettingRow>
        <SettingRow>
          <SettingText label="PR Attribution" desc="Mark pull requests as made with Redchats" />
          <Toggle label="PR Attribution" checked={prAttribution} onChange={setPrAttribution} />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Branches">
        <SettingRow>
          <SettingText label="Branch Prefix" desc="Prefix for new branches created by Agent (e.g., redchats/, username/)" />
          <span className="cm-set-input">
            <Input
              aria-label="Branch Prefix"
              placeholder="redchats/"
              value={branchPrefix}
              onChange={(event) => setBranchPrefix(event.target.value)}
            />
          </span>
        </SettingRow>
      </GroupCard>

      <div className="cm-set-group">
        <p className="cm-set-group-label">Worktree Cleanup</p>
        <p className="cm-set-desc" style={{ margin: '0 0 8px 2px' }}>
          Redchats periodically removes old worktrees to free disk space. Tune how
          aggressively cleanup runs.
        </p>
        <div className="cm-set-card">
          <SettingRow>
            <SettingText
              label="Max Worktrees"
              desc="Maximum number of Redchats-managed worktrees to retain across all workspaces. Older worktrees are removed first."
            />
            <Stepper label="Max Worktrees" value={maxWorktrees} min={0} max={100} onChange={setMaxWorktrees} />
          </SettingRow>
          <SettingRow>
            <SettingText
              label="Max Total Size (GB)"
              desc="Maximum total size in GB across all Redchats-managed worktrees. Set to 0 to disable the size limit."
            />
            <Stepper label="Max Total Size (GB)" value={maxSize} min={0} max={999} onChange={setMaxSize} />
          </SettingRow>
        </div>
      </div>

      <div className="cm-set-group">
        <p className="cm-set-group-label">Redchats-Managed Worktrees</p>
        <p className="cm-set-empty-card">No Redchats-managed worktrees on this machine.</p>
      </div>
    </>
  );
}
