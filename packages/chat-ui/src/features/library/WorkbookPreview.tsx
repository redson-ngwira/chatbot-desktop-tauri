import { useRef, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export type WorkbookSheet = {
  name: string;
  rows: string[][];
  truncated: boolean;
  formulas?: Record<string, string>;
};

type Cell = { row: number; col: number };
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
  const [cell, setCell] = useState<Cell>({ row: 0, col: 0 });
  const grid = useRef<HTMLTableElement>(null);
  const sheet = sheets[active];
  if (!sheet) return <p>No worksheets could be previewed.</p>;
  const columns = Math.max(1, ...sheet.rows.map((row) => row.length));
  const first = Math.floor(cell.row / PAGE_SIZE) * PAGE_SIZE;
  const rows = sheet.rows.slice(first, first + PAGE_SIZE);
  const address = columnName(cell.col) + (cell.row + 1);
  const formula = sheet.formulas?.[address];
  const value = sheet.rows[cell.row]?.[cell.col] ?? '';

  function navigate(event: KeyboardEvent<HTMLButtonElement>, row: number, col: number) {
    const offset: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const step = offset[event.key];
    if (!step) return;
    event.preventDefault();
    const nextRow = Math.max(0, Math.min(sheet.rows.length - 1, row + step[0]));
    const nextCol = Math.max(0, Math.min(columns - 1, col + step[1]));
    setCell({ row: nextRow, col: nextCol });
    requestAnimationFrame(() => {
      grid.current?.querySelector<HTMLButtonElement>(
        `button[data-cell="${nextRow}:${nextCol}"]`,
      )?.focus();
    });
  }

  return (
    <div className="workbook-preview">
      {rows.length > 0 && (
        <div className="workbook-formula-bar" aria-live="polite">
          <span className="workbook-address">{address}</span>
          <span className="workbook-cell-content">
            {formula ? `=${formula.replace(/^=/, '')}` : value || 'Empty cell'}
          </span>
          {formula && (
            <span className="workbook-saved-value">
              {value === '' ? 'No saved value' : `Saved value: ${value}`}
            </span>
          )}
        </div>
      )}
      <div
        className="library-sheet-scroll"
        role="region"
        aria-label={`${sheet.name} worksheet`}
      >
        <table className="workbook-grid" ref={grid}>
          <thead>
            <tr>
              <th scope="col"><span className="sr-only">Row</span></th>
              {Array.from({ length: columns }, (_, col) => (
                <th scope="col" key={col}>{columnName(col)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const rowIndex = first + index;
              return (
                <tr key={rowIndex}>
                  <th scope="row">{rowIndex + 1}</th>
                  {Array.from({ length: columns }, (_, col) => {
                    const position = columnName(col) + (rowIndex + 1);
                    const selected = rowIndex === cell.row && col === cell.col;
                    const expression = sheet.formulas?.[position];
                    const display = row[col] ?? '';
                    return (
                      <td key={col} data-selected={selected || undefined}>
                        <button
                          type="button"
                          className="workbook-cell"
                          tabIndex={selected ? 0 : -1}
                          data-cell={`${rowIndex}:${col}`}
                          aria-label={`${position}, ${display || (expression ? 'formula, no saved value' : 'empty')}`}
                          onClick={() => setCell({ row: rowIndex, col })}
                          onKeyDown={(event) => navigate(event, rowIndex, col)}
                        >
                          {display || (expression ? 'ƒ' : '')}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p>This worksheet is empty.</p>}
      </div>
      <div className="workbook-footer">
        <nav className="workbook-sheets" aria-label="Worksheets">
          {sheets.map(({ name }, index) => (
            <button
              key={name}
              type="button"
              aria-pressed={index === active}
              onClick={() => {
                setActive(index);
                setCell({ row: 0, col: 0 });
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
              disabled={!first}
              aria-label="Previous rows"
              onClick={() => setCell({ row: first - PAGE_SIZE, col: cell.col })}
            >
              <ChevronLeft size={16} />
            </button>
            <span aria-live="polite">{first + 1}–{first + rows.length} of {sheet.rows.length}</span>
            <button
              type="button"
              className="icon-button"
              disabled={first + rows.length >= sheet.rows.length}
              aria-label="Next rows"
              onClick={() => setCell({ row: first + PAGE_SIZE, col: cell.col })}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
