import { invoke } from '@tauri-apps/api/core';
import { useRef, useState } from 'react';
import { Search } from 'lucide-react';

type Hit = { path: string; line: number; excerpt: string };
type Results = { hits: Hit[]; partialFiles: string[]; limited: boolean };

export default function ProjectSearch({ root, directory, onOpen }: {
  root: string;
  directory: string;
  onOpen: (path: string, line: number) => void;
}) {
  const [draft, setDraft] = useState('');
  const [local, setLocal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ result?: Results; error?: string }>();
  const inFlight = useRef(false);

  async function find() {
    const query = draft.trim();
    if (!root || !query || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setOutcome(undefined);
    try {
      const result = await invoke<Results>('code_project_matches', { projectRoot: root, directory: local ? directory : '', query });
      setOutcome({ result });
    } catch (error) {
      setOutcome({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <section className="code-checks-pane code-project-search" aria-label="Search project source">
    <h2>Search project source</h2>
    <form onSubmit={(event) => { event.preventDefault(); void find(); }}>
      <label><Search size={15} aria-hidden /><input type="search" autoFocus aria-label="Search text"
        placeholder="Symbol or exact text" value={draft} maxLength={200} onChange={(event) => setDraft(event.target.value)} /></label>
      <button type="submit" disabled={busy || !root || !draft.trim()}>Find</button>
      {directory && <label><input type="checkbox" checked={local} onChange={(event) => setLocal(event.target.checked)} /> Search in {directory}</label>}
    </form>
    <p role="status">{busy ? 'Searching project…' : outcome?.result ? `${outcome.result.hits.length} matches` : ''}</p>
    {outcome?.error && <p role="alert">{outcome.error}</p>}
    {outcome?.result && <>
      {outcome.result.limited && <p>Narrow your search to see more results.</p>}
      {outcome.result.partialFiles.length > 0 && <details><summary>Large files searched in part</summary>
        <ul>{outcome.result.partialFiles.map((path) => <li key={path}>{path}</li>)}</ul>
      </details>}
      <ul className="code-source-results">
        {outcome.result.hits.map(({ path, line, excerpt }) => <li key={`${path}:${line}`}>
          <button type="button" onClick={() => onOpen(path, line)}>
            <strong>{path}:{line}</strong><code>{excerpt}</code>
          </button>
        </li>)}
      </ul>
    </>}
  </section>;
}
