// Walkthrough card (A-07): text-first completion summary —
// changed / verified / remaining sections linking evidence refs.
// No screenshot dependency: sections render from text alone, and
// A-10 captures appear only as stored-evidence slots (F20).

import { EvidenceMediaArtifact } from './EvidenceMediaArtifact.tsx';
import { walkthroughSections, type WalkthroughPayload } from './walkthroughModel.ts';
import './artifacts.css';

export interface WalkthroughArtifactProps {
  payload: WalkthroughPayload;
  onOpenFile?(path: string): void;
}

export function WalkthroughArtifact(props: WalkthroughArtifactProps) {
  const sections = walkthroughSections(props.payload);
  const empty = sections.every((s) => s.entries.length === 0);
  return (
    <div className="cm-art-walkthrough">
      {empty ? (
        <p className="cm-art-note" role="status">No walkthrough sections supplied yet — changed, verified, and remaining arrive as typed text.</p>
      ) : null}
      {sections.map((section) => (
        <section key={section.key} aria-label={section.label}>
          <h4 className="cm-art-section-head">{section.label}
            <span className="cm-art-count"> ({section.entries.length})</span>
          </h4>
          {section.entries.length === 0 ? (
            <p className="cm-art-note">Nothing listed.</p>
          ) : (
            <ul className="cm-art-list">
              {section.entries.map((entry, i) => (
                <li key={i}>
                  <span>{entry.text}</span>
                  {entry.ref !== undefined && entry.ref !== '' ? (
                    <span className="cm-art-badge" title="Evidence ref">ref {entry.ref}</span>
                  ) : null}
                  {entry.path !== undefined && entry.path !== '' ? (
                    <button type="button" className="cm-art-btn cm-art-btn--small"
                      disabled={props.onOpenFile === undefined}
                      title={props.onOpenFile === undefined ? 'Files seam not wired in this host.' : `Open ${entry.path}`}
                      onClick={() => props.onOpenFile?.(entry.path as string)}>
                      Open
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {props.payload.screenshots !== undefined && props.payload.screenshots.length > 0 ? (
        <div className="cm-art-evidence-slots" aria-label="Stored captures">
          {props.payload.screenshots.map((shot, i) => (
            <EvidenceMediaArtifact key={i} evidence={shot} onOpenFile={props.onOpenFile} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
