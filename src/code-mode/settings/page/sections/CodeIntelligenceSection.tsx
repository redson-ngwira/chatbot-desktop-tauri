import { HelpCircle } from 'lucide-react';
import { Input } from '../../../ui/index.ts';
import {
  GroupCard, SettingRow, SettingText, Toggle,
} from '../controls.tsx';
import { useStoredSetting } from '../storedSetting.ts';

/** Code Intelligence settings (screenshots 00_13_39+), persisted locally. */
export default function CodeIntelligenceSection() {
  const [tabSuggestions, setTabSuggestions] = useStoredSetting('codeIntel.tabSuggestions', true);
  const [partialAccepts, setPartialAccepts] = useStoredSetting('codeIntel.partialAccepts', false);
  const [commentSuggestions, setCommentSuggestions] = useStoredSetting('codeIntel.commentSuggestions', true);
  const [whitespaceOnly, setWhitespaceOnly] = useStoredSetting('codeIntel.whitespaceOnly', false);
  const [ignoredFiles, setIgnoredFiles] = useStoredSetting('codeIntel.ignoredFiles', '');
  const [indexing, setIndexing] = useStoredSetting('codeIntel.indexing', true);
  const [hierarchicalIgnore, setHierarchicalIgnore] = useStoredSetting('codeIntel.hierarchicalIgnore', false);
  const [ignoreSymlinks, setIgnoreSymlinks] = useStoredSetting('codeIntel.ignoreSymlinks', false);
  const [lsps, setLsps] = useStoredSetting('codeIntel.lsps', true);
  const [lspWorktrees, setLspWorktrees] = useStoredSetting('codeIntel.lspWorktrees', false);
  const [maxLocal, setMaxLocal] = useStoredSetting('codeIntel.maxLocal', '3');
  const [maxRemote, setMaxRemote] = useStoredSetting('codeIntel.maxRemote', '3');

  return (
    <>
      <GroupCard label="Tab">
        <SettingRow>
          <SettingText
            label="Redchats Tab"
            desc="Context-aware, multi-line suggestions around your cursor based on recent edits"
          />
          <Toggle label="Redchats Tab" checked={tabSuggestions} onChange={setTabSuggestions} />
        </SettingRow>
        <SettingRow>
          <SettingText
            label="Partial Accepts"
            desc="Accept the next word of a suggestion via Ctrl+RightArrow"
            labelSuffix={(
              <HelpCircle size={13} aria-hidden="true" style={{ color: 'var(--cm-faint)', marginLeft: 5 }} />
            )}
          />
          <Toggle label="Partial Accepts" checked={partialAccepts} onChange={setPartialAccepts} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Suggestions While Commenting" desc="Allow Tab to trigger while in a comment region" />
          <Toggle label="Suggestions While Commenting" checked={commentSuggestions} onChange={setCommentSuggestions} />
        </SettingRow>
        <SettingRow>
          <SettingText
            label="Whitespace-Only Suggestions"
            desc="Suggest edits like new lines and indentation that modify whitespace only"
          />
          <Toggle label="Whitespace-Only Suggestions" checked={whitespaceOnly} onChange={setWhitespaceOnly} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Ignored Files" desc="Glob patterns for files where Redchats Tab will not suggest" />
          <span className="cm-set-input">
            <Input
              aria-label="Ignored Files"
              placeholder="e.g., *.md, **/generated/**"
              value={ignoredFiles}
              onChange={(event) => setIgnoredFiles(event.target.value)}
            />
          </span>
        </SettingRow>
        <p className="cm-set-note">Auto-imports are temporarily disabled</p>
      </GroupCard>

      <GroupCard label="Codebase">
        <SettingRow>
          <SettingText
            label="Index Repositories for Instant Grep"
            desc="Automatically index repositories to speed up Grep searches. All data is stored locally."
          />
          <Toggle label="Index Repositories for Instant Grep" checked={indexing} onChange={setIndexing} />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Ignore Files">
        <SettingRow>
          <SettingText
            label="Hierarchical .cursorignore"
            desc="Apply .cursorignore files to all subdirectories. Changing this setting requires restarting Redchats."
          />
          <Toggle label="Hierarchical .cursorignore" checked={hierarchicalIgnore} onChange={setHierarchicalIgnore} />
        </SettingRow>
        <SettingRow>
          <SettingText
            label="Ignore Symlinks in .cursorignore Search"
            desc="Use with caution. Skip symlinks during .cursorignore file discovery. Enable only when all .cursorignore files are reachable without symlinks. Changing this setting requires restarting Redchats."
          />
          <Toggle label="Ignore Symlinks in .cursorignore Search" checked={ignoreSymlinks} onChange={setIgnoreSymlinks} />
        </SettingRow>
      </GroupCard>

      <GroupCard label="LSP">
        <SettingRow>
          <SettingText label="Enable LSPs" desc="Enable language server by default to provide code intelligence in workspaces" />
          <Toggle label="Enable LSPs" checked={lsps} onChange={setLsps} />
        </SettingRow>
        <SettingRow>
          <SettingText
            label="Enable LSPs for Worktrees"
            desc="Enable language server by default to provide code intelligence in agent worktree workspaces"
          />
          <Toggle label="Enable LSPs for Worktrees" checked={lspWorktrees} onChange={setLspWorktrees} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Maximum Local LSP Workspaces" desc="Maximum local workspaces that can run language servers at the same time" />
          <span className="cm-set-input" style={{ width: 160 }}>
            <Input
              aria-label="Maximum Local LSP Workspaces"
              inputMode="numeric"
              value={maxLocal}
              onChange={(event) => setMaxLocal(event.target.value)}
            />
          </span>
        </SettingRow>
        <SettingRow>
          <SettingText label="Maximum Remote LSP Workspaces" desc="Maximum remote workspaces that can run language servers at the same time" />
          <span className="cm-set-input" style={{ width: 160 }}>
            <Input
              aria-label="Maximum Remote LSP Workspaces"
              inputMode="numeric"
              value={maxRemote}
              onChange={(event) => setMaxRemote(event.target.value)}
            />
          </span>
        </SettingRow>
      </GroupCard>
    </>
  );
}
