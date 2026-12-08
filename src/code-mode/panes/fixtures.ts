// Fixture data for the panes (UI-first; replaced by bridge data later).
// Shared contract types are owned by the foundation agent in app/data.ts;
// re-exported here so pane callers have one wiring seam.
import type { ChatMessage, CodeDataSource, DiffLine } from '../app/data.ts';
import type { ChangeFile, EditorLine, Hunk, PaneTab, Tok, TokCls } from './paneModel.ts';

export type { ChatMessage, CodeDataSource, DiffLine };

const t = (text: string, c?: TokCls): Tok => (c ? { text, c } : { text });
const el = (no: number, toks: Tok[], kind: EditorLine['kind'] = 'ctx'): EditorLine => ({
  no,
  kind,
  sign: kind === 'add' ? '+' : kind === 'del' ? '-' : '',
  toks,
});

// ---- editor (tests/test_risk.py style, composed fixture) ----

export const EDITOR_CRUMBS = ['tests', 'test_risk.py'];

export const EDITOR_LINES: EditorLine[] = [
  el(58, [t('def', 'kw'), t(' '), t('test_blocks_when_max_positions_reached', 'fn'), t('() -> '), t('None', 'type'), t(':')]),
  el(59, []),
  el(60, [t('positions = [')]),
  el(61, [t('        '), t('Position', 'type'), t('(')]),
  el(62, [t('            ticket'), t('='), t('1', 'num'), t(',')]),
  el(63, [t('            symbol'), t('='), t('"GBPUSD"', 'str'), t(',')]),
  el(64, [t('            side'), t('='), t('Side.BUY'), t(',')]),
  el(65, [t('            volume'), t('='), t('0.1', 'num'), t(',')]),
  el(66, [t('            price_open'), t('='), t('1.25', 'num'), t(',')]),
  el(67, [t('            sl'), t('='), t('1.24', 'num'), t(',')]),
  el(68, [t('            tp'), t('='), t('1.26', 'num'), t(',')]),
  el(69, [t('            profit'), t('='), t('0.0', 'num'), t(',')]),
  el(70, [t('            magic'), t('='), t('7', 'num'), t(',')]),
  el(71, [t('        )')]),
  el(72, [t('    ]')]),
  el(73, [t('    signal = '), t('Signal', 'type'), t('(')]),
  el(74, [t('        side'), t('='), t('Side.BUY'), t(',')]),
  el(75, [t('        symbol'), t('='), t('"EURUSD"', 'str'), t(',')]),
  el(76, [t('        sl_distance'), t('='), t('0.001', 'num'), t(',')]),
  el(77, [t('        tp_distance'), t('='), t('0.002', 'num'), t(',')]),
  el(78, [t('    )')]),
  el(79, [t('    '), t('assert', 'kw'), t(' rm.'), t('evaluate', 'fn'), t('(signal, '), t('_account', 'fn'), t('(), positions, '), t('_symbol_info', 'fn'), t('()) '), t('is', 'kw'), t(' '), t('None', 'type')]),
];

// Markdown properties (screenshot 22_55_47 fixture).
export const MARKDOWN_PROPERTIES: { name: string; description: string }[] = [
  { name: 'name', description: 'gama' },
  { name: 'description', description: 'Describe when Agent should delegate to this subagent.' },
];

// ---- diff review fixture ----

export const DIFF_PATH = 'tests/test_risk.py';

export const DIFF_HUNKS: Hunk[] = [
  {
    id: 'hunk-1',
    header: '@@ -57,4 +57,16 @@ def test_blocks_when_max_positions_reached',
    lines: [
      { kind: 'ctx', text: 'def test_blocks_when_max_positions_reached() -> None:', oldNo: 57, newNo: 57 },
      { kind: 'del', text: '    positions = []', oldNo: 58 },
      { kind: 'add', text: '    positions = [', newNo: 58 },
      { kind: 'add', text: '        Position(ticket=1, symbol="GBPUSD", side=Side.BUY,', newNo: 59 },
      { kind: 'add', text: '                   volume=0.1, price_open=1.25, sl=1.24, tp=1.26,', newNo: 60 },
      { kind: 'add', text: '                   profit=0.0, magic=7)', newNo: 61 },
      { kind: 'add', text: '    ]', newNo: 62 },
      { kind: 'ctx', text: '    signal = Signal(side=Side.BUY, symbol="EURUSD",', oldNo: 59, newNo: 63 },
      { kind: 'ctx', text: '                    sl_distance=0.001, tp_distance=0.002)', oldNo: 60, newNo: 64 },
    ],
  },
  {
    id: 'hunk-2',
    header: '@@ -79,3 +91,12 @@ def test_blocks_existing_symbol_position',
    lines: [
      { kind: 'ctx', text: '    assert rm.evaluate(signal, _account(), positions, _symbol_info()) is None', oldNo: 79, newNo: 91 },
      { kind: 'del', text: '    assert rm.evaluate(signal, _account(), positions, _symbol_info()) is None', oldNo: 80 },
      { kind: 'add', text: '', newNo: 92 },
      { kind: 'add', text: 'def test_daily_loss_halt() -> None:', newNo: 93 },
      { kind: 'add', text: '    rm = RiskManager(RiskConfig(daily_loss_limit_pct=2.0))', newNo: 94 },
      { kind: 'add', text: '    now = datetime(2024, 6, 1, 10, 0, tzinfo=timezone.utc)', newNo: 95 },
      { kind: 'add', text: '    rm.update_daily_state(_account(10_000), now=now)', newNo: 96 },
      { kind: 'add', text: '    assert rm.evaluate(signal, _account(), [], _symbol_info()) is None', newNo: 97 },
    ],
  },
];

