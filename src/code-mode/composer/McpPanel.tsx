import { useState } from 'react';
import { ArrowLeft, ArrowUpRight, Blocks, Search } from 'lucide-react';
import type { McpServerDescriptor } from '../bridge/shapes/extensions.ts';
import { mcpServerLabel } from '../settings/McpSections.tsx';
import { useProjectContext } from '../settings/useProjectContext.ts';
import { isTauriAvailable } from '../panes/browserPreview.ts';
import './modePanel.css';

interface McpFixtureRow {
  id: string;
  name: string;
  initiallyOn?: boolean;
}

/**
 * Browser-preview fixture rows ONLY (outside Tauri). Inside Tauri the
 * panel lists the real servers from `code_project_context`
 * (.cursor/mcp.json descriptors): names only, no auth/error claims and
 * no enable toggles, because the host exposes no MCP sign-in, output,
 * or enable/disable command — those Cursor affordances do not render.
 */
const MCP_FIXTURE_ROWS: McpFixtureRow[] = [
  { id: 'origin', name: 'Origin', initiallyOn: true },
  { id: 'subscriptions', name: 'Redchats Subscriptions', initiallyOn: true },
  { id: 'context7', name: 'Context7' },
  { id: 'playwright', name: 'Playwright', initiallyOn: true },
  { id: 'telegram', name: 'Telegram' },
  { id: 'chrome-devtools', name: 'Chrome Devtools', initiallyOn: true },
];

export interface McpPanelProps {
  /** Back arrow returns to the mode panel. */
  onBack(): void;
  /** Manage opens the Customize MCPs view when wired by the host. */
  onManage?: () => void;
  /** Real servers when the host already fetched them; absent = fetch in Tauri. */
  servers?: McpServerDescriptor[];
}

/**
 * MCP server panel opened from the mode panel's MCP row: searchable
 * real server rows in Tauri; preview fixture rows (local toggles)
 * outside it. Manage renders only when the host wires it.
 */
export default function McpPanel({ onBack, onManage, servers }: McpPanelProps) {
  const [query, setQuery] = useState('');
  const [enabled, setEnabled] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      MCP_FIXTURE_ROWS.map((row) => [row.id, row.initiallyOn ?? false]),
    ),
  );
  const live = isTauriAvailable();
  const contextState = useProjectContext();
  const realServers: McpServerDescriptor[] | null = servers
    ?? (live && contextState.status === 'ready' ? contextState.context.mcpServers : null);
  const needle = query.trim().toLowerCase();
  const fixtureRows = MCP_FIXTURE_ROWS.filter(
    (row) => needle === '' || row.name.toLowerCase().includes(needle),
  );
  const realRows = (realServers ?? []).filter(
    (server) => needle === '' || server.name.toLowerCase().includes(needle),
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
        {onManage ? (
          <button
            type="button"
            className="cm-mcp-manage"
            title="Manage MCP servers in Customize"
            onClick={onManage}
          >
            Manage
            <ArrowUpRight size={13} aria-hidden />
          </button>
        ) : null}
      </div>
      {live && servers === undefined && contextState.status === 'loading' ? (
        <div className="cm-menu-group-label" role="status">Loading MCP servers…</div>
      ) : live && servers === undefined && contextState.status === 'error' ? (
        <div className="cm-menu-group-label" role="alert">
          Couldn’t load MCP servers: {contextState.error}
        </div>
      ) : realServers !== null ? (
        <>
          {realRows.map((server) => (
            <div key={server.id} className="cm-menu-row cm-mcp-row-flex" role="menuitem">
              <Blocks size={14} className="cm-mode-icon--muted" aria-hidden />
              <span className="cm-mode-row-label">{server.name}</span>
              <span className="cm-menu-fact">{mcpServerLabel(server)}</span>
            </div>
          ))}
          {realRows.length === 0 ? (
            <div className="cm-menu-group-label">
              {realServers.length === 0
                ? 'No MCP servers were discovered in .cursor/mcp.json for this project.'
                : `No MCP servers match “${query}”`}
            </div>
          ) : null}
        </>
      ) : (
        <>
          {fixtureRows.map((row) => (
            <div key={row.id} className="cm-menu-row cm-mcp-row-flex" role="menuitem">
              <Blocks size={14} className="cm-mode-icon--muted" aria-hidden />
              <span className="cm-mode-row-label">{row.name}</span>
              <span className="cm-mcp-row-actions">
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
              </span>
            </div>
          ))}
          {fixtureRows.length === 0 ? (
            <div className="cm-menu-group-label">No MCP servers match “{query}”</div>
          ) : null}
        </>
      )}
    </div>
  );
}
