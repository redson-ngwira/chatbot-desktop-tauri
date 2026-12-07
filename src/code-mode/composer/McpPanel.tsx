import { useState } from 'react';
import { ArrowLeft, ArrowUpRight, Blocks, Info, Search } from 'lucide-react';
import './modePanel.css';

interface McpRow {
  id: string;
  name: string;
  /** Shown muted/red beside the name (authentication / error states). */
  status?: string;
  statusKind?: 'auth' | 'error';
  initiallyOn?: boolean;
  signIn?: boolean;
  showOutput?: boolean;
}

/** MCP rows from screenshot 00_43_50 (names adapted to Redchats). */
const MCP_ROWS: McpRow[] = [
  { id: 'origin', name: 'Origin', initiallyOn: true },
  { id: 'subscriptions', name: 'Redchats Subscriptions', initiallyOn: true },
  { id: 'context7', name: 'Context7', status: 'Needs Authentication', statusKind: 'auth', signIn: true },
  { id: 'playwright', name: 'Playwright', initiallyOn: true },
  { id: 'telegram', name: 'Telegram', status: 'Error', statusKind: 'error', showOutput: true },
  { id: 'chrome-devtools', name: 'Chrome Devtools', initiallyOn: true },
];

export interface McpPanelProps {
  /** Back arrow returns to the mode panel. */
  onBack(): void;
  /** Manage opens the Customize MCPs view when wired by the host. */
  onManage?: () => void;
}

/**
 * MCP server panel opened from the mode panel's MCP row
 * (screenshot 00_43_50): searchable server rows with enable toggles,
 * Sign In for auth-needed servers, and Show Output for errored ones.
 * Toggles are preview-local state.
 */
export default function McpPanel({ onBack, onManage }: McpPanelProps) {
  const [query, setQuery] = useState('');
  const [enabled, setEnabled] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      MCP_ROWS.map((row) => [row.id, row.initiallyOn ?? false]),
    ),
  );
  const needle = query.trim().toLowerCase();
  const rows = MCP_ROWS.filter(
    (row) => needle === '' || row.name.toLowerCase().includes(needle),
  );

  return (
    <div className="cm-menu cm-menu--wide" data-align="left" role="menu" aria-label="MCP servers">
      <div className="cm-mcp-head">
        <button
          type="button"
          className="cm-mcp-back"
          aria-label="Back to modes"
          onClick={onBack}
        >
          <ArrowLeft size={15} aria-hidden />
        </button>
        <label className="cm-menu-search cm-mcp-search">
          <Search size={14} aria-hidden />
          <input
            aria-label="Search MCPs"
            placeholder="Search MCPs…"
            value={query}
            autoFocus
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="cm-mcp-manage"
          aria-disabled={!onManage || undefined}
          title={onManage ? 'Manage MCP servers in Customize' : "MCP management isn't available in this preview"}
          onClick={() => onManage?.()}
        >
          Manage
          <ArrowUpRight size={13} aria-hidden />
        </button>
      </div>
      {rows.map((row) => (
        <div key={row.id} className="cm-menu-row cm-mcp-row-flex" role="menuitem">
          <Blocks size={14} className="cm-mode-icon--muted" aria-hidden />
          <span className="cm-mode-row-label">{row.name}</span>
          {row.status ? (
            <span
              className={`cm-mcp-status cm-mcp-status--${row.statusKind ?? 'auth'}`}
            >
              {row.status}
            </span>
          ) : null}
          <span className="cm-mcp-row-actions">
            {row.signIn ? (
              <button
                type="button"
                className="cm-mcp-link"
                aria-disabled="true"
                title="Sign-in isn't wired in this preview"
                onClick={(event) => event.preventDefault()}
              >
                Sign In
              </button>
            ) : null}
            {row.showOutput ? (
              <button
                type="button"
                className="cm-mcp-link"
                aria-disabled="true"
                title="Server output isn't available in this preview"
                onClick={(event) => event.preventDefault()}
              >
                Show Output
              </button>
            ) : null}
            {!row.signIn && !row.showOutput ? (
              <>
                <button
                  type="button"
                  className="cm-mcp-info"
                  aria-label={`About ${row.name} (not available in this preview)`}
                  aria-disabled="true"
                  title="Server details aren't available in this preview"
                  onClick={(event) => event.preventDefault()}
                >
                  <Info size={14} aria-hidden />
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(enabled[row.id])}
                  aria-label={row.name}
                  className={`cm-mcp-toggle${enabled[row.id] ? ' is-on' : ''}`}
                  onClick={() =>
                    setEnabled((prev) => ({ ...prev, [row.id]: !prev[row.id] }))}
                >
                  <span className="cm-mcp-toggle-knob" aria-hidden="true" />
                </button>
              </>
            ) : (
              <Info size={14} className="cm-mode-icon--muted" aria-hidden />
            )}
          </span>
        </div>
      ))}
      {rows.length === 0 ? (
        <div className="cm-menu-group-label">No MCP servers match “{query}”</div>
      ) : null}
    </div>
  );
}
