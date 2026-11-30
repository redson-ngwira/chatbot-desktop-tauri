import { useRef, useState, type ReactNode } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { downloadText } from '../../../shared/lib/api';
import { isNativeClient } from '../../../shared/lib/client';
import { tableCSV, tableTSV } from './tableExport';

export default function MarkdownTable({
  children,
  streaming,
}: {
  children?: ReactNode;
  streaming: boolean;
}) {
  const ref = useRef<HTMLTableElement>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const webLayout = !isNativeClient();
  function rows() {
    return Array.from(ref.current?.rows || [], (row) =>
      Array.from(row.cells, (cell) => cell.textContent || ''),
    );
  }
  return (
    <div className={webLayout ? 'markdown-table markdown-table-web' : 'markdown-table'}>
      <div className="table-scroll" role="region" aria-label="Response table" tabIndex={0}>
        <table ref={ref}>{children}</table>
      </div>
      <div className="table-toolbar">
        <div className="code-controls">
          <button
            className="icon-button"
            aria-label="Download table as CSV"
            disabled={streaming}
            onClick={async () => {
              try {
                await downloadText(
                  'table.csv',
                  '\uFEFF' + tableCSV(rows()),
                  'text/csv;charset=utf-8',
                );
                setError('');
              } catch {
                setError('Couldn’t download the table. Try copying it instead.');
              }
            }}
          >
            <Download size={14} />
            {webLayout && 'CSV'}
          </button>
          <button
            className="icon-button"
            aria-label={copied ? 'Table copied' : 'Copy table'}
            disabled={streaming}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(tableTSV(rows()));
                setCopied(true);
                setError('');
                setTimeout(() => setCopied(false), 1800);
              } catch {
                setError('Copy unavailable. Select the table to copy.');
              }
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {webLayout && (copied ? 'Copied' : 'Copy')}
          </button>
        </div>
      </div>
      {error && (
        <small role="status" className="table-action-error">
          {error}
        </small>
      )}
    </div>
  );
}
