import { Briefcase, ChevronRight, Command, Package, Tag } from 'lucide-react';
import type { PluginDetailFixture } from './customizeFixtures.ts';
import './plugin-detail.css';

export interface PluginDetailProps {
  name: string;
  detail: PluginDetailFixture;
  onBack(): void;
}

/**
 * Plugin detail page: breadcrumb back to the Customize list, Local
 * badge (the host has no plugin install/uninstall path, so no fake
 * actions are offered), publisher/version/path meta, and commands.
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
        <span className="cm-plugin-imported">Local</span>
      </div>

      <p className="cm-plugin-desc">{detail.description}</p>
      <p className="cm-plugin-meta">
        <Briefcase size={13} aria-hidden="true" />
        <span>{detail.publisher}</span>
        <Tag size={13} aria-hidden="true" />
        <span>{detail.version}</span>
        {detail.path ? (
          <>
            <Tag size={13} aria-hidden="true" />
            <span>{detail.path}</span>
          </>
        ) : null}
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
