// A-10 screenshot/recording evidence card (storage half): states
// capture origin/path, time, dimensions/size, and the verbatim
// redaction note; opens ONLY through the files seam, never
// inline-executed. Capture itself is sequenced in PLAN F20
// (rust RP-U11 CSS-scale capture) — this card renders stored
// captures only and performs no capture.

import {
  EVIDENCE_REDACTION_NOTE, evidenceDisplayPath, formatByteSize,
  validateEvidenceMedia, type EvidenceMediaRef,
} from './mediaModel.ts';
import './artifacts.css';

export interface EvidenceMediaArtifactProps {
  evidence: EvidenceMediaRef;
  onOpenFile?(path: string): void;
}

export function EvidenceMediaArtifact(props: EvidenceMediaArtifactProps) {
  const ref = props.evidence;
  const verdict = validateEvidenceMedia(ref);
  const displayPath = evidenceDisplayPath(ref);
  return (
    <div className="cm-art-evidence" data-kind={ref.kind}>
      <p className="cm-art-evidence-head">
        <strong>{ref.kind === 'screenshot' ? 'Screenshot' : 'Recording'}</strong>
        <span className="cm-art-badge">{ref.mime ?? (ref.kind === 'screenshot' ? 'image/png' : 'video/webm')}</span>
      </p>
      <dl className="cm-art-facts">
        <div><dt>Stored at</dt><dd title={ref.path}>{displayPath}</dd></div>
        {ref.capturedAtMs !== undefined ? (
          <div><dt>Captured</dt><dd>{new Date(ref.capturedAtMs).toISOString()}</dd></div>
        ) : null}
        {ref.width !== undefined && ref.height !== undefined ? (
          <div><dt>Dimensions</dt><dd>{ref.width}×{ref.height}</dd></div>
        ) : null}
        <div><dt>Size</dt><dd>{formatByteSize(ref.byteSize)}</dd></div>
        {ref.durationSec !== undefined ? (
          <div><dt>Duration</dt><dd>{ref.durationSec} s</dd></div>
        ) : null}
        {ref.provenance !== undefined && ref.provenance !== '' ? (
          <div><dt>Provenance</dt><dd>{ref.provenance}</dd></div>
        ) : null}
      </dl>
      <p className="cm-art-note">
        Redaction: {EVIDENCE_REDACTION_NOTE} (query strings display as <code>?redacted</code>).
      </p>
      {!verdict.ok ? (
        <p className="cm-art-alert" role="alert">
          Over the capture cap — refused: {verdict.reasons.join(' ')}
        </p>
      ) : null}
      <div className="cm-art-actions">
        <button type="button" className="cm-art-btn" disabled={props.onOpenFile === undefined}
          title={props.onOpenFile === undefined ? 'Files seam not wired in this host.' : 'Open through the files seam (never inline-executed)'}
          onClick={() => props.onOpenFile?.(ref.path)}>
          Open via files
        </button>
        <span className="cm-art-note">Capture arrives in F20 (RP-U11); this slot renders stored captures only.</span>
      </div>
    </div>
  );
}
