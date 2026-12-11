// Composer context ring + usage tray (Cursor parity): a small
// circular gauge next to the prompt input; clicking opens the
// per-category token breakdown measured host-side. Estimates use
// the host's 3-bytes-per-token budget heuristic.
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { agentContextUsage, type ContextUsage } from '../bridge/ports/contextUsage.ts';
import { isTauriEnvironment } from '../app/tauriEnv.ts';
import './contextUsage.css';
import { formatTokens } from './contextUsageFormat.ts';

export { formatTokens } from './contextUsageFormat.ts';

const SECTION_COLORS: Record<string, string> = {
  system: '#9c9c94',
  tools: '#a855f7',
  rules: '#22a562',
  skills: '#f59e0b',
  mcp: '#ec4899',
  subagents: '#6ea8f2',
  conversation: '#f0524f',
};

export function ContextUsageRing({ root, sessionId, model }: {
  root: string | null;
  sessionId?: string | null;
  model?: string | null;
}) {
  const [usage, setUsage] = useState<ContextUsage | null>(null);
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState(false);
  const [error, setError] = useState('');
  const anchorRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let cancelled = false;
    if (!root || !isTauriEnvironment()) { setUsage(null); return; }
    void agentContextUsage({ root, sessionId, model })
      .then((next) => { if (!cancelled) { setUsage(next); setError(''); } })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [root, sessionId, model]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const percent = usage?.percent ?? null;
  const radius = 7;
  const circumference = 2 * Math.PI * radius;
  const arc = percent === null ? 0 : Math.min(100, percent) / 100;
  const stroke = percent === null ? 'var(--cm-faint, #9c9c94)'
    : percent >= 90 ? '#e5484d' : percent >= 70 ? '#d97706' : 'var(--cm-accent, #2f6fed)';
  const title = !root
    ? 'Context usage unavailable without a workspace'
    : percent !== null && usage
      ? `Context usage: ${Math.round(percent)}% full (~${formatTokens(usage.totalTokens)} / ${formatTokens(usage.windowTokens ?? 0)} tokens)`
      : `Context usage: ~${formatTokens(usage?.totalTokens ?? 0)} tokens (window unknown for this model)`;

  return (
    <span ref={anchorRef} className="cm-ctx-anchor">
      <button type="button" className="cm-ctx-ring-btn" aria-label={title} title={title}
        aria-expanded={open} disabled={!root}
        onClick={() => setOpen((v) => !v)}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="9" cy="9" r={radius} fill="none" strokeWidth="2.4"
            stroke="var(--cm-border, #e0e0dc)" />
          <circle cx="9" cy="9" r={radius} fill="none" strokeWidth="2.4" strokeLinecap="round"
            stroke={stroke} strokeDasharray={`${arc * circumference} ${circumference}`}
            transform="rotate(-90 9 9)" />
        </svg>
      </button>
      {open ? (
        <span className="cm-ctx-panel" role="dialog" aria-label="Context usage">
          <span className="cm-ctx-head">
            <span>Context Usage</span>
            <span className="cm-ctx-head-actions">
              <button type="button" onClick={() => setReport((v) => !v)}>
                {report ? 'Hide Report' : 'View Report'}
              </button>
              <button type="button" aria-label="Close context usage" onClick={() => setOpen(false)}>
                <X size={13} aria-hidden="true" />
              </button>
            </span>
          </span>
          {error ? <span className="cm-ctx-error" role="alert">{error}</span> : null}
          {!usage ? (
            <span className="cm-ctx-note">{root ? 'Loading context…' : 'Open a workspace to measure context.'}</span>
          ) : (
            <>
              <span className="cm-ctx-total-row">
                <span>{percent !== null ? `${Math.round(percent)}% Full` : 'Estimated'}</span>
                <span>
                  ~{formatTokens(usage.totalTokens)}
                  {usage.windowTokens !== null ? ` / ${formatTokens(usage.windowTokens)} Tokens` : ' tokens · window unknown'}
                </span>
              </span>
              <span className="cm-ctx-bar" aria-hidden="true">
                {usage.sections.filter((s) => s.tokens > 0).map((s) => (
                  <span key={s.key} style={{
                    width: `${usage.totalTokens > 0 ? (s.tokens / usage.totalTokens) * 100 : 0}%`,
                    background: SECTION_COLORS[s.key] ?? '#9c9c94',
                  }} />
                ))}
              </span>
              {usage.sections.filter((s) => s.tokens > 0).map((s) => (
                <span key={s.key} className="cm-ctx-row">
                  <span className="cm-ctx-chip" style={{ background: SECTION_COLORS[s.key] ?? '#9c9c94' }} aria-hidden="true" />
                  <span className="cm-ctx-label">{s.label}</span>
                  <span className="cm-ctx-value">{formatTokens(s.tokens)}</span>
                </span>
              ))}
              {report ? (
                <span className="cm-ctx-report">
                  <span>Rules: {usage.ruleFiles.length ? usage.ruleFiles.join(', ') : 'none'}</span>
                  <span>Skills: {usage.skillNames.length ? usage.skillNames.join(', ') : 'none'}</span>
                  <span>Conversation messages: {usage.conversationMessages}</span>
                  <span>Estimates at 3 bytes/token from host-assembled prompt parts; the backend prompt is proxied by the desktop prompt size.</span>
                </span>
              ) : null}
            </>
          )}
        </span>
      ) : null}
    </span>
  );
}
