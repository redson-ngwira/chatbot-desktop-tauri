import { List, MoreVertical, Plus } from 'lucide-react';
import type { SelectedItem } from './ItemSectionBlock.tsx';

function PropRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="cm-customize-prop">
      <dt>
        <span className="cm-customize-prop-icons" aria-hidden="true">
          <List size={14} />
          <MoreVertical size={13} />
        </span>
        {label}
      </dt>
      <dd>{value}</dd>
    </div>
  );
}

/**
 * Properties detail rail (screenshot 22_55_47): opened by clicking a
 * Customize row, never by default. Shows the item's name/description
 * properties (with the Add property affordance) above its body text.
 */
export default function PropertiesRail({ selected }: { selected: SelectedItem }) {
  return (
    <div className="cm-customize-detail">
      <p className="cm-customize-detail-title">Properties</p>
      <dl className="cm-customize-props">
        <PropRow label="name" value={selected.item.name} />
        <PropRow label="description" value={selected.item.description} />
      </dl>
      <p className="cm-customize-addprop">
        <Plus size={14} aria-hidden="true" />
        Add property
      </p>
      <p className="cm-customize-body">{selected.item.body}</p>
    </div>
  );
}
