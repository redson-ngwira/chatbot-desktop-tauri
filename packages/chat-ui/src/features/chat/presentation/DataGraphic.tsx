import BarChart from './BarChart';
import type { PresentationBlock } from '../../../shared/lib/presentation';

export default function DataGraphic({ block }: { block: PresentationBlock }) {
  const labels = block.labels ?? [];
  const values = block.values ?? [];
  const format = (value: number) =>
    `${value.toLocaleString(undefined, { maximumSignificantDigits: 15 })}${block.unit ? ` ${block.unit}` : ''}`;
  return (
    <section className={`visual-block visual-${block.type}`}>
      <h4>{block.title}</h4>
      {block.type === 'metrics' ? (
        <dl className="visual-metrics">
          {labels.map((label, index) => (
            <div key={index}>
              <dt>{label}</dt>
              <dd>{format(values[index])}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <BarChart block={block} />
      )}
    </section>
  );
}
