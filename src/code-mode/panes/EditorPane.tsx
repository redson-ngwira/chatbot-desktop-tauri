import { ChevronRight, FileCode2, Plus } from 'lucide-react';
import type { EditorLine, Tok } from './paneModel.ts';
import { EDITOR_CRUMBS, EDITOR_LINES, MARKDOWN_PROPERTIES } from './fixtures.ts';
import './panes.css';

export interface EditorPaneProps {
  crumbs?: string[];
  lines?: EditorLine[];
  /** Show +/- gutter signs (diff mode). */
  diff?: boolean;
  selectedNo?: number;
  /** Markdown front-matter style properties block (screenshot 22_55_47). */
  properties?: { name: string; description: string }[];
}

function renderToks(toks: Tok[]) {
  return toks.map((tok, i) => (
    <span key={i} className={tok.c ? `rp-tok-${tok.c}` : undefined}>{tok.text}</span>
  ));
}

/** Breadcrumb + numbered code pane; diff mode adds +/- signs and washes. */
export function EditorPane({
  crumbs = EDITOR_CRUMBS,
  lines = EDITOR_LINES,
  diff = false,
  selectedNo,
  properties,
}: EditorPaneProps) {
  return (
    <div className="rp" aria-label="Editor">
      <div className="rp-crumbs" aria-label="Breadcrumb">
        {crumbs.map((c, i) => (
          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            {i > 0 && <ChevronRight aria-hidden />}
            <span className={i === crumbs.length - 1 ? 'rp-crumb-last' : undefined}>{c}</span>
          </span>
        ))}
      </div>

      {properties && properties.length > 0 && (
        <div className="rp-props" aria-label="Properties">
          <div className="rp-props-title">Properties</div>
          {properties.map((p) => (
            <div className="rp-prop-row" key={p.name}>
              <span className="rp-prop-key">{p.name}</span>
              <span>{p.description}</span>
            </div>
          ))}
          <button type="button" className="rp-prop-add">
            <Plus aria-hidden style={{ width: 12, height: 12, verticalAlign: -2 }} /> Add property
          </button>
        </div>
      )}

      {lines.length === 0 ? (
        <div className="rp-empty">
          <FileCode2 aria-hidden />
          <span>No file open</span>
        </div>
      ) : (
        <div className="rp-code-scroll">
          <div className="rp-code" role="presentation">
            {lines.map((line, i) => (
              <div
                key={`${line.no}-${i}`}
                className={`rp-line${line.no === selectedNo ? ' is-selected' : ''}${
                  diff && line.kind === 'add' ? ' is-add' : diff && line.kind === 'del' ? ' is-del' : ''
                }`}
              >
                <span className="rp-gutter">{line.no}</span>
                {diff && <span className="rp-sign">{line.sign || ' '}</span>}
                <span>{renderToks(line.toks)}{line.toks.length === 0 ? ' ' : null}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export { MARKDOWN_PROPERTIES };
