import { useState } from 'react';
import { Check, Copy, List, MoreVertical } from 'lucide-react';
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
 * Properties detail rail: opened by clicking a Customize row, never
 * by default. Shows the item's real name/description/path properties
 * (path copied via the webview clipboard when the host provides one)
 * above its body text.
 */
export default function PropertiesRail({ selected }: { selected: SelectedItem }) {
  const [copied, setCopied] = useState(false);
  const item = selected.item;

  const copyPath = () => {
    if (!item.path) return;
    void navigator.clipboard?.writeText(item.path).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  return (
    <div className="cm-customize-detail">
      <p className="cm-customize-detail-title">Properties</p>
      <dl className="cm-customize-props">
        <PropRow label="name" value={item.name} />
        <PropRow label="description" value={item.description} />
        {item.path ? <PropRow label="path" value={item.path} /> : null}
      </dl>
      {item.path ? (
        <button
          type="button"
          className="cm-customize-addprop"
          onClick={copyPath}
        >
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy path'}
        </button>
      ) : null}
      <p className="cm-customize-body">{item.body}</p>
    </div>
  );
}
