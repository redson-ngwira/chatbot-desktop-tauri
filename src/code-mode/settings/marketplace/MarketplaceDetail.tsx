import { useState } from 'react';
import {
  BadgeCheck, Blocks, Briefcase, Check, ChevronDown, ChevronRight, Zap,
} from 'lucide-react';
import { Button } from '../../ui/index.ts';
import type { MarketplacePlugin } from './marketplaceData.ts';

export interface MarketplaceDetailProps {
  plugin: MarketplacePlugin;
  added: boolean;
  onBack(): void;
  onAdd(): void;
}

const SKILLS_SHOWN = 5;

/**
 * Marketplace plugin detail (screenshot 00_16_17): breadcrumb back to
 * the catalogue, Add-to-Redchats action (which flips to
 * Uninstall/Private/Try in Chat once installed), publisher meta, and
 * the plugin's MCP/skill contents with a View-more tail.
 */
export default function MarketplaceDetail({
  plugin, added, onBack, onAdd,
}: MarketplaceDetailProps) {
  const [skillsExpanded, setSkillsExpanded] = useState(false);
  const detail = plugin.detail;
  const skills = detail?.skills ?? [];
  const shownSkills = skillsExpanded ? skills : skills.slice(0, SKILLS_SHOWN);
  const skillsRemaining = (detail?.skillsTotal ?? skills.length) - shownSkills.length;

  return (
    <div className="cm-mp-detail">
      <nav className="cm-plugin-crumbs" aria-label="Breadcrumb">
        <button type="button" className="cm-plugin-crumb" onClick={onBack}>
          Marketplace
        </button>
        <ChevronRight size={13} aria-hidden="true" />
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
        <span className="cm-plugin-actions">
          {added ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                aria-disabled="true"
                title="Uninstall isn't available in this preview"
                onClick={(event) => event.preventDefault()}
              >
                Uninstall
              </Button>
              <Button
                variant="outline"
                size="sm"
                aria-disabled="true"
                title="Visibility switching isn't available in this preview"
                onClick={(event) => event.preventDefault()}
              >
                Private
                <ChevronDown size={13} aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                aria-disabled="true"
                title="Try in Chat isn't wired in this preview"
                onClick={(event) => event.preventDefault()}
              >
                Try in Chat
              </Button>
            </>
          ) : (
            <Button size="sm" className="cm-mp-add-primary" onClick={onAdd}>
              Add to Redchats
            </Button>
          )}
        </span>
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

      {detail && detail.mcps.length > 0 ? (
        <>
          <p className="cm-plugin-section-label">MCPs {detail.mcps.length}</p>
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
          <p className="cm-plugin-section-label">Skills {detail.skillsTotal}</p>
          <div className="cm-customize-card">
            {shownSkills.map((skill) => (
              <div key={skill.name} className="cm-customize-row">
                <span className="cm-customize-row-icon" aria-hidden="true">
                  <Zap size={14} />
                </span>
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
              Showing all preview rows for this plugin.
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
