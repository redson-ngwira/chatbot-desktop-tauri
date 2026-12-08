import { useState } from 'react';
import {
  ArrowLeft, ArrowUpRight, AudioLines, CircleDashed, CloudUpload, Contrast,
  CreditCard, Database, FileText, Filter, FlaskConical, Github, GitBranch, Globe,
  Package, Search, Settings as SettingsIcon,
} from 'lucide-react';
import { Button, Input } from '../../ui/index.ts';
import { userInitials } from '../../sidebar/model.ts';
import {
  filterSettingsNav, settingsTitle,
} from './controlsLogic.ts';
import AppearanceSection from './sections/AppearanceSection.tsx';
import AgentsSection from './sections/AgentsSection.tsx';
import ModelsSection from './sections/ModelsSection.tsx';
import VoiceSection from './sections/VoiceSection.tsx';
import SourceControlSection from './sections/SourceControlSection.tsx';
import BrowserSection from './sections/BrowserSection.tsx';
import CodeIntelligenceSection from './sections/CodeIntelligenceSection.tsx';
import BetaSection from './sections/BetaSection.tsx';
import PlanUsageSection from './sections/PlanUsageSection.tsx';
import EmptySection from './sections/EmptySection.tsx';
import './settingsPage.css';

const NAV_ICONS: Record<string, typeof SettingsIcon> = {
  general: SettingsIcon,
  appearance: Contrast,
  'plan-usage': CreditCard,
  agents: Filter,
  'cloud-agents': CloudUpload,
  models: Package,
  voice: AudioLines,
  'source-control': GitBranch,
  'browser-network': Globe,
  'code-intelligence': Database,
  beta: FlaskConical,
  docs: FileText,
};

function SectionContent({ id }: { id: string }) {
  switch (id) {
    case 'appearance': return <AppearanceSection />;
    case 'plan-usage': return <PlanUsageSection />;
    case 'agents': return <AgentsSection />;
    case 'models': return <ModelsSection />;
    case 'voice': return <VoiceSection />;
    case 'source-control': return <SourceControlSection />;
    case 'browser-network': return <BrowserSection />;
    case 'code-intelligence': return <CodeIntelligenceSection />;
    case 'beta': return <BetaSection />;
    default: return <EmptySection label={settingsTitle(id)} />;
  }
}

/**
 * Full-surface Settings (screenshots 00_13_24+): the sidebar column is
 * replaced by the settings rail (Back, search, section nav, promo +
 * user chip), and the main column shows the selected section.
 */
export default function SettingsShell({
  onBack, userName = 'tipeze ndalama3',
}: {
  onBack(): void;
  userName?: string;
}) {
  const [section, setSection] = useState('appearance');
  const [query, setQuery] = useState('');
  const items = filterSettingsNav(query);

  return (
    <div className="cm-settings-shell">
      <aside className="cm-settings-nav" aria-label="Settings">
        <button type="button" className="cm-settings-back" onClick={onBack}>
          <ArrowLeft size={15} aria-hidden="true" />
          Back
        </button>
        <div className="cm-settings-search">
          <Search size={14} className="cm-settings-search-icon" aria-hidden="true" />
          <Input
            inputSize="sm"
            value={query}
            aria-label="Search Settings"
            placeholder="Search Settings"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <nav className="cm-settings-nav-list" aria-label="Settings sections">
          {items.map((item) => {
            const Icon = NAV_ICONS[item.id] ?? SettingsIcon;
            const active = item.id === section && !item.external;
            return (
              <button
                key={item.id}
                type="button"
                className={`cm-settings-nav-item${active ? ' is-active' : ''}${item.external ? ' is-external' : ''}`}
                aria-current={active ? 'page' : undefined}
                aria-disabled={item.external || undefined}
                title={item.external ? 'Opens outside the app (not available in this preview)' : undefined}
                onClick={() => {
                  if (!item.external) setSection(item.id);
                }}
              >
                <Icon size={15} aria-hidden="true" />
                <span style={{ flex: 1 }}>{item.label}</span>
                {item.external ? (
                  <ArrowUpRight size={12} className="cm-settings-nav-ext" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
          {items.length === 0 ? (
            <p className="cm-customize-empty">No matching settings.</p>
          ) : null}
        </nav>
        <div className="cm-settings-nav-bottom">
          <div className="cm-getting-started">
            <div className="cm-gs-head">
              <span className="cm-gs-title">Getting Started</span>
              <span className="cm-gs-progress">
                1/3
                <CircleDashed size={13} className="cm-gs-ring" aria-hidden="true" />
              </span>
            </div>
            <Button
              variant="secondary"
              className="cm-gs-btn"
              aria-disabled="true"
              title="GitHub connection isn't available in this preview"
              onClick={(event) => event.preventDefault()}
            >
              <Github size={13} aria-hidden="true" />
              Connect GitHub
            </Button>
          </div>
          <div className="cm-user-chip">
            <span className="cm-user-avatar" aria-hidden="true">{userInitials(userName)}</span>
            <span className="cm-user-name" title={userName}>{userName}</span>
            <span
              aria-hidden="true"
              style={{ display: 'inline-flex', color: 'var(--cm-faint)' }}
            >
              <SettingsIcon size={15} />
            </span>
          </div>
        </div>
      </aside>

      <main className="cm-settings-main" aria-label={settingsTitle(section)}>
        <div className="cm-settings-content">
          <h1 className="cm-settings-title">{settingsTitle(section)}</h1>
          <SectionContent id={section} />
        </div>
      </main>
    </div>
  );
}
