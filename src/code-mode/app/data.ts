// Shared Code UI data contract (all three UI-rebuild agents use exactly this shape).
// The mock mirrors the user's Cursor screenshots (docs/ui-references/cursor-user/):
// "General chat" vs the `nsx` repo, MT5 plan card, Edited/Ran rows, green diff (23_11_56).
// Client-only in-memory state; the coordinator wires the real bridge source later.

export interface SessionItem {
  id: string;
  title: string;
  updatedLabel: string;
  status?: 'running' | 'done' | 'waiting';
  unread?: boolean;
  /** Pinned sessions sit in the sidebar Pinned section (00_42_27). */
  pinned?: boolean;
}

export interface DiffLine {
  kind: 'add' | 'del' | 'ctx';
  text: string;
  /** Gutter number (new-side for add/ctx, old-side for del). */
  oldNo?: number;
  newNo?: number;
}

export interface ChangedFile {
  path: string;
  stat?: string;
}

export type ChatMessage =
  | { kind: 'user'; id: string; text: string }
  | { kind: 'assistant'; id: string; text: string; thoughtLabel?: string; workedLabel?: string }
  | { kind: 'tool'; id: string; verb: string; target: string; stat?: string; detail?: string; diff?: DiffLine[] }
  | { kind: 'plan'; id: string; title: string; summary: string }
  | { kind: 'files-changed'; id: string; files: ChangedFile[] }
  | { kind: 'canvas-artifact'; id: string; title: string; file: string };

export interface CodeDataSource {
  sessions(): SessionItem[];
  messages(sessionId: string): ChatMessage[];
  send(sessionId: string, text: string): void;
  createSession(): SessionItem;
  models(): { id: string; label: string; facts?: string; unavailable?: string }[];
  folderName(): string;
  /** Overflow-menu mutations (mock-backed; real seam wires later). */
  setPinned(sessionId: string, pinned: boolean): void;
  renameSession(sessionId: string, title: string): void;
  setUnread(sessionId: string, unread: boolean): void;
  forkSession(sessionId: string): SessionItem | null;
  archiveSession(sessionId: string): void;
}

const INITIAL_SESSIONS: SessionItem[] = [
  { id: 'general-chat', title: 'General chat', updatedLabel: '1m', status: 'running', pinned: true },
  { id: 'dummy-data-canvas', title: 'Dummy data canvas', updatedLabel: '1m', status: 'running' },
  { id: 'fix-pytest-imports', title: 'Fix pytest imports', updatedLabel: '12m', status: 'done' },
  { id: 'mt5-plan-review', title: 'MT5 Forex Bot plan', updatedLabel: '1h', status: 'done', unread: true },
  { id: 'risk-tests', title: 'Review risk manager tests', updatedLabel: '2h', status: 'waiting' },
];

