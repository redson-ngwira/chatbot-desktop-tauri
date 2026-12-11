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

/**
 * Row action: "Installed" when present, an Add button when the
 * entry is installable from a marketplace, else the Local badge.
 */
export function AddButton({ plugin, onInstall }: {
  plugin: MarketplacePlugin;
  onInstall?: (plugin: MarketplacePlugin) => void;
}) {
  if (plugin.installed) return <span className="cm-mp-added">Installed</span>;
  if (onInstall && plugin.installMarketplacePath) {
    return (
      <button type="button" className="cm-mp-add-btn" onClick={() => onInstall(plugin)}
        aria-label={`Add ${plugin.name}`}>
        Add
      </button>
    );
  }
  return <span className="cm-mp-added">Local</span>;
}
