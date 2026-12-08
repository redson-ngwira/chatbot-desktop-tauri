import { useState } from 'react';
import { ChevronDown, ChevronRight, LoaderCircle, MoreHorizontal } from 'lucide-react';
import type { PlanBlock } from './fixtures.ts';
import { PLAN_BLOCKS, PLAN_CRUMBS, PLAN_TITLE } from './fixtures.ts';
import './panes.css';

export interface PlanDocPaneProps {
  crumbs?: string[];
  title?: string;
  blocks?: PlanBlock[];
  onBuild?: () => void;
}

function renderBlock(block: PlanBlock, i: number) {
  switch (block.kind) {
    case 'h2':
      return <h2 key={i}>{block.text}</h2>;
    case 'p':
      return <p key={i}>{block.text}</p>;
    case 'ol':
      return (
        <ol key={i}>
          {block.items.map((item) => (
            <li key={item.lead}>
              <strong>{item.lead}</strong>
              {item.rest}
            </li>
          ))}
        </ol>
      );
    case 'code':
      return (
        <div className="rp-plan-code" key={i}>
          {block.lines.map((line, li) => (
            <div key={li}>
              {line.map((tok, ti) => (
                <span key={ti} className={tok.c ? `rp-tok-${tok.c}` : undefined}>{tok.text}</span>
              ))}
              {line.length === 0 ? ' ' : null}
            </div>
          ))}
        </div>
      );
  }
}

/** Plan document: breadcrumb, prose/code blocks, orange Build action. */
export function PlanDocPane({
  crumbs = PLAN_CRUMBS,
  title = PLAN_TITLE,
  blocks = PLAN_BLOCKS,
  onBuild,
}: PlanDocPaneProps) {
  const [building, setBuilding] = useState(false);

  const build = () => {
    if (building) return;
    setBuilding(true);
    onBuild?.();
  };

  return (
    <div className="rp" aria-label={`Plan document: ${title}`}>
      <div className="rp-crumbs" aria-label="Breadcrumb">
        {crumbs.map((c, i) => (
          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            {i > 0 && <ChevronRight aria-hidden />}
            <span className={i === crumbs.length - 1 ? 'rp-crumb-last' : undefined}>{c}</span>
          </span>
        ))}
        <span className="rp-crumbs-spacer" />
        <button type="button" className="rp-autopill" aria-label="Build model picker"
          title="Model picker isn't available in this preview">
          Auto <ChevronDown aria-hidden />
        </button>
        <span className="rp-build-split">
          <button
            type="button"
            className="rp-btn rp-btn-orange rp-build-main"
            onClick={build}
            disabled={building || !onBuild}
            title={onBuild ? undefined : "Build isn't available in this preview"}
            aria-label="Build plan"
          >
            {building ? (
              <>
                <LoaderCircle aria-hidden className="rp-spin" /> Building…
              </>
            ) : (
              'Build'
            )}
          </button>
          <button type="button" className="rp-btn rp-btn-orange rp-build-chev" aria-label="Build options"
            title="Build options aren't available in this preview" disabled>
            <ChevronDown aria-hidden />
          </button>
        </span>
        <button type="button" className="rp-icon-btn" aria-label="Plan options"
          title="Plan options aren't available in this preview" disabled>
          <MoreHorizontal aria-hidden />
        </button>
      </div>

      <div className="rp-plan-scroll">
        <div className="rp-plan-body">
          {blocks.map(renderBlock)}
        </div>
      </div>
    </div>
  );
}
