import { useState } from 'react';
import {
  BadgeCheck, Blocks, Briefcase, Check, Copy, Tag, Zap,
} from 'lucide-react';
import { Button } from '../../ui/index.ts';
import type { MarketplacePlugin } from './marketplaceData.ts';

export interface MarketplaceDetailProps {
  plugin: MarketplacePlugin;
  onBack(): void;
  onInstall?: (plugin: MarketplacePlugin) => void;
}

const SKILLS_SHOWN = 5;

/**
 * Marketplace plugin detail: breadcrumb back to the catalogue, Local
 * badge (the host has no install path), publisher/path meta, and the
 * item's MCP/skill contents. Path copying uses the webview clipboard
 * when the host provides a real path.
 */
export default function MarketplaceDetail({ plugin, onBack, onInstall }: MarketplaceDetailProps) {
  const [skillsExpanded, setSkillsExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const detail = plugin.detail;
  const skills = detail?.skills ?? [];
  const shownSkills = skillsExpanded ? skills : skills.slice(0, SKILLS_SHOWN);
  const skillsRemaining = (detail?.skillsTotal ?? skills.length) - shownSkills.length;

  const copyPath = () => {
    if (!plugin.path) return;
    void navigator.clipboard?.writeText(plugin.path).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  return (
    <div className="cm-mp-detail">
      <nav className="cm-plugin-crumbs" aria-label="Breadcrumb">
        <button type="button" className="cm-plugin-crumb" onClick={onBack}>
          Marketplace
        </button>
        <span aria-hidden="true">›</span>
        <span className="cm-plugin-crumb-current">{plugin.name}</span>
      </nav>

      <div className="cm-plugin-head">
        <span
          className="cm-mp-tile cm-mp-tile--lg"
          style={{ background: plugin.hue }}
          aria-hidden="true"
        >
          {plugin.name.charAt(0)}
        </span>
        <h2 className="cm-plugin-name">{plugin.name}</h2>
        {plugin.installed ? (
          <span className="cm-mp-added">Installed</span>
        ) : onInstall && plugin.installMarketplacePath ? (
          <button type="button" className="cm-mp-add-btn" onClick={() => onInstall(plugin)}>
            Add
          </button>
        ) : (
          <span className="cm-mp-added">Local</span>
        )}
      </div>

      <p className="cm-plugin-desc">{detail?.description ?? plugin.description}</p>
      <p className="cm-plugin-meta">
        <Briefcase size={13} aria-hidden="true" />
        <span>{plugin.publisher}</span>
        {plugin.verified ? (
          <>
            <BadgeCheck size={13} aria-hidden="true" />
            <span>Verified by Redchats</span>
          </>
        ) : null}
      </p>
      {plugin.path ? (
        <p className="cm-plugin-meta">
          <Tag size={13} aria-hidden="true" />
          <span>{plugin.path}</span>
          <Button variant="ghost" size="sm" onClick={copyPath}>
            {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
            {copied ? 'Copied' : 'Copy path'}
          </Button>
        </p>
      ) : null}

      {detail && detail.mcps.length > 0 ? (
        <>
          <p className="cm-plugin-section-label">MCPs <span>{detail.mcps.length}</span></p>
          <ul className="cm-plugin-commands">
            {detail.mcps.map((mcp) => (
              <li key={mcp} className="cm-plugin-command">
                <Blocks size={15} aria-hidden="true" />
                <span className="cm-plugin-command-name">{mcp}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {detail && skills.length > 0 ? (
        <>
          <p className="cm-plugin-section-label">Skills <span>{detail.skillsTotal}</span></p>
          <div className="cm-customize-card">
            {shownSkills.map((skill) => (
              <div key={skill.name} className="cm-mp-detail-row">
                <Zap size={15} aria-hidden="true" />
                <span className="cm-customize-row-text">
                  <span className="cm-customize-row-name">{skill.name}</span>
                  <span className="cm-customize-row-desc">{skill.description}</span>
                </span>
              </div>
            ))}
          </div>
          {skillsRemaining > 0 && !skillsExpanded ? (
            <button
              type="button"
              className="cm-customize-showmore"
              onClick={() => setSkillsExpanded(true)}
            >
              View {skillsRemaining} More
            </button>
          ) : null}
          {skillsExpanded ? (
            <p className="cm-mp-added-note">
              <Check size={13} aria-hidden="true" />
              Showing all discovered skills for this item.
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
