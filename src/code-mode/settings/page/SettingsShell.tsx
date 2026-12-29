import { useEffect, useState } from 'react';
import {
  ArrowLeft, AudioLines, Contrast,
  CreditCard, Database, Filter, FlaskConical, GitBranch, Globe,
  Package, Search, Settings as SettingsIcon,
} from 'lucide-react';
import { Input } from '../../ui/index.ts';
import { userInitials } from '../../sidebar/model.ts';
import { isTauriEnvironment } from '../../app/tauriEnv.ts';
import {
  filterSettingsNav, settingsTitle, SETTINGS_NAV,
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
import { GroupCard, SettingRow, SettingText, SettingsSelect, Toggle } from './controls.tsx';
import { useStoredSetting, browserSettingStorage, readSetting } from './storedSetting.ts';
import './settingsPage.css';

const NAV_ICONS: Record<string, typeof SettingsIcon> = {
  general: SettingsIcon,
  appearance: Contrast,
  'plan-usage': CreditCard,
  agents: Filter,
  models: Package,
  voice: AudioLines,
  'source-control': GitBranch,
  'browser-network': Globe,
  'code-intelligence': Database,
  beta: FlaskConical,
};

const sectionNames = SETTINGS_NAV.map((entry) => entry.label);

function GeneralSection() {
  const [modifier, setModifier] = useStoredSetting('general.modifierToSend', false);
  const [start, setStart] = useStoredSetting('general.firstSection', 'Appearance');
  return (
    <>
      <GroupCard label="Composer">
        <SettingRow>
          <SettingText label="Enter inserts a new line"
            desc="Use Ctrl or Command with Enter to send. During a task, the same shortcut queues your message." />
          <Toggle label="Enter inserts a new line" checked={modifier === true} onChange={setModifier} />
        </SettingRow>
      </GroupCard>
      <GroupCard label="Navigation">
        <SettingRow>
          <SettingText label="Open settings to" desc="Choose the first section you see when opening settings." />
          <SettingsSelect label="First settings section" options={sectionNames}
            value={sectionNames.includes(start) ? start : 'Appearance'} onChange={setStart} />
        </SettingRow>
      </GroupCard>
    </>
  );
}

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
    default: return <GeneralSection />;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sessionUserLabel(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  const inner = isRecord(payload.session) ? payload.session : payload;
  if (!isRecord(inner.user)) return null;
  const { name, email } = inner.user;
  if (typeof name === 'string' && name.trim() !== '') return name.trim();
  if (typeof email === 'string' && email.trim() !== '') return email.trim();
  return null;
}

export function sessionUserLabelForTest(payload: unknown): string | null {
  return sessionUserLabel(payload);
}

/** Real signed-in user label from `GET /api/session` via the Rust proxy. */
export function useSessionUserLabel(): string {
  const [label, setLabel] = useState('Account');

  useEffect(() => {
    if (!isTauriEnvironment()) return;
    let cancelled = false;
    void (async (): Promise<void> => {
      try {
        const { request } = await import('../../../runtime/request.ts');
        const response = await request('/api/session');
        if (cancelled || !response.ok) return;
        const payload: unknown = await response.json().catch(() => null);
        const next = sessionUserLabel(payload);
        if (!cancelled && next) setLabel(next);
      } catch { /* keep neutral "Account" */ }
    })();
    return () => { cancelled = true; };
  }, []);

  return label;
}

/**
 * Full-surface Settings (screenshots 00_13_24+): the sidebar column is
 * replaced by the settings rail (Back, search, section nav, user
 * chip), and the main column shows the selected section.
 */
export default function SettingsShell({
  onBack, userName,
}: {
  onBack(): void;
  userName?: string;
}) {
  const sessionLabel = useSessionUserLabel();
  const displayName = userName?.trim() ? userName : sessionLabel;
  const [section, setSection] = useState(() => {
    const preference = readSetting(browserSettingStorage(), 'general.firstSection', 'Appearance');
    return SETTINGS_NAV.find((entry) => entry.label === preference)?.id ?? 'appearance';
  });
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
            const active = item.id === section;
            return (
              <button
                key={item.id}
                type="button"
                className={`cm-settings-nav-item${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => setSection(item.id)}
              >
                <Icon size={15} aria-hidden="true" />
                <span style={{ flex: 1 }}>{item.label}</span>
              </button>
            );
          })}
          {items.length === 0 ? (
            <p className="cm-customize-empty">No matching settings.</p>
          ) : null}
        </nav>
        <div className="cm-settings-nav-bottom">
          <div className="cm-user-chip">
            <span className="cm-user-avatar" aria-hidden="true">{userInitials(displayName)}</span>
            <span className="cm-user-name" title={displayName}>{displayName}</span>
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
