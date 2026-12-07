// Terminal surface state (V-01…V-05, V-15/V-16, V-19, V-21, V-23;
// PLAN F11-T1; split from TerminalSurface.tsx for the file budget).
// One xterm per tab, hidden — never unmounted — when inactive, so
// PTYs keep running (agent PTY V-06/F20 is never modelled here).
// Seam gap: bridge has start/write/resize/close/list only; output
// poll/transcript props are the future wiring points, honestly absent.

import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import {
  terminalClose, terminalList, terminalResize, terminalStart, terminalWrite,
  type TerminalInfo,
} from '../bridge/ports/terminal.ts';
import {
  CLOSE_GRACE_MS, applyCloseOutcome, applyScopeDecision, canAddTab,
  inputSuspended, liveTabs, noteActivity, noteIdle, readyTab, replaceTab,
  requestClose, reservedTab, resizeGuard, sanitizeTerminalOutput,
  scopeNeedsConfirm, selectionToComposer, shellProfileLabel, spawningTab,
  tabFromHost, terminalMentionContext,
  type ScopeDecision, type TerminalScope, type TerminalTab,
} from './TerminalLifecycle.ts';

export interface TerminalPort {
  start(owner: string, project: string, cols: number, rows: number): Promise<{
    sessionId: string; shellId: string; shellPath: string; cols: number; rows: number }>;
  write(owner: string, project: string, sessionId: string, data: string): Promise<unknown>;
  resize(owner: string, project: string, sessionId: string, cols: number, rows: number): Promise<{
    cols: number; rows: number }>;
  close(owner: string, project: string, sessionId: string): Promise<{ outcome: string }>;
  list(owner: string, project: string): Promise<TerminalInfo[]>;
}

const defaultPort: TerminalPort = {
  start: (o, p, cols, rows) => terminalStart({ owner: o, project: p, cols, rows }),
  write: (o, p, sessionId, data) => terminalWrite({ owner: o, project: p, sessionId, data }),
  resize: (o, p, sessionId, cols, rows) => terminalResize({ owner: o, project: p, sessionId, cols, rows }),
  close: (o, p, sessionId) => terminalClose({ owner: o, project: p, sessionId }),
  list: (o, p) => terminalList({ owner: o, project: p }),
};

export interface TerminalSurfaceProps {
  owner: string;
  project: string;
  /** Shell owns mounting; `visible=false` hides but never unmounts. */
  visible?: boolean;
  port?: TerminalPort;
  /** Future host poll seam; absent ⇒ honest unavailable note. */
  outputSource?(sessionId: string, onData: (text: string) => void): () => void;
  /** Future retained-transcript seam (V-15); absent ⇒ note on empty. */
  transcriptSource?(sessionId: string): Promise<string>;
  onSelectionToComposer?(text: string): void;
  onTerminalMention?(ctx: NonNullable<ReturnType<typeof terminalMentionContext>>): void;
  /** Parent owns applying a scope switch; cancel expects a revert. */
  onScopeDecision?(decision: ScopeDecision, next: TerminalScope): void;
}

