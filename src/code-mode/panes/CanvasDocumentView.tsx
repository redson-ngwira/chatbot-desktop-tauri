import type { CanvasBlock, CanvasDocument } from './canvasDocument.ts';
import {
  BarChart, Callout, Card, DonutChart, LineChart, Row, Stack, Stat, Table, TodoList,
} from './canvasUi.tsx';

function chartTitle(block: Extract<CanvasBlock, { type: 'bar' | 'line' | 'area' }>): string | undefined {
  if (!block.title) return undefined;
  return block.unit && !block.title.includes(block.unit) ? `${block.title} (${block.unit})` : block.title;
}

function Block({ block }: { block: CanvasBlock }) {
  switch (block.type) {
    case 'text':
      return <Card title={block.title} source={block.source}><div className="cvp-document-text">{block.text}</div></Card>;
    case 'heading':
      return block.level === 1
        ? <h1 className="cvp-document-title">{block.text}</h1>
        : block.level === 2 ? <h2 className="cvp-document-heading">{block.text}</h2>
        : <h3 className="cvp-document-heading">{block.text}</h3>;
    case 'divider':
      return <hr className="cvp-document-divider" />;
    case 'callout':
      return <Callout tone={block.tone} title={block.title}>{block.text}</Callout>;
    case 'stat':
      return <Card><Stat label={block.title} value={block.value} delta={block.delta} tone={block.tone} /></Card>;
    case 'stats':
      return (
        <Card title={block.title}>
          <Row gap={20} wrap>
            {block.items.map((item, i) => <Stat key={i} label={item.label} value={item.value} delta={item.delta} tone={item.tone} />)}
          </Row>
        </Card>
      );
    case 'table': {
      const columns = block.columns.map((label, index) => ({
        key: `column-${index}`, label,
        align: (block.align?.[index] as 'left' | 'right' | 'center' | undefined),
      }));
      const rows = block.rows.map((cells) =>
        Object.fromEntries(cells.map((cell, index) => {
          const value = cell === null ? '' : typeof cell === 'boolean' ? String(cell) : cell;
          return [columns[index].key, value];
        })));
      return <Table title={block.title} source={block.source} columns={columns} rows={rows} />;
    }
    case 'bar':
      return <BarChart title={chartTitle(block)} source={block.source} labels={block.labels}
        series={block.series} slo={block.referenceLines?.[0]?.value}
        sloLabel={block.referenceLines?.[0]?.label} />;
    case 'line':
    case 'area':
      return <LineChart title={chartTitle(block)} source={block.source} labels={block.labels}
        series={block.series} referenceLines={block.referenceLines} />;
    case 'donut':
      return <DonutChart title={block.title} source={block.source} data={block.data}
        centerLabel={block.centerLabel} centerValue={block.centerValue} />;
    case 'list':
      return (
        <Card title={block.title} source={block.source}>
          {block.ordered ? (
            <ol className="cvp-document-list">{block.items.map((item, i) => <li key={i}>{item}</li>)}</ol>
          ) : (
            <ul className="cvp-document-list">{block.items.map((item, i) => <li key={i}>{item}</li>)}</ul>
          )}
        </Card>
      );
    case 'todo':
      return <TodoList title={block.title} items={block.items} />;
  }
}

export default function CanvasDocumentView({ document }: { document: CanvasDocument }) {
  return (
    <Stack gap={12}>
      <h1 className="cvp-document-title">{document.title}</h1>
      {document.blocks.map((block, index) => <div key={index}
        data-canvas-block={`Block ${index + 1}: ${('title' in block && block.title) || block.type}`}>
        <Block block={block} />
      </div>)}
    </Stack>
  );
}
