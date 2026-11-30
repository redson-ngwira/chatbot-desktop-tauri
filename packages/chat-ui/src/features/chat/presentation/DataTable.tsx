import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search } from 'lucide-react';
import type { PresentationBlock } from '../../../shared/lib/presentation';
import { downloadText } from '../../../shared/lib/api';
import { isNativeClient } from '../../../shared/lib/client';
import { tableCSV } from '../rendering/tableExport';

export default function DataTable({ block }: { block: PresentationBlock }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ column: number; direction: 1 | -1 } | null>(null);
  const [error, setError] = useState('');
  const webLayout = !isNativeClient();
  const columns = block.columns ?? [];
  const rows = useMemo(() => {
    const needle = query.toLocaleLowerCase();
    const filtered = (block.rows ?? []).filter((row) =>
      row.some((cell) => cell.toLocaleLowerCase().includes(needle)),
    );
    if (sort)
      filtered.sort(
        (a, b) =>
          a[sort.column].localeCompare(b[sort.column], undefined, { numeric: true }) *
          sort.direction,
      );
    return filtered;
  }, [block.rows, query, sort]);
  return (
    <section className={`visual-block visual-${block.type}${webLayout ? ' visual-table-web' : ''}`}>
      <div className="visual-toolbar">
        <h4>{block.title}</h4>
        <button
          type="button"
          className="icon-button"
          aria-label={`Download ${block.title} as CSV`}
          onClick={async () => {
            try {
              await downloadText(
                'response-data.csv',
                '\uFEFF' + tableCSV([columns, ...rows]),
                'text/csv;charset=utf-8',
              );
              setError('');
            } catch {
              setError('Download unavailable. Select the table to copy its contents.');
            }
          }}
        >
          <Download size={15} />
          {webLayout && 'CSV'}
        </button>
      </div>
      {block.rows && block.rows.length > 5 && (
        <label className="visual-filter">
          {webLayout ? <Search size={14} aria-hidden="true" /> : 'Filter rows'}
          <input
            type="search"
            aria-label={webLayout ? 'Filter rows' : undefined}
            value={query}
            maxLength={160}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find in this table…"
          />
        </label>
      )}
      {error && (
        <p role="status" className="field-help">
          {error}
        </p>
      )}
      <div className="visual-table-scroll" role="region" aria-label={block.title} tabIndex={0}>
        <table>
          <caption className="sr-only">{block.title}</caption>
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th
                  key={index}
                  scope="col"
                  aria-sort={
                    sort?.column === index
                      ? sort.direction === 1
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSort((current) =>
                        current?.column === index
                          ? current.direction === 1
                            ? { column: index, direction: -1 }
                            : null
                          : { column: index, direction: 1 },
                      )
                    }
                  >
                    {column}
                    {sort?.column === index ? (
                      sort.direction === 1 ? (
                        <ArrowUp size={12} />
                      ) : (
                        <ArrowDown size={12} />
                      )
                    ) : webLayout ? (
                      <ArrowUpDown size={12} className="table-sort-indicator" />
                    ) : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {row.map((cell, i) => (
                  <td key={i}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p className="field-help" role="status">
          No matching rows.
        </p>
      )}
      <p className="visual-caption">
        {rows.length} of {block.rows?.length ?? 0} rows
        {!webLayout && ' · Select a column heading to sort'}
      </p>
    </section>
  );
}
