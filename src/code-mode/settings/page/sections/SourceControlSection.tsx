import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button, Input } from '../../../ui/index.ts';
import {
  GroupCard, SettingRow, SettingText, SettingsSelect, Stepper, Toggle,
} from '../controls.tsx';

/** Source Control settings (screenshot 00_14_06), local preview state. */
export default function SourceControlSection() {
  const [provider, setProvider] = useState('GitHub');
  const [destination, setDestination] = useState('Inside Redchats');
  const [commitAttribution, setCommitAttribution] = useState(true);
  const [prAttribution, setPrAttribution] = useState(true);
  const [branchPrefix, setBranchPrefix] = useState('');
  const [maxWorktrees, setMaxWorktrees] = useState(25);
  const [maxSize, setMaxSize] = useState(50);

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
        <SettingRow>
          <span className="cm-set-label">Manage Redchats Settings</span>
          <Button
            variant="outline"
            size="sm"
            aria-disabled="true"
            title="Redchats settings aren't available in this preview"
            onClick={(event) => event.preventDefault()}
          >
            Open
            <ExternalLink size={12} aria-hidden="true" />
          </Button>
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