// ---- Changes review files (screenshots 00_08_13+: config/default.yaml
// new-file wash, strategies __init__, test_risk.py hunks) ----

export const CHANGES_FILES: ChangeFile[] = [
  {
    path: 'config/default.yaml',
    isNew: true,
    hunks: [
      {
        id: 'yaml-1',
        header: '',
        lines: [
          { kind: 'add', text: 'dry_run: true', newNo: 1 },
          { kind: 'add', text: 'poll_interval_seconds: 60', newNo: 2 },
          { kind: 'add', text: 'timeframe: M15', newNo: 3 },
          { kind: 'add', text: 'bars: 200', newNo: 4 },
          { kind: 'add', text: '', newNo: 5 },
          { kind: 'add', text: 'symbols:', newNo: 6 },
          { kind: 'add', text: '  - EURUSD', newNo: 7 },
          { kind: 'add', text: '  - GBPUSD', newNo: 8 },
          { kind: 'add', text: '', newNo: 9 },
          { kind: 'add', text: 'strategies:', newNo: 10 },
          { kind: 'add', text: '  EURUSD: ema_crossover', newNo: 11 },
          { kind: 'add', text: '  GBPUSD: rsi_mean_reversion', newNo: 12 },
        ],
      },
    ],
  },
  {
    path: 'src/strategies/__init__.py',
    isNew: true,
    hunks: [
      {
        id: 'init-1',
        header: '',
        lines: [
          { kind: 'add', text: '"""Pluggable trading strategies."""', newNo: 1 },
          { kind: 'add', text: '', newNo: 2 },
          { kind: 'add', text: 'from src.strategies.registry import get_strategy, list_strategies', newNo: 3 },
          { kind: 'add', text: '', newNo: 4 },
          { kind: 'add', text: '__all__ = ["get_strategy", "list_strategies"]', newNo: 5 },
        ],
      },
    ],
  },
  {
    path: DIFF_PATH,
    hunks: DIFF_HUNKS,
  },
];

// ---- default tabs ----

export const DEFAULT_TABS: PaneTab[] = [
  { id: 'tab-editor', label: 'test_risk.py', kind: 'editor', dirty: true },
  { id: 'tab-terminal', label: 'zsh', kind: 'terminal' },
  { id: 'tab-plan', label: 'MT5 Forex Bot', kind: 'plan' },
  { id: 'tab-browser', label: 'Browser', kind: 'browser' },
];

// ---- plan doc fixture (screenshot 23_07_49 style) ----

export type PlanBlock =
  | { kind: 'h2'; text: string }
  | { kind: 'p'; text: string }
  | { kind: 'ol'; items: { lead: string; rest: string }[] }
  | { kind: 'code'; lines: Tok[][] };

export const PLAN_CRUMBS = ['nsnx', 'Plans', 'MT5 Forex Bot'];
export const PLAN_TITLE = 'MT5 Forex Bot';

export const PLAN_BLOCKS: PlanBlock[] = [
  { kind: 'h2', text: 'Initial strategies (switchable)' },
  { kind: 'p', text: 'Ship three so switching is real from day one:' },
  {
    kind: 'ol',
    items: [
      { lead: 'EMA crossover', rest: ' — fast/slow EMA cross + ATR stop' },
      { lead: 'RSI mean reversion', rest: ' — oversold/overbought with trend filter' },
      { lead: 'Bollinger breakout', rest: ' — close outside band + volume/ATR filter' },
    ],
  },
  { kind: 'p', text: 'Active set in config, e.g.:' },
  {
    kind: 'code',
    lines: [
      [t('symbols', 'key'), t(':')],
      [t('  - '), t('EURUSD', 'val')],
      [t('  - '), t('GBPUSD', 'val')],
      [t('strategies', 'key'), t(':')],
      [t('  EURUSD'), t(': '), t('ema_crossover', 'val')],
      [t('  GBPUSD'), t(': '), t('rsi_mean_reversion', 'val')],
      [t('risk', 'key'), t(':')],
      [t('  risk_per_trade_pct'), t(': '), t('0.5', 'num')],
      [t('  max_positions'), t(': '), t('3', 'num')],
      [t('  daily_loss_limit_pct'), t(': '), t('2.0', 'num')],
      [t('dry_run'), t(': '), t('true', 'const')],
    ],
  },
  { kind: 'h2', text: 'Project layout' },
  {
    kind: 'p',
    text: 'A plugin-based architecture is best for swappable strategies. Each strategy implements a shared interface, with config files selecting the active one.',
  },
];

export const BROWSER_URL = 'http://127.0.0.1:5174/';
