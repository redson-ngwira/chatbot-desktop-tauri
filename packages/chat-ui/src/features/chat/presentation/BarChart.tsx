import { useId } from 'react';
import type { PresentationBlock } from '../../../shared/lib/presentation';

// Deterministic SVG: no model-written executable chart specification.
function tickStep(span: number) {
  const raw = span / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw || 1));
  const fraction = raw / magnitude;
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * magnitude;
}
export default function BarChart({ block }: { block: PresentationBlock }) {
  const id = useId();
  const labels = block.labels ?? [],
    values = block.values ?? [];
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values);
  const step = tickStep(high - low || 1);
  const min = Math.floor(low / step) * step,
    max = Math.ceil((high || (low === 0 ? 1 : 0)) / step) * step;
  const range = max - min || 1;
  const width = Math.max(560, labels.length * 76 + 88),
    height = 330;
  const left = 76,
    right = width - 16,
    top = 28,
    bottom = 258;
  const y = (value: number) => bottom - ((value - min) / range) * (bottom - top);
  const cell = (right - left) / Math.max(labels.length, 1);
  const barWidth = Math.min(56, cell * 0.65);
  const format = (value: number) =>
    new Intl.NumberFormat(undefined, { maximumSignificantDigits: 6 }).format(value);
  const axisFormat = (value: number) =>
    new Intl.NumberFormat(undefined, { notation: 'compact', maximumSignificantDigits: 3 }).format(
      value,
    );
  const ticks = Array.from({ length: Math.round(range / step) + 1 }, (_, i) => min + i * step);
  return (
    <figure className="answer-bar-chart">
      {block.unit && <p className="chart-unit">{block.unit}</p>}
      <div
        className="chart-scroll"
        tabIndex={0}
        aria-label="Chart; scroll horizontally for additional categories"
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ minWidth: labels.length > 6 ? width : undefined }}
          role="img"
          aria-labelledby={`${id}-title ${id}-desc`}
        >
          <title id={`${id}-title`}>{block.title}</title>
          <desc id={`${id}-desc`}>
            Bar chart comparing {labels.length} categories. Exact values are available in the data
            table below.
          </desc>
          {ticks.map((tick, i) => (
            <g key={i}>
              <line
                x1={left}
                x2={right}
                y1={y(tick)}
                y2={y(tick)}
                className={Math.abs(tick) < step / 100 ? 'chart-baseline' : 'chart-gridline'}
              />
              <text x={left - 10} y={y(tick) + 4} textAnchor="end" className="chart-tick">
                {axisFormat(tick)}
              </text>
            </g>
          ))}
          {labels.map((label, i) => {
            const value = values[i],
              x = left + i * cell + cell / 2;
            return (
              <g key={i}>
                <title>
                  {label}: {format(value)} {block.unit}
                </title>
                <rect
                  x={x - barWidth / 2}
                  y={Math.min(y(value), y(0))}
                  width={barWidth}
                  height={Math.abs(y(value) - y(0))}
                  rx={3}
                  className={value < 0 ? 'chart-column negative' : 'chart-column'}
                />
                <text
                  x={x}
                  y={value >= 0 ? y(value) - 8 : y(value) + 16}
                  textAnchor="middle"
                  className="chart-value"
                >
                  {axisFormat(value)}
                </text>
                <text x={x} y={bottom + 24} textAnchor="middle" className="chart-tick">
                  {label.length > 11 ? `${label.slice(0, 10)}…` : label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <details className="chart-data">
        <summary>View chart data</summary>
        <table>
          <caption>
            {block.title}
            {block.unit ? ` (${block.unit})` : ''}
          </caption>
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">Value</th>
            </tr>
          </thead>
          <tbody>
            {labels.map((label, i) => (
              <tr key={i}>
                <th scope="row">{label}</th>
                <td>
                  {format(values[i])}
                  {block.unit ? ` ${block.unit}` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
