// Attachment tray (M-06…M-09/M-21/M-22 presentation): distinct
// chips for uploaded bytes vs referenced paths (folder chips count
// as 1), honest progress (real percent or explicit indeterminate),
// cancelled tiles with Retry/Dismiss, reorder via “More actions
// for {name}”, “+k hidden” overflow, one summary live region, and
// the gate banner rendered from the session verdict presentation.
import { useState } from 'react';
import { formatByteSize, resolveMediaSrc } from '../artifacts/mediaModel.ts';
import type { GatePresentation } from './ModalityGate.ts';
import {
  MAX_CONTEXT_FILES,
  canMoveEarlier,
  canMoveLater,
  capLine,
  grammarLabel,
  hiddenCount,
  includedCount,
  isReading,
  type TrayItem,
} from './trayModel.ts';
import './multimodal.css';

export type { TrayItem } from './trayModel.ts';
export { MAX_CONTEXT_FILES } from './trayModel.ts';

export interface AttachTrayProps {
  items: readonly TrayItem[];
  /** Fully remove an item; frees the cap immediately (M-06). */
  onRemove?(id: string): void;
  /** Abort an in-flight upload; the tile persists as cancelled (M-21). */
  onCancel?(id: string): void;
  /** Retry a cancelled tile (host re-validates admission, M-21). */
  onRetry?(id: string): void;
  /** Dismiss a cancelled tile; distinct from Remove (M-21). */
  onDismiss?(id: string): void;
  /** Replace… swaps only after the replacement validates (M-07). */
  onReplace?(id: string): void;
  onMove?(id: string, direction: 'earlier' | 'later'): void;
  /** Session-verdict presentation from ModalityGate.ts (M-01…M-03). */
  gate?: GatePresentation | null;
  /** Focus the model selector (known text-only refusal action). */
  onFocusModelSelector?(): void;
  /** One summary live-region text for the last batch (M-09). */
  summary?: string;
  /** Rail overflow: items beyond this render as “+k hidden”. */
  visibleLimit?: number;
}

function stateLabel(item: TrayItem): string {
  switch (item.state) {
    case 'queued': return 'Queued';
    case 'reading': return 'Reading…';
    case 'uploading': return 'Uploading…';
    case 'transcribing': return 'Transcribing';
    case 'cancelled': return 'Cancelled';
    case 'failed': return 'Failed';
    case 'ready': return 'Ready';
  }
}

function TrayThumb(props: { item: TrayItem }) {
  const [failed, setFailed] = useState(false);
  const { item } = props;
  const src = item.thumbnailSrc
    ?? (item.uploadId !== undefined || item.url !== undefined
      ? resolveMediaSrc({ kind: 'image', mime: item.mime ?? 'image/png', uploadId: item.uploadId, url: item.url }).src
      : undefined);
  const initial = item.name.trim().charAt(0).toUpperCase() || '?';
  if (src === undefined || failed) {
    return <span className="cm-multi-thumb-fallback" aria-hidden="true">{initial}</span>;
  }
  return (
    <img className="cm-multi-thumb" src={src} alt=""
      onError={() => setFailed(true)} />
  );
}

