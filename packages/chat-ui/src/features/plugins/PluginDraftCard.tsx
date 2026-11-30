import { useMemo, useState } from 'react';
import { Puzzle } from 'lucide-react';
import PluginEditor from './PluginEditor';
import type { PluginManifest } from './types';
export default function PluginDraftCard({ value, disabled }: { value: string; disabled: boolean }) {
  const [open, setOpen] = useState(false),
    [installed, setInstalled] = useState(false);
  const manifest = useMemo(() => {
    try {
      const m = JSON.parse(value) as PluginManifest;
      return m.version === 1 &&
        typeof m.name === 'string' &&
        typeof m.instructions === 'string' &&
        Array.isArray(m.skills)
        ? m
        : null;
    } catch {
      return null;
    }
  }, [value]);
  if (!manifest) return null;
  return (
    <section className="plugin-draft-card">
      <header>
        <Puzzle size={20} />
        <div>
          <strong>{manifest.name}</strong>
          <span>App draft · not installed</span>
        </div>
      </header>
      <p>{manifest.description}</p>
      <details>
        <summary>Review workflow instructions</summary>
        <p className="plugin-instructions">{manifest.instructions}</p>
        {manifest.skills.map((s) => (
          <div key={s.name}>
            <strong>{s.name}</strong>
            <p className="plugin-instructions">{s.instructions}</p>
          </div>
        ))}
      </details>
      <button
        className="primary-button"
        disabled={disabled || installed}
        onClick={() => setOpen(true)}
      >
        {installed ? 'Installed' : 'Review and install'}
      </button>
      {open && (
        <PluginEditor
          initialManifest={manifest}
          onClose={() => setOpen(false)}
          onInstalled={() => {
            setOpen(false);
            setInstalled(true);
            dispatchEvent(new Event('chat:plugins-changed'));
          }}
        />
      )}
    </section>
  );
}