const INITIAL_MESSAGES: Record<string, ChatMessage[]> = {
  'general-chat': [
    { kind: 'user', id: 'gc-1', text: 'hello' },
    {
      kind: 'assistant',
      id: 'gc-2',
      text: 'Hello! How can I help you today?',
      thoughtLabel: 'Thought briefly',
    },
    { kind: 'user', id: 'gc-3', text: 'Build an MT5 forex bot with swappable strategies, then run the tests.' },
    {
      kind: 'tool',
      id: 'gc-4',
      verb: 'Edited',
      target: 'test_strategies.py',
      stat: '+88',
      diff: [
        { kind: 'add', text: 'def test_ema_crossover_signal():' },
        { kind: 'add', text: '    signal = engine.evaluate(bars)' },
        { kind: 'add', text: '    assert signal.side is Side.BUY' },
        { kind: 'ctx', text: '    assert signal.reason == "ema_cross"' },
      ],
    },
    {
      kind: 'assistant',
      id: 'gc-5',
      text: '**Recommendation: Python + MetaTrader 5**, not Go.\n\nGo has no solid official MT5 API — you\'d end up building a bridge. Python has the official `MetaTrader5` package and is much better for multi-strategy work.\n\n**What we\'ll build**\n\n- Pluggable strategies you switch in YAML (EMA crossover, RSI mean reversion, Bollinger breakout)\n- Shared risk manager (position size, daily loss halt, max positions)\n- Dry-run on by default; demo first\n- CLI for live/paper loop + simple backtest\n\nOn Kali you\'ll need MT5 via Wine or a Windows VPS; the bot code stays the same.\n\nApprove the plan and I\'ll start scaffolding.',
      thoughtLabel: 'Thought briefly',
      workedLabel: '1m 9s',
    },
    {
      kind: 'tool',
      id: 'gc-5b',
      verb: 'Edited',
      target: 'risk.py',
      stat: '+6 -5',
      diff: [
        { kind: 'ctx', text: '        if step <= 0:', oldNo: 153, newNo: 153 },
        { kind: 'ctx', text: '            step = 0.01', oldNo: 154, newNo: 154 },
        { kind: 'ctx', text: '', oldNo: 155, newNo: 155 },
        { kind: 'add', text: '        # Never upsize above the risk budget — reject if below broker minimum', newNo: 156 },
        { kind: 'ctx', text: '        lots = math.floor(raw_lots / step) * step', oldNo: 156, newNo: 157 },
        { kind: 'del', text: '        lots = max(vmin, min(vmax, lots))', oldNo: 157 },
        { kind: 'del', text: '        if lots < vmin or raw_lots < vmin * 0.5:', oldNo: 158 },
        { kind: 'del', text: '            if raw_lots < vmin:', oldNo: 159 },
        { kind: 'del', text: '                return 0.0', oldNo: 160 },
        { kind: 'del', text: '        return round(lots, 2)', oldNo: 161 },
        { kind: 'add', text: '        lots = min(lots, vmax)', newNo: 158 },
        { kind: 'add', text: '        if lots < vmin:', newNo: 159 },
        { kind: 'add', text: '            return 0.0', newNo: 160 },
        { kind: 'add', text: '        decimals = max(0, int(round(-math.log10(step)))) if step < 1 else 0', newNo: 161 },
        { kind: 'add', text: '        return round(lots, decimals)', newNo: 162 },
      ],
    },
    { kind: 'plan', id: 'gc-6', title: 'MT5 Forex Bot', summary: 'Three switchable strategies (EMA crossover, RSI mean reversion, Bollinger breakout) behind one shared risk manager.' },
    {
      kind: 'tool',
      id: 'gc-7',
      verb: 'Ran',
      target: 'Create venv, install deps, run tests',
      detail: '12s',
    },
    {
      kind: 'files-changed',
      id: 'gc-8',
      files: [
        { path: 'requirements.txt', stat: '+6' },
        { path: '.env.example', stat: '+8' },
        { path: 'default.yaml', stat: '+40' },
        { path: '__init__.py', stat: '+1' },
        { path: 'models.py', stat: '+71' },
        { path: 'README.md', stat: '+66' },
        { path: 'ema_crossover.py', stat: '+66' },
        { path: 'risk.py', stat: '+6 -5' },
        { path: 'mt5_client.py', stat: '+90 -13' },
        { path: 'engine.py', stat: '+3' },
        { path: 'rsi_mean_reversion.py', stat: '+11 -5' },
        { path: 'bollinger_breakout.py', stat: '+57' },
        { path: 'registry.py', stat: '+33' },
        { path: 'test_risk.py', stat: '+8' },
        { path: 'test_engine.py', stat: '+41' },
        { path: 'pytest.ini', stat: '+3' },
        { path: 'strategies.py', stat: '+12' },
        { path: 'config.py', stat: '+18' },
        { path: 'main.py', stat: '+24' },
        { path: 'utils.py', stat: '+9' },
      ],
    },
  ],
  'dummy-data-canvas': [
    { kind: 'user', id: 'dc-1', text: '/canvas Make me a canvas that has dammy data' },
    { kind: 'assistant', id: 'dc-2', text: "I'll create a canvas with dummy data — reading the canvas skill and SDK types first so it matches the expected format.", thoughtLabel: 'Thought 1s' },
    { kind: 'tool', id: 'dc-3', verb: 'Exploring', target: '3 files' },
    { kind: 'assistant', id: 'dc-4', text: '**GateGuard facts**\n\n1. **Callers:** No project source imports this file. Cursor loads `.canvas.tsx` files from the workspace `canvases/` directory as standalone IDE artifacts; nothing in the repo calls them by path/line.\n2. **Duplicate check:** Glob returned **0 files** — no existing canvas serves this purpose.\n3. **Data I/O:** None. All dummy data is embedded inline (`REVENUE_*`, `LATENCY_*`, `TRAFFIC_BY_REGION`, `ORDERS`). No reads/writes of external data files; no date fields beyond display captions like "Dec 8, 2026".\n4. **User instruction (verbatim):** `/canvas Make me a canvas that has dammy data`' },
    { kind: 'assistant', id: 'dc-5', text: 'Created [Storefront overview](canvas://storefront) — a canvas is a live React panel you can open beside the chat.\n\nIt includes dummy stats, a revenue line chart, regional traffic pie, API latency bars, and a sample orders table. Open the link to view it.' },
    { kind: 'canvas-artifact', id: 'dc-6', title: 'Dummy Data Demo', file: 'dummy-data-demo.canvas.tsx' },
  ],
  'fix-pytest-imports': [
    { kind: 'user', id: 'fp-1', text: 'pytest cannot import from src. Fix the path setup.' },
    {
      kind: 'assistant',
      id: 'fp-2',
      text: 'pytest.ini now sets pythonpath so src imports resolve under the test runner.',
      thoughtLabel: 'Thought briefly',
    },
    { kind: 'tool', id: 'fp-3', verb: 'Edited', target: 'pytest.ini', stat: '+3' },
  ],
  'mt5-plan-review': [
    { kind: 'user', id: 'mp-1', text: 'Review the MT5 Forex Bot plan before I build it.' },
    { kind: 'plan', id: 'mp-2', title: 'MT5 Forex Bot', summary: 'Three switchable strategies (EMA crossover, RSI mean reversion, Bollinger breakout) behind one shared risk manager.' },
    {
      kind: 'assistant',
      id: 'mp-3',
      text: 'The plan ships three switchable strategies (EMA crossover, RSI mean reversion, Bollinger breakout) behind one shared risk manager.',
      thoughtLabel: 'Thought briefly',
    },
  ],
  'risk-tests': [
    { kind: 'user', id: 'rt-1', text: 'Check the daily loss halt test.' },
    {
      kind: 'assistant',
      id: 'rt-2',
      text: 'Waiting on the test run to finish before I confirm the halt behaviour.',
      thoughtLabel: 'Thought 3s',
    },
  ],
};

