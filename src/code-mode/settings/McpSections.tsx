import { Blocks, Plus } from 'lucide-react';
import { Button } from '../ui/index.ts';
import {
  MCP_CONNECTED, MCP_NEEDS_ATTENTION, mcpStatusLabel, type McpFixture,
} from './customizeFixtures.ts';
import './mcp.css';

function McpRow({ mcp }: { mcp: McpFixture }) {
  const dotClass = mcp.status === 'connected'
    ? 'cm-mcp-dot cm-mcp-dot--connected'
    : mcp.status === 'needs-auth'
      ? 'cm-mcp-dot cm-mcp-dot--auth'
      : 'cm-mcp-dot cm-mcp-dot--error';
  return (
    <div className="cm-mcp-row">
      <span className="cm-customize-row-icon cm-mcp-iconwrap" aria-hidden="true">
        <Blocks size={14} />
        <span className={dotClass} aria-hidden="true" />
      </span>
      <span className="cm-customize-row-text">
        <span className="cm-mcp-name-line">
          <span className="cm-customize-row-name">{mcp.name}</span>
          <span className="cm-mcp-kind">{mcp.kind}</span>
        </span>
        <span className="cm-mcp-status">
          {mcpStatusLabel(mcp)}
        </span>
      </span>
      {mcp.signIn ? (
        <Button
          variant="ghost"
          size="sm"
          className="cm-mcp-signin"
          aria-disabled="true"
          title="Sign-in isn't wired in this preview"
          onClick={(event) => event.preventDefault()}
        >
          Sign In
        </Button>
      ) : null}
    </div>
  );
}

/**
 * MCPs tab groups (Cursor screenshot 00_07_29): "Needs Attention"
 * (authentication / error states with status dots) and "Connected"
 * (tools-enabled counts), plus the New MCP Server action row.
 */
export default function McpSections({ query }: { query: string }) {
  const needle = query.trim().toLowerCase();
  const match = (m: McpFixture) => needle === '' || m.name.toLowerCase().includes(needle);
  const attention = MCP_NEEDS_ATTENTION.filter(match);
  const connected = MCP_CONNECTED.filter(match);
  return (
    <>
      <section className="cm-customize-section">
        <div className="cm-customize-grouphead">
          <span>Needs Attention <span className="cm-customize-count">{attention.length}</span></span>
        </div>
        {attention.length > 0 ? (
          <div className="cm-customize-card">
            {attention.map((mcp) => <McpRow key={mcp.name} mcp={mcp} />)}
          </div>
        ) : null}
      </section>
      <section className="cm-customize-section">
        <div className="cm-customize-grouphead">
          <span>Connected <span className="cm-customize-count">{connected.length}</span></span>
        </div>
        {connected.length > 0 ? (
          <div className="cm-customize-card">
            {connected.map((mcp) => <McpRow key={mcp.name} mcp={mcp} />)}
          </div>
        ) : null}
      </section>
      <Button
        variant="ghost"
        className="cm-mcp-new"
        aria-disabled="true"
        title="Adding MCP servers isn't wired in this preview"
        onClick={(event) => event.preventDefault()}
      >
        <span className="cm-customize-row-icon" aria-hidden="true"><Plus size={14} /></span>
        <span className="cm-customize-row-text">
          <span className="cm-customize-row-name">New MCP Server</span>
          <span className="cm-customize-row-desc">Add a Custom MCP Server</span>
        </span>
      </Button>
    </>
  );
}