export function useTerminalSurface(props: TerminalSurfaceProps) {
  const port = props.port ?? defaultPort;
  const [tabs, setTabs] = useState<TerminalTab[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingScope, setPendingScope] = useState<TerminalScope | null>(null);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const termsRef = useRef(new Map<string, XTerm>());
  const fitsRef = useRef(new Map<string, FitAddon>());
  const hostsRef = useRef(new Map<string, HTMLElement>());
  const idleRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const offsRef = useRef(new Map<string, () => void>());
  const listAfterCloseRef = useRef<TerminalScope | null>(null);
  const closingSinceRef = useRef(new Map<string, number>());
  const errorRef = useRef<string | null>(null);
  const appliedScopeRef = useRef<string | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const portRef = useRef(port);
  portRef.current = port;

  const surface = (message: string) => {
    if (errorRef.current !== message) { errorRef.current = message; setError(message); }
  };
  const patch = (next: TerminalTab) => setTabs((cur) => replaceTab(cur, next));

  const fitTab = (key: string) => {
    const term = termsRef.current.get(key);
    const fit = fitsRef.current.get(key);
    const host = hostsRef.current.get(key);
    const tab = tabsRef.current.find((t) => t.key === key);
    if (!term || !fit || !host || !tab || tab.sessionId === null) return;
    if (host.clientWidth <= 0 || host.clientHeight <= 0) return; // V-16 zero guard
    try { fit.fit(); } catch { return; }
    const sized = resizeGuard(term.cols, term.rows);
    if (!sized.ok || (sized.cols === tab.cols && sized.rows === tab.rows)) return;
    void portRef.current.resize(tab.scope.owner, tab.scope.project, tab.sessionId, sized.cols, sized.rows)
      .then((res) => patch({ ...tab, cols: res.cols, rows: res.rows }))
      .catch((e: unknown) => surface(`Terminal resize failed: ${e instanceof Error ? e.message : 'unknown error'}`));
  };

  const noteBusy = (key: string) => {
    const tab = tabsRef.current.find((t) => t.key === key);
    if (tab) patch(noteActivity(tab));
    const old = idleRef.current.get(key);
    if (old) clearTimeout(old);
    idleRef.current.set(key, setTimeout(() => {
      const cur = tabsRef.current.find((t) => t.key === key);
      if (cur) patch(noteIdle(cur));
    }, 2000));
  };

  const listInto = async (scope: TerminalScope) => {
    try {
      const infos = await portRef.current.list(scope.owner, scope.project);
      const loaded = infos.map((info) => tabFromHost(info, scope));
      setTabs(loaded);
      if (loaded[0]) setActiveKey(loaded[0].key);
    } catch (e) {
      surface(`Could not list terminals: ${e instanceof Error ? e.message : 'unknown error'}`);
    }
  };

  /** Exit/removal teardown (never used for hiding): dispose + off + drop. */
  const dropTab = (key: string) => {
    termsRef.current.get(key)?.dispose();
    termsRef.current.delete(key);
    offsRef.current.get(key)?.();
    offsRef.current.delete(key);
    const remaining = tabsRef.current.filter((t) => t.key !== key);
    setTabs(remaining);
    const pendingList = listAfterCloseRef.current;
    if (pendingList !== null && remaining.length === 0) {
      listAfterCloseRef.current = null;
      appliedScopeRef.current = `${pendingList.owner}\n${pendingList.project}`;
      void listInto(pendingList);
    }
  };

  // xterm mount per live tab; hidden tabs keep their instance (V-01).
  useEffect(() => {
    for (const tab of tabs) {
      if (tab.sessionId === null || termsRef.current.has(tab.key)) continue;
      const host = hostsRef.current.get(tab.key);
      if (!host) continue;
      const term = new XTerm({ cursorBlink: true, scrollback: 4000, fontSize: 12 });
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(host);
      fitsRef.current.set(tab.key, fit);
      termsRef.current.set(tab.key, term);
      term.onData((data) => {
        const cur = tabsRef.current.find((t) => t.key === tab.key);
        if (!cur || cur.sessionId === null || inputSuspended(cur)) return;
        noteBusy(cur.key);
        void portRef.current.write(cur.scope.owner, cur.scope.project, cur.sessionId, data)
          .catch((e: unknown) => surface(
            `Terminal input failed (unknown session?): ${e instanceof Error ? e.message : 'unknown error'}`));
      });
      const out = propsRef.current.outputSource;
      if (out) {
        offsRef.current.set(tab.key, out(tab.sessionId, (text) => {
          termsRef.current.get(tab.key)?.write(sanitizeTerminalOutput(text));
          noteBusy(tab.key);
        }));
      }
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => fitTab(tab.key));
        observer.observe(host);
        offsRef.current.set(`ro:${tab.key}`, () => observer.disconnect());
      }
      const transcript = propsRef.current.transcriptSource;
      if (transcript) void transcript(tab.sessionId)
        .then((text) => { if (text !== '') term.write(sanitizeTerminalOutput(text)); }).catch(() => undefined);
      fitTab(tab.key);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs]);

  useEffect(() => {
    if (activeKey && props.visible !== false) fitTab(activeKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, props.visible]);

  useEffect(() => {
    const scopeKey = `${props.owner}\n${props.project}`;
    if (appliedScopeRef.current === scopeKey || pendingScope !== null) return;
    if (appliedScopeRef.current === null) {
      appliedScopeRef.current = scopeKey;
      void listInto({ owner: props.owner, project: props.project });
      return;
    }
    if (scopeNeedsConfirm(tabsRef.current, { owner: props.owner, project: props.project })) {
      setPendingScope({ owner: props.owner, project: props.project });
    } else {
      appliedScopeRef.current = scopeKey;
      void listInto({ owner: props.owner, project: props.project });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.owner, props.project]);

  useEffect(() => {
    const closing = tabs.filter((t) => t.phase === 'closing');
    if (closing.length === 0) return;
    const timer = setInterval(() => {
      for (const tab of closing) {
        void portRef.current.list(tab.scope.owner, tab.scope.project).then((infos) => {
          const info = infos.find((i) => i.sessionId === tab.sessionId);
          const since = closingSinceRef.current.get(tab.key) ?? Date.now();
          if (!info || info.phase === 'exited' || info.phase === 'closed') {
            dropTab(tab.key);
          } else if (Date.now() - since > CLOSE_GRACE_MS && !tab.forced) {
            patch({ ...tab, forced: true });
          }
        }).catch(() => undefined);
      }
    }, 700);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs]);

  useEffect(() => () => { // unmount-only teardown (never hide-to-unmount)
    for (const term of termsRef.current.values()) term.dispose();
    termsRef.current.clear();
    for (const off of offsRef.current.values()) off();
    offsRef.current.clear();
  }, []);

  const addTab = async () => {
    if (!canAddTab(tabsRef.current)) return;
    const scope = { owner: props.owner, project: props.project };
    const tab = spawningTab(reservedTab(scope, 80, 24));
    setTabs((cur) => [...cur, tab]);
    setActiveKey(tab.key);
    try {
      const started = await port.start(scope.owner, scope.project, 80, 24);
      patch(readyTab(tab, started));
    } catch (e) {
      setTabs((cur) => cur.filter((t) => t.key !== tab.key));
      surface(`Terminal start failed: ${e instanceof Error ? e.message : 'unknown error'}`);
    }
  };

  const closeTab = async (tab: TerminalTab) => {
    if (tab.sessionId === null) return;
    const requested = requestClose(tab);
    if (requested === tab) return; // repeat close: idempotent no-op (V-21)
    closingSinceRef.current.set(tab.key, Date.now());
    patch(requested);
    try {
      const res = await port.close(tab.scope.owner, tab.scope.project, tab.sessionId);
      const next = applyCloseOutcome(requested, res.outcome);
      if (next.phase === 'removed') dropTab(tab.key);
      else patch(next);
    } catch (e) {
      patch(tab);
      surface(`Terminal close failed: ${e instanceof Error ? e.message : 'unknown error'}`);
    }
  };

  const decideScope = (decision: ScopeDecision) => {
    if (pendingScope === null) return;
    const next = pendingScope;
    setPendingScope(null);
    appliedScopeRef.current = `${next.owner}\n${next.project}`;
    props.onScopeDecision?.(decision, next);
    if (decision === 'preserve') {
      setTabs((cur) => applyScopeDecision(cur, 'preserve'));
    } else if (decision === 'close-all') {
      listAfterCloseRef.current = next;
      for (const tab of liveTabs(tabsRef.current)) void closeTab(tab);
      if (liveTabs(tabsRef.current).length === 0) {
        listAfterCloseRef.current = null;
        void listInto(next);
      }
    }
  };

  const onChord = (event: React.KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'l') return;
    const term = activeKey ? termsRef.current.get(activeKey) : undefined;
    if (!term) return;
    event.preventDefault();
    const text = selectionToComposer(term.getSelection());
    if (text !== null) props.onSelectionToComposer?.(text);
    term.focus(); // focus returns to the terminal surface (V-23)
  };

  const setHost = (key: string, el: HTMLElement | null) => {
    if (el) hostsRef.current.set(key, el); else hostsRef.current.delete(key);
  };

  const activeTab = tabs.find((t) => t.key === activeKey);
  return {
    tabs, activeKey, setActiveKey, activeTab, error, pendingScope,
    addTab, closeTab, decideScope, onChord, setHost,
    shellLabel: activeTab ? shellProfileLabel(activeTab) : null,
    mention: activeTab ? terminalMentionContext(activeTab) : null,
  };
}