const MODELS: { id: string; label: string; facts?: string; unavailable?: string }[] = [
  { id: 'auto/best-free', label: 'auto/best-free', facts: 'Auto' },
  { id: 'gpt-5-5-medium', label: 'GPT-5.5 Medium', facts: 'Medium' },
  { id: 'claude-fable-5-2-high', label: 'Claude Fable 5.2 High', facts: 'High' },
  { id: 'gpt-6-2-astra-high', label: 'GPT-6.2 Astra High', facts: 'High' },
  { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 High', facts: 'High' },
  { id: 'muse-wonder-high', label: 'Muse Wonder High', facts: 'High', unavailable: 'Not available in this preview' },
];

/** Fresh in-memory mock source (used by tests; `mockDataSource` is the shared instance). */
export function createMockDataSource(): CodeDataSource {
  const sessions: SessionItem[] = INITIAL_SESSIONS.map((s) => ({ ...s }));
  const messagesBySession = new Map<string, ChatMessage[]>(
    Object.entries(INITIAL_MESSAGES).map(([id, msgs]) => [id, msgs.map((m) => ({ ...m }))]),
  );
  let sessionCounter = 0;
  let messageCounter = 0;

  function nextMessageId(prefix: string): string {
    messageCounter += 1;
    return `${prefix}-${messageCounter}-mock`;
  }

  return {
    sessions(): SessionItem[] {
      return sessions.map((s) => ({ ...s }));
    },

    messages(sessionId: string): ChatMessage[] {
      return (messagesBySession.get(sessionId) ?? []).map((m) => ({ ...m }));
    },

    send(sessionId: string, text: string): void {
      const trimmed = text.trim();
      if (trimmed === '') return;
      const list = messagesBySession.get(sessionId) ?? [];
      list.push({ kind: 'user', id: nextMessageId('user'), text: trimmed });
      list.push({
        kind: 'assistant',
        id: nextMessageId('assistant'),
        text: 'Got it — I will work on that in this preview session.',
        thoughtLabel: 'Thought briefly',
      });
      messagesBySession.set(sessionId, list);
      const session = sessions.find((s) => s.id === sessionId);
      if (session) session.updatedLabel = 'now';
    },

    createSession(): SessionItem {
      sessionCounter += 1;
      const item: SessionItem = {
        id: `new-chat-${sessionCounter}`,
        title: 'New chat',
        updatedLabel: 'now',
        status: 'done',
      };
      sessions.unshift(item);
      messagesBySession.set(item.id, []);
      return { ...item };
    },

    models() {
      return MODELS.map((m) => ({ ...m }));
    },

    folderName(): string {
      return 'nsx';
    },

    setPinned(sessionId: string, pinned: boolean): void {
      const session = sessions.find((s) => s.id === sessionId);
      if (session) session.pinned = pinned;
    },

    renameSession(sessionId: string, title: string): void {
      const trimmed = title.trim();
      if (trimmed === '') return;
      const session = sessions.find((s) => s.id === sessionId);
      if (session) session.title = trimmed;
    },

    setUnread(sessionId: string, unread: boolean): void {
      const session = sessions.find((s) => s.id === sessionId);
      if (session) session.unread = unread;
    },

    forkSession(sessionId: string): SessionItem | null {
      const source = sessions.find((s) => s.id === sessionId);
      if (!source) return null;
      sessionCounter += 1;
      const item: SessionItem = {
        id: `fork-${sessionCounter}`,
        title: `Copy of ${source.title}`,
        updatedLabel: 'now',
        status: 'done',
      };
      sessions.unshift(item);
      const copied = (messagesBySession.get(sessionId) ?? []).map((m) => ({ ...m }));
      messagesBySession.set(item.id, copied);
      return { ...item };
    },

    archiveSession(sessionId: string): void {
      const idx = sessions.findIndex((s) => s.id === sessionId);
      if (idx >= 0) sessions.splice(idx, 1);
      messagesBySession.delete(sessionId);
    },
  };
}

export const mockDataSource: CodeDataSource = createMockDataSource();
