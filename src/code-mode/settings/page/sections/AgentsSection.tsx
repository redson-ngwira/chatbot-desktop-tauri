import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  GroupCard, SettingRow, SettingText, SettingsSelect, Toggle,
} from '../controls.tsx';
import './agents.css';

/** Agents settings (screenshots 00_14_22+), local preview state. */
export default function AgentsSection() {
  const [submitCtrlEnter, setSubmitCtrlEnter] = useState(false);
  const [environment, setEnvironment] = useState('Last Used');
  const [defaultModel, setDefaultModel] = useState('Redchats Default');
  const [newMessages, setNewMessages] = useState('Queue');
  const [fromQueue, setFromQueue] = useState('Interrupt');
  const [autoApprove, setAutoApprove] = useState(false);
  const [includeThirdParty, setIncludeThirdParty] = useState(true);
  const [importClaude, setImportClaude] = useState(false);
  const [webSearch, setWebSearch] = useState(true);
  const [autoAcceptSearch, setAutoAcceptSearch] = useState(false);
  const [webFetch, setWebFetch] = useState(true);
  const [waitMcpAuth, setWaitMcpAuth] = useState(true);
  const [syncSkills, setSyncSkills] = useState(true);
  const [runMode, setRunMode] = useState('Auto-Review (with Sandbox)');
  const [readAccess, setReadAccess] = useState('System');
  const [deletionProtection, setDeletionProtection] = useState(false);
  const [externalProtection, setExternalProtection] = useState(true);
  const [allowlistOpen, setAllowlistOpen] = useState(false);
  const [legacyTerminal, setLegacyTerminal] = useState(false);

  return (
    <>
      <GroupCard label="Conversation">
        <SettingRow>
          <SettingText
            label="Submit with Ctrl + Enter"
            desc="Ctrl+Enter submits chat, Enter inserts a newline, and primary actions move to Ctrl+Alt+Enter"
          />
          <Toggle label="Submit with Ctrl + Enter" checked={submitCtrlEnter} onChange={setSubmitCtrlEnter} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Default Environment" desc="Where new agents start by default" />
          <SettingsSelect
            label="Default Environment"
            options={['Last Used', 'This Computer', 'Cloud']}
            value={environment}
            onChange={setEnvironment}
          />
        </SettingRow>
        <SettingRow>
          <SettingText label="Default Model" desc="What model new agents use by default" />
          <SettingsSelect
            label="Default Model"
            options={['Redchats Default', 'auto/best-free', 'GPT-5.5 Medium']}
            value={defaultModel}
            onChange={setDefaultModel}
          />
        </SettingRow>
        <SettingRow>
          <SettingText label="New Messages" desc="Choose the default behavior of messages sent while Agent is working" />
          <SettingsSelect
            label="New Messages"
            options={['Queue', 'Steer']}
            value={newMessages}
            onChange={setNewMessages}
          />
        </SettingRow>
        <SettingRow>
          <SettingText label="Manually Sent Messages from Queue" desc="Choose the default behavior of messages sent from the queue" />
          <SettingsSelect
            label="Manually Sent Messages from Queue"
            options={['Interrupt', 'Queue']}
            value={fromQueue}
            onChange={setFromQueue}
          />
        </SettingRow>
        <SettingRow>
          <SettingText
            label="Auto-Approve Mode Transitions"
            desc="Allow agent to switch to modes like Plan or Debug without asking. When off, Redchats asks first, but skips if unanswered within 15 seconds."
          />
          <Toggle label="Auto-Approve Mode Transitions" checked={autoApprove} onChange={setAutoApprove} />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Third-Party Imports">
        <SettingRow>
          <SettingText
            label="Include Third-Party Plugins, Skills, and Other Configs"
            desc="Automatically import agent configs from other tools"
          />
          <Toggle label="Include Third-Party Plugins, Skills, and Other Configs" checked={includeThirdParty} onChange={setIncludeThirdParty} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Import Claude Code Conversations" desc="Sync chats and continue them in Redchats" />
          <Toggle label="Import Claude Code Conversations" checked={importClaude} onChange={setImportClaude} />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Context and Tools">
        <SettingRow>
          <SettingText label="Web Search Tool" desc="Allow Agent to search the web for relevant information" />
          <Toggle label="Web Search Tool" checked={webSearch} onChange={setWebSearch} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Auto-Accept Web Search" desc="Skip approval dialog; Agent may run web searches automatically" />
          <Toggle label="Auto-Accept Web Search" checked={autoAcceptSearch} onChange={setAutoAcceptSearch} />
        </SettingRow>
        <SettingRow>
          <SettingText label="Web Fetch Tool" desc="Allow Agent to fetch content from URLs" />
          <Toggle label="Web Fetch Tool" checked={webFetch} onChange={setWebFetch} />
        </SettingRow>
        <SettingRow>
          <SettingText
            label="Wait for MCP Authentication"
            desc="Wait indefinitely to authenticate when prompted. When off, skip authentication prompts after 30 seconds."
          />
          <Toggle label="Wait for MCP Authentication" checked={waitMcpAuth} onChange={setWaitMcpAuth} />
        </SettingRow>
        <SettingRow>
          <SettingText
            label="Sync Skills for Cloud Agents"
            desc="Redchats syncs your local skills so they can be used with Cloud Agents. Turn this off to disable syncing."
          />
          <Toggle label="Sync Skills for Cloud Agents" checked={syncSkills} onChange={setSyncSkills} />
        </SettingRow>
      </GroupCard>

      <GroupCard label="Execution and Approvals">
        <SettingRow>
          <span className="cm-set-text">
            <span className="cm-set-label">Run Mode</span>
            <span className="cm-set-desc">Choose how Agents run tools like command execution, MCP, and file writes.</span>
            <span className="cm-set-desc">
              Many commands will run automatically inside the sandbox, and a classifier
              will run for the actions that cannot run in the sandbox. Allowlists are still
              respected.
            </span>
            <button
              type="button"
              className="cm-set-link-btn cm-agents-learnmore"
              aria-disabled="true"
              title="Run Mode documentation isn't available in this preview"
              onClick={(event) => event.preventDefault()}
            >
              Learn more
            </button>
          </span>
          <SettingsSelect
            label="Run Mode"
            options={['Auto-Review (with Sandbox)', 'Allowlist', 'Run Everything']}
            value={runMode}
            onChange={setRunMode}
          />
        </SettingRow>
        <SettingRow>
          <SettingText label="Read Access" desc="Control whether agents can read files outside the workspace without approval" />
          <SettingsSelect
            label="Read Access"
            options={['System', 'Ask every time', 'Always allow']}
            value={readAccess}
            onChange={setReadAccess}
          />
        </SettingRow>
        <SettingRow>
          <SettingText label="File-Deletion Protection" desc="Prevent Agent from deleting files automatically" />
          <Toggle label="File-Deletion Protection" checked={deletionProtection} onChange={setDeletionProtection} />
        </SettingRow>
        <SettingRow>
          <SettingText label="External-File Protection" desc="Prevent Agent from creating or modifying files outside of the workspace automatically" />
          <Toggle label="External-File Protection" checked={externalProtection} onChange={setExternalProtection} />
        </SettingRow>
        <SettingRow>
          <span className="cm-set-text" style={{ flex: '1 1 auto' }}>
            <button
              type="button"
              className="cm-set-expand-head"
              aria-expanded={allowlistOpen}
              onClick={() => setAllowlistOpen((v) => !v)}
            >
              <span>Allowlist Options</span>
              <ChevronDown
                size={14}
                aria-hidden="true"
                style={{ transform: allowlistOpen ? 'rotate(180deg)' : undefined }}
              />
            </button>
            <span className="cm-set-desc">
              You can configure Shell, MCP, Fetch, and Read allowlists for Auto mode.
              However, Auto works well without these.
            </span>
            {allowlistOpen ? (
              <span className="cm-set-desc">
                No allowlists are configured in this preview.
              </span>
            ) : null}
          </span>
        </SettingRow>
      </GroupCard>

      <div className="cm-set-group">
        <p className="cm-set-group-label">Computer Use</p>
        <p className="cm-set-desc" style={{ margin: '0 0 8px 2px' }}>
          Always-allowed apps: Redchats can use these in any chat without asking.
          Remove one to be asked again.
        </p>
        <div className="cm-set-card">
          <p className="cm-set-empty-card">
            No always-allowed apps yet. Choose Always Allow when Redchats asks to use an app.
          </p>
        </div>
      </div>

      <GroupCard label="Terminal and Editing">
        <SettingRow>
          <SettingText
            label="Legacy Terminal Tool"
            desc="Use the legacy terminal tool in agent mode, for use on systems with unsupported shell configurations"
          />
          <Toggle label="Legacy Terminal Tool" checked={legacyTerminal} onChange={setLegacyTerminal} />
        </SettingRow>
      </GroupCard>
    </>
  );
}
