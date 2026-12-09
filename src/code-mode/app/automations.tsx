import { useEffect, useState } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import type { CodeDataSource } from './tauriDataSource.ts';
import {
  loadAutomations,
  saveAutomations,
  type AutomationItem,
} from './automationsModel.ts';
import './automations.css';

/**
 * Automations (real pane): a named prompt template the user can run
 * on demand. Persistence is localStorage (automationsModel.ts); "Run
 * now" creates a real session through the data source and sends the
 * prompt, so the run lands in the sidebar and executes for real.
 * There is no scheduler: nothing runs while the app is closed — the
 * honest caption below says so. No run history is fabricated; items
 * show only real fields (created label).
 */
export type { AutomationItem } from './automationsModel.ts';
export { AUTOMATIONS_STORAGE_KEY, AUTOMATIONS_STORAGE_VERSION } from './automationsModel.ts';

const createdLabel = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString();
};

export interface AutomationsPaneProps {
  data: CodeDataSource;
  /** Switch to the chat view showing the freshly created + sent session. */
  onRunStarted(sessionId: string): void;
}

export default function AutomationsPane({ data, onRunStarted }: AutomationsPaneProps) {
  const [items, setItems] = useState<AutomationItem[]>(() => loadAutomations());
  const [name, setName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [runningId, setRunningId] = useState<string | null>(null);

  useEffect(() => {
    saveAutomations(items);
  }, [items]);

  const add = (): void => {
    const trimmedName = name.trim();
    const trimmedPrompt = prompt.trim();
    if (trimmedName === '' || trimmedPrompt === '') return;
    const item: AutomationItem = {
      id: `automation-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      name: trimmedName,
      prompt: trimmedPrompt,
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    setItems((current) => [item, ...current]);
    setName('');
    setPrompt('');
  };

  const toggleEnabled = (id: string): void => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item)));
  };

  const remove = (id: string): void => {
    setItems((current) => current.filter((item) => item.id !== id));
  };

  const runNow = (item: AutomationItem): void => {
    if (!item.enabled || runningId !== null) return;
    setRunningId(item.id);
    // Real run: a fresh session through the data source, then its
    // prompt as a real send. Switch to chat so the run is visible.
    const created = data.createSession();
    data.send(created.id, item.prompt);
    onRunStarted(created.id);
    setRunningId(null);
  };

  return (
    <div className="cm-automations">
      <h2 className="cm-automations-title">Automations</h2>
      <p className="cm-automations-note">
        Automations run when you run them, while the app is open — nothing runs while the app is closed.
      </p>

      <form
        className="cm-automations-form"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <label className="cm-automations-field">
          <span>Name</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Morning review"
            aria-label="Automation name"
          />
        </label>
        <label className="cm-automations-field">
          <span>Prompt</span>
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Review the workspace and summarise what changed."
            aria-label="Automation prompt"
            rows={3}
          />
        </label>
        <button
          type="submit"
          className="cm-automations-add"
          disabled={name.trim() === '' || prompt.trim() === ''}
        >
          <Plus size={14} aria-hidden="true" />
          Add automation
        </button>
      </form>

      {items.length === 0 ? (
        <p className="cm-automations-text">
          No automations yet. Add one above and run it any time.
        </p>
      ) : (
        <ul className="cm-automations-list">
          {items.map((item) => (
            <li
              key={item.id}
              className={`cm-automation-row${item.enabled ? '' : ' is-disabled'}`}
            >
              <div className="cm-automation-main">
                <span className="cm-automation-name">{item.name}</span>
                <span className="cm-automation-prompt">{item.prompt}</span>
                <span className="cm-automation-meta">
                  Created {createdLabel(item.createdAt)}
                  {item.enabled ? '' : ' · disabled'}
                </span>
              </div>
              <div className="cm-automation-actions">
                <button
                  type="button"
                  className="cm-automation-run"
                  disabled={!item.enabled || runningId !== null}
                  title={item.enabled ? 'Run now' : 'Enable this automation to run it'}
                  onClick={() => runNow(item)}
                >
                  <Play size={13} aria-hidden="true" />
                  {runningId === item.id ? 'Running…' : 'Run now'}
                </button>
                <label className="cm-automation-toggle">
                  <input
                    type="checkbox"
                    checked={item.enabled}
                    onChange={() => toggleEnabled(item.id)}
                    aria-label={item.enabled ? `Disable ${item.name}` : `Enable ${item.name}`}
                  />
                  <span>{item.enabled ? 'Enabled' : 'Disabled'}</span>
                </label>
                <button
                  type="button"
                  className="cm-automation-delete"
                  aria-label={`Delete ${item.name}`}
                  title={`Delete ${item.name}`}
                  onClick={() => remove(item.id)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
