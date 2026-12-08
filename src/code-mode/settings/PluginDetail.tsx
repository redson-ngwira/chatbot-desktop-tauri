import { Briefcase, ChevronDown, ChevronRight, Command, Package, Tag } from 'lucide-react';
import { Button } from '../ui/index.ts';
import type { PluginDetailFixture } from './customizeFixtures.ts';
import './plugin-detail.css';

export interface PluginDetailProps {
  name: string;
  detail: PluginDetailFixture;
  onBack(): void;
}

/**
 * Plugin detail page (Cursor screenshot 00_07_00): breadcrumb back to
 * the Customize list, Imported chip, Uninstall / Private / Try in Chat
 * actions (visual-only in this preview wave — each says so on hover),
 * publisher/version meta, and the plugin's command list.
 */
export default function PluginDetail({ name, detail, onBack }: PluginDetailProps) {
  return (
    <div className="cm-plugin-detail">
      <nav className="cm-plugin-crumbs" aria-label="Breadcrumb">
        <button type="button" className="cm-plugin-crumb" onClick={onBack}>
          Customize
        </button>
        <ChevronRight size={13} aria-hidden="true" />
        <span className="cm-plugin-crumb-current">{name}</span>
      </nav>

      <div className="cm-plugin-head">
        <span className="cm-plugin-icon" aria-hidden="true">
          <Package size={17} />
        </span>
        <h2 className="cm-plugin-name">{name}</h2>
        {detail.imported ? <span className="cm-plugin-imported">Imported</span> : null}
        <span className="cm-plugin-actions">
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
            variant="secondary"
            size="sm"
            aria-disabled="true"
            title="Try in Chat isn't wired in this preview"
            onClick={(event) => event.preventDefault()}
          >
            Try in Chat
          </Button>
        </span>
      </div>

      <p className="cm-plugin-desc">{detail.description}</p>
      <p className="cm-plugin-meta">
        <Briefcase size={13} aria-hidden="true" />
        <span>{detail.publisher}</span>
        <Tag size={13} aria-hidden="true" />
        <span>{detail.version}</span>
      </p>

      {detail.commands.length > 0 ? (
        <>
          <p className="cm-plugin-section-label">Commands <span>{detail.commands.length}</span></p>
          <ul className="cm-plugin-commands">
            {detail.commands.map((command) => (
              <li key={command.name} className="cm-plugin-command">
                <Command size={15} aria-hidden="true" />
                <span className="cm-plugin-command-text">
                  <span className="cm-plugin-command-name">{command.name}</span>
                  <span className="cm-plugin-command-desc">{command.description}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
