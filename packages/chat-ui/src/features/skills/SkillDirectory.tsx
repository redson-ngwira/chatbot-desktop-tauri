import { useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  MessageSquare,
  PenLine,
  Plus,
  Search,
  Upload,
  WandSparkles,
} from 'lucide-react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import type { SkillsState, SkillSummary, SkillTemplate } from './state';
import { skillCommandName } from '../chat/composer/commands/parser';
export default function SkillDirectory({
  state,
  templates,
  templatesError,
  templatesLoading,
  onTemplatesRetry,
  onEdit,
  onNew,
  onImport,
  onCreateWithChat,
  onTemplate,
  onCreator,
  busy,
  picking,
}: {
  state: SkillsState;
  templates: SkillTemplate[];
  templatesError: string;
  templatesLoading: boolean;
  onTemplatesRetry: () => void;
  onEdit: (id: string) => void;
  onNew: () => void;
  onImport: () => void;
  onCreateWithChat: () => void;
  onTemplate: (v: SkillTemplate) => void;
  onCreator: (v: SkillSummary) => void;
  busy: boolean;
  picking: boolean;
}) {
  const [filter, setFilter] = useState<'all' | 'automatic' | 'manual' | 'disabled'>('all');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'personal' | 'templates'>('personal');
  const needle = query.trim().replace(/^\//, '').toLocaleLowerCase();
  const matches = (v: { name: string; description: string; slug: string }) =>
    `${v.name} ${v.description} ${v.slug} ${skillCommandName(v.slug)}`
      .toLocaleLowerCase()
      .includes(needle);
  const personal = state.items
    .filter(matches)
    .filter(
      (v) =>
        filter === 'all' ||
        (filter === 'disabled'
          ? !v.enabled
          : v.enabled && (filter === 'automatic' ? v.automatic : !v.automatic)),
    );
  function toggle(v: SkillSummary) {
    const selected = state.selected.some((s) => s.id === v.id);
    state.select(selected ? state.selected.filter((s) => s.id !== v.id) : [...state.selected, v]);
  }
  return (
    <>
      <div className="skill-toolbar">
        <div className="skill-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search skills"
            placeholder="Search skills"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Menu.Root>
          <Menu.Trigger className="primary-button" disabled={busy || state.items.length >= 100}>
            <Plus size={16} aria-hidden="true" />
            Create skill
            <ChevronDown size={14} aria-hidden="true" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content
              className="workspace-menu"
              align="end"
              sideOffset={6}
              collisionPadding={12}
            >
              <Menu.Item className="workspace-menu-item" onSelect={onCreateWithChat}>
                <MessageSquare size={16} aria-hidden="true" /> Create with chat
              </Menu.Item>
              <Menu.Item className="workspace-menu-item" onSelect={onNew}>
                <PenLine size={16} aria-hidden="true" /> Write instructions
              </Menu.Item>
              <Menu.Item className="workspace-menu-item" onSelect={onImport}>
                <Upload size={16} aria-hidden="true" /> Upload a skill
              </Menu.Item>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      </div>
      <nav className="skill-tabs" aria-label="Skill catalogs">
        <button
          aria-current={tab === 'personal' ? 'page' : undefined}
          onClick={() => setTab('personal')}
        >
          Your skills
        </button>
        <button
          aria-current={tab === 'templates' ? 'page' : undefined}
          onClick={() => setTab('templates')}
        >
          Templates
        </button>
      </nav>
      <p className="field-help">
        {picking
          ? 'Select up to three skills for your next response.'
          : 'Reusable workflows with instructions, references and templates.'}{' '}
        {state.selected.length > 0 ? `${state.selected.length} selected.` : ''}
      </p>
      {tab === 'personal' && (
        <div className="skill-library-filters">
          <label>
            Show{' '}
            <select
              aria-label="Filter skills"
              value={filter}
              onChange={(e) => setFilter(e.target.value as typeof filter)}
            >
              <option value="all">All skills</option>
              <option value="automatic">Automatic</option>
              <option value="manual">Manual only</option>
              <option value="disabled">Disabled</option>
            </select>
          </label>
          <span>{personal.length} skills</span>
        </div>
      )}
      {tab === 'personal' && state.error && (
        <p role="alert" className="form-error">
          {state.error} <button onClick={state.reload}>Retry</button>
        </p>
      )}
      {tab === 'personal' ? (
        <>
          {state.loading && !state.items.length && <p role="status">Loading skills…</p>}
          {!state.loading && !state.error && !personal.length && (
            <div className="skills-empty">
              <BookOpen size={32} />
              <h3>{needle || filter !== 'all' ? 'No matching skills' : 'No skills yet'}</h3>
              {needle || filter !== 'all' ? (
                <button
                  className="secondary-button"
                  onClick={() => {
                    setQuery('');
                    setFilter('all');
                  }}
                >
                  Clear filters
                </button>
              ) : (
                <button className="secondary-button" onClick={() => setTab('templates')}>
                  Explore templates
                </button>
              )}
            </div>
          )}
          <div className="skill-directory">
            {personal.map((v) => {
              const selected = state.selected.some((s) => s.id === v.id);
              return (
                <div className="skill-row" key={v.id}>
                  <BookOpen size={21} />
                  <button className="skill-name" onClick={() => onEdit(v.id)}>
                    <strong>{v.name}</strong>
                    {v.description && <span>{v.description}</span>}
                    <code>/{skillCommandName(v.slug)}</code>
                    <small>
                      {!v.enabled
                        ? 'Disabled'
                        : v.automatic
                          ? 'Automatic when relevant'
                          : 'Manual selection'}
                      {v.resourceCount ? ` · ${v.resourceCount} references` : ''}
                    </small>
                  </button>
                  <button
                    className="skill-select"
                    aria-label={`${selected ? 'Remove' : 'Select'} ${v.name}`}
                    aria-pressed={selected}
                    disabled={busy || !v.enabled || (!selected && state.selected.length >= 3)}
                    onClick={() => toggle(v)}
                  >
                    {selected ? <Check size={18} /> : <Plus size={18} />}
                  </button>
                  <button
                    className="skill-use"
                    disabled={busy || !v.enabled}
                    onClick={() => onCreator(v)}
                  >
                    New chat
                  </button>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <>
          {templatesError && (
            <p className="form-error" role="alert">
              {templatesError} <button onClick={onTemplatesRetry}>Retry</button>
            </p>
          )}
          {templatesLoading && !templates.length && <p role="status">Loading templates…</p>}
          {!templatesLoading && !templatesError && !templates.some(matches) && (
            <p className="field-help">
              {needle ? 'No matching templates.' : 'No templates available.'}
            </p>
          )}
          <div className="skill-directory">
            {templates.filter(matches).map((v) => (
              <button
                className="skill-template"
                key={v.id}
                onClick={() => onTemplate(v)}
                disabled={busy}
              >
                <WandSparkles size={21} />
                <span>
                  <strong>{v.name}</strong>
                  <small>{v.description}</small>
                </span>
                <span>Customize</span>
              </button>
            ))}
          </div>
          <p className="field-help">
            Templates become your skills after you review and save them. Document templates use
            existing file generation. Research needs Search enabled for current sources.
          </p>
        </>
      )}
    </>
  );
}
