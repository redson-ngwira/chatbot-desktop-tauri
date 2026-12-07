// Shared Code UI data contract (all three UI-rebuild agents use exactly
// this shape). The mock below mirrors the user's Cursor screenshots
// (docs/ui-references/cursor-user/): the "General chat" session against
// the `nsx` repo, the MT5 Forex Bot plan card, the Edited/Ran tool rows
// and the green diff block from 23_11_56. Client-only in-memory state;
// the coordinator wires the real bridge source in a later wave.

export interface SessionItem {
  id: string;
  title: string;
  updatedLabel: string;
  status?: 'running' | 'done' | 'waiting';
  unread?: boolean;
}

export interface DiffLine {
  kind: 'add' | 'del' | 'ctx';
  text: string;
}

export type ChatMessage =
  | { kind: 'user'; id: string; text: string }
  | { kind: 'assistant'; id: string; text: string; thoughtLabel?: string }
  | { kind: 'tool'; id: string; verb: string; target: string; stat?: string; detail?: string; diff?: DiffLine[] }
  | { kind: 'plan'; id: string; title: string; summary: string };

export interface CodeDataSource {
  sessions(): SessionItem[];
  messages(sessionId: string): ChatMessage[];
  send(sessionId: string, text: string): void;
  createSession(): SessionItem;
  models(): { id: string; label: string; facts?: string; unavailable?: string }[];
  folderName(): string;
}

const INITIAL_SESSIONS: SessionItem[] = [
  { id: 'general-chat', title: 'General chat', updatedLabel: '1m', status: 'running' },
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
      text: 'MT5 points us away from Go for the trading core. I will lock a stack and multi-strategy design around that, then write the plan.',
      thoughtLabel: 'Thought briefly',
    },
    { kind: 'plan', id: 'gc-6', title: 'MT5 Forex Bot', summary: 'Three switchable strategies (EMA crossover, RSI mean reversion, Bollinger breakout) behind one shared risk manager.' },
    {
      kind: 'tool',
      id: 'gc-7',
      verb: 'Ran',
      target: 'Create venv, install deps, run tests',
      detail: '12s',
    },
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
  };
}

export const mockDataSource: CodeDataSource = createMockDataSource();
