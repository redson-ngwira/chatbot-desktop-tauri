import { useState } from 'react';
import { Blocks, Plus } from 'lucide-react';
import { Button } from '../ui/index.ts';
import type { McpServerDescriptor } from '../bridge/shapes/extensions.ts';
import { agentCurrentDir } from '../bridge/ports/preview.ts';
import { agentOpenInEditor } from '../bridge/ports/ide.ts';
import { isTauriAvailable } from '../panes/browserPreview.ts';
import './mcp.css';

/**
 * Real MCP server label from the host descriptor. The DTO carries
 * names only (generation/tools are empty until a generation commits),
 * so no connection/auth status is claimed — and there is no host
 * sign-in path, so no Sign In action is offered.
 */
export function mcpServerLabel(server: McpServerDescriptor): string {
  return server.tools.length > 0
    ? `${server.tools.length} tools advertised`
    : 'Configured in .cursor/mcp.json';
}

export default function McpSections({
  servers,
  query,
}: {
  servers: McpServerDescriptor[];
  query: string;
}) {
  // Transient action state only (no user preference here): it is
  // deliberately not persisted — an "Opened…" line or an error from a
  // previous launch must not be replayed on the next mount.
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const needle = query.trim().toLowerCase();
  const shown = servers.filter(
    (server) => needle === '' || server.name.toLowerCase().includes(needle),
  );

  // Real action: open the project's .cursor/mcp.json in the user's
  // editor via the host handoff (`agent_current_dir` +
  // `agent_open_in_editor`, which accepts file paths). A missing file
  // or failed launch surfaces the host's own error — never fake success.
  const openMcpJson = (): void => {
    setBusy(true);
    setError(null);
    setOpened(null);
    void (async (): Promise<void> => {
      const root = await agentCurrentDir();
      const path = `${root.replace(/[/\\]+$/, '')}/.cursor/mcp.json`;
      const program = await agentOpenInEditor(path);
      setOpened(`Opened ${path} in ${program}`);
    })().then(
      () => setBusy(false),
      (err: unknown) => {
        setBusy(false);
        setError(err instanceof Error ? err.message : String(err));
      },
    );
  };

  return (
    <>
      <section className="cm-customize-section">
        <div className="cm-customize-grouphead">
          <span>MCP Servers <span className="cm-customize-count">{shown.length}</span></span>
        </div>
        {shown.length > 0 ? (
          <div className="cm-customize-card">
            {shown.map((server) => (
              <div key={server.id} className="cm-mcp-row">
                <span className="cm-customize-row-icon cm-mcp-iconwrap" aria-hidden="true">
                  <Blocks size={14} />
                </span>
                <span className="cm-customize-row-text">
                  <span className="cm-mcp-name-line">
                    <span className="cm-customize-row-name">{server.name}</span>
                    <span className="cm-mcp-kind">Local</span>
                  </span>
                  <span className="cm-mcp-status">{mcpServerLabel(server)}</span>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="cm-customize-empty">
            {servers.length === 0
              ? 'No MCP servers were discovered in .cursor/mcp.json for this project.'
              : 'No matching MCP servers.'}
          </p>
        )}
      </section>
      {isTauriAvailable() ? (
        <>
          <Button
            variant="ghost"
            className="cm-mcp-new"
            disabled={busy}
            onClick={openMcpJson}
          >
            <span className="cm-customize-row-icon" aria-hidden="true"><Plus size={14} /></span>
            <span className="cm-customize-row-text">
              <span className="cm-customize-row-name">Open .cursor/mcp.json</span>
              <span className="cm-customize-row-desc">Edit it in your editor to add a Custom MCP Server</span>
            </span>
          </Button>
          {busy ? <p className="cm-customize-empty" role="status">Opening…</p> : null}
          {opened !== null ? <p className="cm-customize-empty" role="status">{opened}</p> : null}
          {error !== null ? (
            <p className="cm-customize-empty" role="alert">Couldn’t open .cursor/mcp.json: {error}</p>
          ) : null}
        </>
      ) : null}
    </>
  );
}
