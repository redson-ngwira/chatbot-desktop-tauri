import { useEffect, useState } from 'react';
import { BadgeCheck, Loader2, X } from 'lucide-react';
import { Button } from '../../ui/index.ts';
import type { MarketplacePlugin } from './marketplaceData.ts';

export interface InstallDialogProps {
  plugin: MarketplacePlugin;
  folderName: string;
  onClose(): void;
  onInstalled(pluginId: string): void;
}

type Phase = 'ready' | 'installing';

/**
 * Install scope dialog (screenshots 00_16_24+): "Add for Myself" vs
 * "Add to Project", then an installing state before the plugin flips
 * to installed. Preview-local: the install completes after a short
 * simulated delay and only changes this page's state.
 */
export default function InstallDialog({
  plugin, folderName, onClose, onInstalled,
}: InstallDialogProps) {
  const [scope, setScope] = useState<'mine' | 'project'>('mine');
  const [phase, setPhase] = useState<Phase>('ready');

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && phase === 'ready') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [phase, onClose]);

  const confirm = () => {
    if (phase !== 'ready') return;
    setPhase('installing');
    window.setTimeout(() => onInstalled(plugin.id), 900);
  };

  return (
    <div className="cm-install-overlay" role="presentation">
      <div
        className="cm-install-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`Add ${plugin.name}`}
      >
        <button
          type="button"
          className="cm-install-close"
          aria-label="Close"
          disabled={phase === 'installing'}
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
        <span
          className="cm-mp-tile cm-mp-tile--lg"
          style={{ background: plugin.hue }}
          aria-hidden="true"
        >
          {plugin.name.charAt(0)}
        </span>
        <h2 className="cm-install-name">{plugin.name}</h2>
        <p className="cm-install-meta">
          {plugin.publisher}
          {plugin.verified ? (
            <>
              {' · '}
              <BadgeCheck size={12} aria-hidden="true" />
              {' Verified by Redchats'}
            </>
          ) : null}
        </p>
        <p className="cm-install-desc">
          {plugin.detail?.description ?? plugin.description}
        </p>

        <div className="cm-install-options" role="radiogroup" aria-label="Install scope">
          <label className={`cm-install-option${scope === 'mine' ? ' is-selected' : ''}`}>
            <input
              type="radio"
              name="install-scope"
              checked={scope === 'mine'}
              disabled={phase === 'installing'}
              onChange={() => setScope('mine')}
            />
            <span className="cm-install-option-text">
              <span>Add for Myself</span>
              <span className="cm-install-option-sub">you@example.com</span>
            </span>
          </label>
          <label className={`cm-install-option${scope === 'project' ? ' is-selected' : ''}`}>
            <input
              type="radio"
              name="install-scope"
              checked={scope === 'project'}
              disabled={phase === 'installing'}
              onChange={() => setScope('project')}
            />
            <span className="cm-install-option-text">
              <span>Add to Project</span>
              <span className="cm-install-option-sub">{folderName}</span>
            </span>
          </label>
        </div>

        <div className="cm-install-actions">
          <Button
            variant="outline"
            size="sm"
            disabled={phase === 'installing'}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button size="sm" disabled={phase === 'installing'} onClick={confirm}>
            {phase === 'installing' ? (
              <>
                <Loader2 size={13} className="cm-install-spin" aria-hidden="true" />
                Installing…
              </>
            ) : (
              'Add Plugin'
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
