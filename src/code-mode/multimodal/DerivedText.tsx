// Provenance-labelled derived-text cards (M-15/M-28 presentation):
// each card sits beside its original showing filename, method
// (vlm-summary labelled as derived), page/range, truncation,
// revision/extractor, manifest counts, the untrusted-content
// label, secrets/hidden-text warnings, and the exact payload text
// (preview = payload). Citation jumps emit files-viewer seam
// props only; bbox verification is M-29/B-CAT.
import { useState } from 'react';
import {
  buildDerivedTextCard,
  citationSeamProps,
  type DerivedTextCardInput,
  type DerivedTextDisplay,
} from './derivedTextModel.ts';
import './multimodal.css';

export interface CitationJumpSeam {
  citationLabel: string;
  highlightLine: number;
}

export interface DerivedTextProps {
  /** Beside-original cards; raw inputs are built through the model. */
  cards: readonly (DerivedTextCardInput | DerivedTextDisplay)[];
  originalName?: string;
  /** Files viewer seam (F-20): label + highlight line, no viewer here. */
  onCitationJump?(seam: CitationJumpSeam): void;
  /** Line the citation highlights in the viewer (host-mapped). */
  highlightLine?: number;
}

function isDisplay(card: DerivedTextCardInput | DerivedTextDisplay): card is DerivedTextDisplay {
  return (card as DerivedTextDisplay).previewEqualsPayload === true;
}

function DerivedTextCard(props: {
  card: DerivedTextDisplay;
  showText: boolean;
  onToggle(): void;
  onCitationJump?: (seam: CitationJumpSeam) => void;
  highlightLine: number;
}) {
  const { card } = props;
  const isSummary = card.methodLabel.startsWith('VLM summary');
  return (
    <article className={`cm-multi-derived${isSummary ? ' cm-multi-derived--vlm' : ''}`}>
      <p className="cm-multi-derived-head">
        <strong>{card.filename}</strong>
        <span> · {card.methodLabel}</span>
        {card.rangeLabel !== undefined ? <span> · {card.rangeLabel}</span> : null}
      </p>
      <p className="cm-multi-derived-meta">
        {card.truncationLabel !== undefined ? <span>{card.truncationLabel} · </span> : null}
        {card.revisionLabel !== undefined ? <span>{card.revisionLabel} · </span> : null}
        {card.extractorLabel !== undefined ? <span>{card.extractorLabel} · </span> : null}
        {card.notesLabel !== undefined ? <span>{card.notesLabel} · </span> : null}
        {card.formulasLabel !== undefined ? <span>{card.formulasLabel} · </span> : null}
        <span className="cm-multi-derived-untrusted">{card.untrustedLabel}</span>
      </p>
      {card.countsLabel !== undefined ? (
        <p className="cm-multi-derived-counts">{card.countsLabel}</p>
      ) : null}
      {card.hiddenTextWarning !== undefined ? (
        <p className="cm-multi-derived-warning" role="alert">{card.hiddenTextWarning}</p>
      ) : null}
      {card.secretsWarning !== undefined ? (
        <p className="cm-multi-derived-warning" role="alert">{card.secretsWarning}</p>
      ) : null}
      {card.citation !== undefined ? (
        <p className="cm-multi-derived-citation">
          <span>
            [{card.citation.filename} · p.{card.citation.logicalPage}]
            {card.citation.printedFolio !== undefined &&
            card.citation.printedFolio !== card.citation.logicalPage
              ? ` (p. ${card.citation.logicalPage} of the PDF, printed p. ${card.citation.printedFolio})`
              : ''}
          </span>
          {props.onCitationJump !== undefined ? (
            <button type="button" className="cm-multi-mini"
              aria-label={`Show citation in ${card.citation.filename}`}
              onClick={() =>
                props.onCitationJump?.(
                  citationSeamProps(card.citation!, props.highlightLine),
                )}>
              Show in document
            </button>
          ) : null}
        </p>
      ) : null}
      <button type="button" className="cm-multi-mini"
        aria-expanded={props.showText}
        onClick={() => props.onToggle()}>
        {props.showText ? 'Hide derived text' : 'Show derived text (exactly what is sent)'}
      </button>
      {props.showText ? (
        <pre className="cm-multi-derived-text">{card.text}</pre>
      ) : null}
    </article>
  );
}

export function DerivedText(props: DerivedTextProps) {
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  if (props.cards.length === 0) return null;
  const highlightLine = props.highlightLine ?? 1;
  const toggle = (index: number): void => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };
  return (
    <section className="cm-multi-derived-list" aria-label="Derived text">
      {props.originalName !== undefined ? (
        <p className="cm-multi-derived-original">
          Beside the original: <strong>{props.originalName}</strong>
        </p>
      ) : null}
      {props.cards.map((raw, i) => {
        const card = isDisplay(raw) ? raw : buildDerivedTextCard(raw);
        return (
          <DerivedTextCard
            key={`${card.filename}-${i}`}
            card={card}
            showText={expanded.has(i)}
            onToggle={() => toggle(i)}
            {...(props.onCitationJump !== undefined
              ? { onCitationJump: props.onCitationJump }
              : {})}
            highlightLine={highlightLine}
          />
        );
      })}
    </section>
  );
}
