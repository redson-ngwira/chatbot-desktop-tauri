import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export type WorkbookSheet = { name: string; rows: string[][]; truncated: boolean };
const PAGE_SIZE = 25;

function columnName(index: number) {
  let name = '';
  for (let column = index + 1; column; column = Math.floor((column - 1) / 26)) {
    name = String.fromCharCode(65 + ((column - 1) % 26)) + name;
  }
  return name;
}

export default function WorkbookPreview({ sheets }: { sheets: WorkbookSheet[] }) {
  const [active, setActive] = useState(0);
  const [page, setPage] = useState(0);
  const sheet = sheets[active];
  if (!sheet) return <p>No worksheets could be previewed.</p>;
  const columns = Math.max(1, ...sheet.rows.map((row) => row.length));
  const first = page * PAGE_SIZE;
  const rows = sheet.rows.slice(first, first + PAGE_SIZE);
  return (
    <div className="workbook-preview">
      <div
        className="library-sheet-scroll"
        tabIndex={0}
        role="region"
        aria-label={`${sheet.name} worksheet`}
      >
        <table className="workbook-grid">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Row</span>
              </th>
              {Array.from({ length: columns }, (_, i) => (
                <th scope="col" key={i}>
                  {columnName(i)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={first + i}>
                <th scope="row">{first + i + 1}</th>
                {Array.from({ length: columns }, (_, j) => (
                  <td key={j}>{row[j] ?? ''}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p>This worksheet is empty.</p>}
      </div>
      <div className="workbook-footer">
        <nav className="workbook-sheets" aria-label="Worksheets">
          {sheets.map(({ name }, index) => (
            <button
              key={index}
              type="button"
              aria-pressed={index === active}
              onClick={() => {
                setActive(index);
                setPage(0);
              }}
            >
              {name}
            </button>
          ))}
        </nav>
        {sheet.rows.length > PAGE_SIZE && (
          <div className="workbook-paging">
            <button
              type="button"
              className="icon-button"
              disabled={!page}
              aria-label="Previous rows"
              onClick={() => setPage((value) => value - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span aria-live="polite">
              {first + 1}–{first + rows.length} of {sheet.rows.length}
            </span>
            <button
              type="button"
              className="icon-button"
              disabled={first + rows.length >= sheet.rows.length}
              aria-label="Next rows"
              onClick={() => setPage((value) => value + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
