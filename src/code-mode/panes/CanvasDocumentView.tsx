import type { CanvasBlock, CanvasDocument } from './canvasDocument.ts';
import { BarChart, Card, LineChart, Stack, Stat, Table } from './canvasUi.tsx';

function Block({ block }: { block: CanvasBlock }) {
  switch (block.type) {
    case 'text':
      return <Card title={block.title}><div className="cvp-document-text">{block.text}</div></Card>;
    case 'stat':
      return <Card><Stat label={block.title} value={block.value} /></Card>;
    case 'table': {
      const columns = block.columns.map((label, index) => ({ key: `column-${index}`, label }));
      const rows = block.rows.map((cells) =>
        Object.fromEntries(cells.map((cell, index) => {
          const value = cell === null ? '' : typeof cell === 'boolean' ? String(cell) : cell;
          return [columns[index].key, value];
        })));
      return <Table title={block.title} columns={columns} rows={rows} />;
    }
    case 'bar':
      return <BarChart title={block.title} labels={block.labels} series={[{ values: block.values }]} />;
    case 'line':
      return <LineChart title={block.title} labels={block.labels} series={[{ values: block.values }]} />;
  }
}

export default function CanvasDocumentView({ document }: { document: CanvasDocument }) {
  return (
    <Stack gap={12}>
      <h1 className="cvp-document-title">{document.title}</h1>
      {document.blocks.map((block, index) => <div key={index}
        data-canvas-block={`Block ${index + 1}: ${block.title || block.type}`}>
        <Block block={block} />
      </div>)}
    </Stack>
  );
}
