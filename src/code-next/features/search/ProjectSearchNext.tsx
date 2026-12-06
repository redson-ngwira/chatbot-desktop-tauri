import { useState } from 'react';
import { projectMatches } from '../../bridge/api';

/** Minimal project search (bridge-backed) — dedicated slice may replace this. */
export default function ProjectSearchNext({ root, directory, onOpen }: {
  root: string; directory: string; onOpen: (path: string, line: number) => void;
}) {
  const [draft, setDraft] = useState('');
  const [local, setLocal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<string>('');
  const [hits, setHits] = useState<{ path: string; line: number; excerpt: string }[]>([]);
  async function find() {
    const query = draft.trim();
    if (!root || !query || busy) return;
    setBusy(true);
    try {
      const result = await projectMatches({ projectRoot: root, directory: local ? directory : '', query });
      setHits(result.hits);
      setOutcome(`${result.hits.length} matches${result.limited ? ' (limit reached — narrow the search)' : ''}`);
    } catch (error) {
      setHits([]);
      setOutcome(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Search project source" style={{ padding: 'var(--cn-space-12)' }}>
      <h2>Search project source</h2>
      <form onSubmit={(e) => { e.preventDefault(); void find(); }} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input className="cn-input" type="search" aria-label="Search text" placeholder="Symbol or exact text"
          value={draft} maxLength={200} onChange={(e) => setDraft(e.target.value)} />
        <button className="cn-btn" type="submit" disabled={busy || !root || !draft.trim()}>Find</button>
        {directory && (
          <label><input type="checkbox" checked={local} onChange={(e) => setLocal(e.target.checked)} /> In {directory}</label>
        )}
      </form>
      <p role="status">{busy ? 'Searching project…' : outcome}</p>
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 4 }}>
        {hits.map((hit) => (
          <li key={`${hit.path}:${hit.line}`}>
            <button type="button" className="cn-btn cn-btn--ghost" onClick={() => onOpen(hit.path, hit.line)}>
              <strong>{hit.path}:{hit.line}</strong> <code>{hit.excerpt}</code>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