function TrayChip(props: {
  item: TrayItem;
  index: number;
  total: number;
  tray: AttachTrayProps;
}) {
  const { item, tray } = props;
  const [actionsOpen, setActionsOpen] = useState(false);
  const inFlight =
    item.state === 'uploading' || item.state === 'reading' ||
    item.state === 'transcribing' || item.state === 'queued';
  const percent = item.progressPercent ?? null;
  return (
    <li className={`cm-multi-chip cm-multi-chip--${item.grammar} cm-multi-chip--${item.state}`}>
      {item.kind === 'image' ? <TrayThumb item={item} /> : null}
      <span className="cm-multi-chip-main">
        <span className="cm-multi-chip-name" title={item.name}>{item.name}</span>
        <span className="cm-multi-chip-grammar">{grammarLabel(item.grammar)}</span>
        <span className="cm-multi-chip-state">
          {stateLabel(item)}
          {item.bytes !== undefined ? ` · ${formatByteSize(item.bytes)}` : ''}
          {item.pages !== undefined ? ` · ${item.pages} pages` : ''}
          {item.truncated === true ? ' · truncated — excerpt only' : ''}
          {item.readmissionRequired === true ? ' · retry re-checks admission' : ''}
        </span>
        {item.folder !== undefined ? (
          <span className="cm-multi-chip-folder">
            {item.folder.listed} listed of {item.folder.total} · {item.folder.excluded} excluded
          </span>
        ) : null}
        {item.estimateLabel !== undefined ? (
          <span className="cm-multi-chip-estimate">{item.estimateLabel}</span>
        ) : null}
        {inFlight ? (
          percent !== null && item.state === 'uploading' ? (
            <span className="cm-multi-progress" role="progressbar"
              aria-label={`Uploading ${item.name}`} aria-valuemin={0} aria-valuemax={100}
              aria-valuenow={percent}>
              <span className="cm-multi-progress-fill" style={{ width: `${percent}%` }} />
              <span className="cm-multi-progress-text">{percent}%</span>
            </span>
          ) : (
            <span className="cm-multi-progress cm-multi-progress--indeterminate"
              role="progressbar" aria-label={`${stateLabel(item)} ${item.name}`}>
              <span className="cm-multi-progress-text">{stateLabel(item)}</span>
            </span>
          )
        ) : null}
        {actionsOpen ? (
          <span className="cm-multi-chip-actions">
            <button type="button" className="cm-multi-mini"
              disabled={!canMoveEarlier(tray.items, item.id)}
              onClick={() => tray.onMove?.(item.id, 'earlier')}>
              Move earlier
            </button>
            <button type="button" className="cm-multi-mini"
              disabled={!canMoveLater(tray.items, item.id)}
              onClick={() => tray.onMove?.(item.id, 'later')}>
              Move later
            </button>
          </span>
        ) : null}
      </span>
      <span className="cm-multi-chip-controls">
        {inFlight && tray.onCancel !== undefined ? (
          <button type="button" className="cm-multi-mini"
            aria-label={`Cancel upload of ${item.name}`}
            onClick={() => tray.onCancel?.(item.id)}>
            Cancel upload
          </button>
        ) : null}
        {item.state === 'cancelled' ? (
          <>
            {tray.onRetry !== undefined ? (
              <button type="button" className="cm-multi-mini"
                aria-label={`Retry ${item.name}`}
                onClick={() => tray.onRetry?.(item.id)}>
                Retry
              </button>
            ) : null}
            {tray.onDismiss !== undefined ? (
              <button type="button" className="cm-multi-mini"
                aria-label={`Dismiss ${item.name}`}
                onClick={() => tray.onDismiss?.(item.id)}>
                Dismiss
              </button>
            ) : null}
          </>
        ) : null}
        {tray.onReplace !== undefined && item.state !== 'cancelled' ? (
          <button type="button" className="cm-multi-mini"
            aria-label={`Replace ${item.name}`}
            onClick={() => tray.onReplace?.(item.id)}>
            Replace…
          </button>
        ) : null}
        {tray.onMove !== undefined ? (
          <button type="button" className="cm-multi-mini"
            aria-label={`More actions for ${item.name}`}
            aria-expanded={actionsOpen}
            onClick={() => setActionsOpen((open) => !open)}>
            More actions
          </button>
        ) : null}
        {tray.onRemove !== undefined && item.state !== 'cancelled' ? (
          <button type="button" className="cm-multi-chip-x"
            aria-label={`Remove ${item.name}`}
            onClick={() => tray.onRemove?.(item.id)}>
            ×
          </button>
        ) : null}
      </span>
    </li>
  );
}

export function AttachTray(props: AttachTrayProps) {
  const { items, gate } = props;
  if (items.length === 0 && (gate === null || gate === undefined || gate.state === 'ok')) {
    return null;
  }
  const limit = props.visibleLimit ?? items.length;
  const visible = items.slice(0, Math.max(0, limit));
  const hidden = hiddenCount(items, visible.length);
  const atCap = includedCount(items) >= MAX_CONTEXT_FILES;
  const gateBlocked = gate !== null && gate !== undefined && gate.state === 'blocked';
  return (
    <div className="cm-multi-tray" data-reading={isReading(items) ? 'true' : 'false'}>
      {gateBlocked ? (
        <div className="cm-multi-gate" role="alert">
          <p>{gate.headline}</p>
          <ul className="cm-multi-gate-reasons">
            {gate.reasons.map((reason, i) => (
              <li key={`${reason.index}-${i}`}>{reason.reason}</li>
            ))}
          </ul>
          {gate.requiresConfirmToRemove ? (
            <p className="cm-multi-gate-confirm">
              Sending removes nothing automatically. To send without{' '}
              {gate.confirmRemove.map((r) => r.name).join(', ')}, confirm removing those
              attachments first.
            </p>
          ) : null}
          {props.onFocusModelSelector !== undefined ? (
            <button type="button" className="cm-multi-mini"
              onClick={() => props.onFocusModelSelector?.()}>
              Choose a model
            </button>
          ) : null}
        </div>
      ) : gate !== null && gate !== undefined && gate.state === 'convert' ? (
        <p className="cm-multi-gate-note" role="status">{gate.headline}</p>
      ) : null}
      {items.length > 0 ? (
        <ul className="cm-multi-chips" aria-label="Attachments">
          {visible.map((item, index) => (
            <TrayChip key={item.id} item={item} index={index}
              total={items.length} tray={props} />
          ))}
          {hidden > 0 ? (
            <li className="cm-multi-chip cm-multi-chip--overflow">+{hidden} hidden</li>
          ) : null}
        </ul>
      ) : null}
      <p className="cm-multi-summary" role="status" aria-live="polite">
        {props.summary ?? (atCap ? capLine(items) : '')}
      </p>
      {items.length > 0 ? (
        <p className="cm-multi-cap">{capLine(items)}</p>
      ) : null}
    </div>
  );
}
