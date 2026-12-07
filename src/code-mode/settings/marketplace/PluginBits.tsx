import { Check } from 'lucide-react';
import { Button } from '../../ui/index.ts';
import type { MarketplacePlugin } from './marketplaceData.ts';

/** Brand-colour initial tile standing in for a plugin logo mark. */
export function PluginTile({
  plugin, large = false,
}: {
  plugin: MarketplacePlugin;
  large?: boolean;
}) {
  return (
    <span
      className={`cm-mp-tile${large ? ' cm-mp-tile--lg' : ''}`}
      style={{ background: plugin.hue }}
      aria-hidden="true"
    >
      {plugin.name.charAt(0)}
    </span>
  );
}

/** Row Add action: opens the install dialog until installed. */
export function AddButton({
  plugin, added, onAdd,
}: {
  plugin: MarketplacePlugin;
  added: boolean;
  onAdd(plugin: MarketplacePlugin): void;
}) {
  if (added) {
    return (
      <Button variant="ghost" size="sm" className="cm-mp-added" disabled>
        <Check size={13} aria-hidden="true" />
        Added
      </Button>
    );
  }
  return (
    <Button
      variant="secondary"
      size="sm"
      className="cm-mp-add-btn"
      aria-label={`Add ${plugin.name}`}
      onClick={() => onAdd(plugin)}
    >
      Add
    </Button>
  );
}
