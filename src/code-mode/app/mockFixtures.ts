// Mock fixtures for the shared Code UI data contract (data.ts).
// Mirrors the user's Cursor screenshots in
// docs/ui-references/cursor-user/ — sessions, threads, and the model
// list the preview renders before the bridge source is wired.
import type { ChatMessage, SessionItem } from './data.ts';

export const INITIAL_SESSIONS: SessionItem[] = [
  { id: 'general-chat', title: 'General chat', updatedLabel: '1m', status: 'running', pinned: true },
  { id: 'dummy-data-canvas', title: 'Dummy data canvas', updatedLabel: '1m', status: 'running' },
  { id: 'fix-pytest-imports', title: 'Fix pytest imports', updatedLabel: '12m', status: 'done' },
  { id: 'mt5-plan-review', title: 'MT5 Forex Bot plan', updatedLabel: '1h', status: 'done', unread: true },
  { id: 'risk-tests', title: 'Review risk manager tests', updatedLabel: '2h', status: 'waiting' },
];

export const INITIAL_MESSAGES: Record<string, ChatMessage[]> = {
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
      thoughtLabel: 'Thought briefly', thoughtBody: 'The user wants:\n\n1. MetaTrader 5 as the broker/platform\n\nThey are unsure about Golang and want to know the best tech stack for MetaTrader 5.', workedLabel: '1m 9s',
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
    { kind: 'browser-artifact', id: 'gc-9', title: 'NSNX', url: '127.0.0.1:8000' },
    { kind: 'user', id: 'gc-10', text: '1. div: make it cpoller\n2. select: the filed look ugly' },
    {
      kind: 'assistant',
      id: 'gc-11',
      text: 'Polishing the brand mark and restyling the strategy dropdown so it matches the desk UI.\n\nUpdated both:\n\n1. **Brand** — monogram SVG mark, letter-spaced gradient wordmark, tighter tagline\n2. **Strategy field** — pill select with custom chevron, cleaner focus ring, labels like "Ema Crossover" instead of snake_case\n\nRefresh the dashboard to see it.',
      thoughtLabel: 'Thought 1s',
      workedLabel: '21s',
    },
    {
      kind: 'files-changed',
      id: 'gc-12',
      files: [
        { path: 'index.html', stat: '+15 -2' },
        { path: 'styles.css', stat: '+93 -21' },
        { path: 'app.js', stat: '+7 -2' },
      ],
    },
  ],
  'dummy-data-canvas': [
    { kind: 'user', id: 'dc-1', text: '/canvas Make me a canvas that has dammy data' },
    { kind: 'assistant', id: 'dc-2', text: "I'll create a canvas with dummy data — reading the canvas skill and SDK types first so it matches the expected format.", thoughtLabel: 'Thought 1s' },
    { kind: 'tool', id: 'dc-3', verb: 'Exploring', target: '3 files' },
    { kind: 'tool', id: 'dc-3b', verb: 'Searched files', target: '*.d.ts in sdk', files: ['form-primitives.d.ts', 'collapsible-section.d.ts', 'callout-tone-icons.d.ts', 'dag-layout.d.ts', 'usage-bar.d.ts', 'chart-primitives.d.ts', 'index.d.ts', 'todo-list.d.ts', 'diff-view.d.ts', 'canvas-tokens.d.ts'] },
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

export const MODELS: { id: string; label: string; facts?: string; unavailable?: string }[] = [
  { id: 'auto/best-free', label: 'auto/best-free', facts: 'Auto' },
  { id: 'gpt-5-5-medium', label: 'GPT-5.5 Medium', facts: 'Medium' },
  { id: 'claude-fable-5-2-high', label: 'Claude Fable 5.2 High', facts: 'High' },
  { id: 'gpt-6-2-astra-high', label: 'GPT-6.2 Astra High', facts: 'High' },
  { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 High', facts: 'High' },
  { id: 'muse-wonder-high', label: 'Muse Wonder High', facts: 'High', unavailable: 'Not available in this preview' },
];

