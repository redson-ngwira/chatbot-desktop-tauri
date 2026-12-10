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

/** Local badge: the host has no install path, so no Add action is offered. */
export function AddButton({ plugin }: { plugin: MarketplacePlugin }) {
  void plugin;
  return <span className="cm-mp-added">Local</span>;
}
