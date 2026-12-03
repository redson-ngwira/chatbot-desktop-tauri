import { useRef, useState } from 'react';
import { Plus, TerminalSquare, X } from 'lucide-react';
import TerminalSession from './TerminalSession';
import '@xterm/xterm/css/xterm.css';
import '../styles/terminal.css';

interface Props {
  scope: string;
  accountId: string;
  project: string;
  projectRoot: string;
  visible: boolean;
}

const MAX_TABS = 4;

export default function TerminalPane({ scope, accountId, project, projectRoot, visible }: Props) {
  const [tabs, setTabs] = useState<{ id: string; title: string }[]>([]);
  const [selected, setSelected] = useState('');
  const sequence = useRef(0);
  const tabList = useRef<HTMLDivElement>(null);

  function start() {
    if (!scope || tabs.length >= MAX_TABS) return;
    const id = crypto.randomUUID();
    const title = `Shell ${++sequence.current}`;
    setTabs((current) => [...current, { id, title }]);
    setSelected(id);
  }

  function select(index: number) {
    const tab = tabs[index];
    if (!tab) return;
    setSelected(tab.id);
    const target = tabList.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[index];
    target?.focus();
  }

  function close() {
    const at = tabs.findIndex((tab) => tab.id === selected);
    const remaining = tabs.filter((tab) => tab.id !== selected);
    setTabs(remaining);
    setSelected((remaining[at] ?? remaining[at - 1])?.id ?? '');
    // The tab buttons are restored on the next paint after removing a shell.
    requestAnimationFrame(() => tabList.current?.querySelector<HTMLElement>('[aria-selected=true]')?.focus());
  }

  return (
    <section className="code-terminal" aria-label="Local project terminals" hidden={!visible}>
      <header>
        <TerminalSquare size={17} aria-hidden />
        <strong>{project || 'Local terminal'}</strong>
        <div className="code-terminal-actions">
          <button type="button" onClick={start} disabled={!scope || tabs.length >= MAX_TABS}>
            <Plus size={14} aria-hidden /> {tabs.length ? 'New shell' : 'Start shell'}
          </button>
          {selected && (
            <button type="button" onClick={close} aria-label="Close current terminal tab">
              <X size={15} aria-hidden />
            </button>
          )}
        </div>
      </header>
      {tabs.length > 0 ? (
        <div className="code-terminal-tabs" role="tablist" aria-label="Project shells" ref={tabList}>
          {tabs.map((tab, index) => (
            <button type="button" role="tab" id={`terminal-tab-${tab.id}`} key={tab.id}
              aria-selected={selected === tab.id} aria-controls={`terminal-panel-${tab.id}`}
              tabIndex={selected === tab.id ? 0 : -1}
              onClick={() => setSelected(tab.id)}
              onKeyDown={(event) => {
                let next: number;
                if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
                else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = tabs.length - 1;
                else return;
                event.preventDefault();
                select(next);
              }}>
              {tab.title}
            </button>
          ))}
        </div>
      ) : (
        <div className="code-terminal-intro">
          <h2>Project terminal</h2>
          <p>{scope
            ? 'Start a shell in the selected folder.'
            : 'Open a project folder to start a shell.'}</p>
        </div>
      )}
      {tabs.map((tab) => (
        <TerminalSession key={tab.id} tabId={tab.id} scope={scope}
          accountId={accountId} projectRoot={projectRoot} visible={visible && selected === tab.id} />
      ))}
    </section>
  );
}
