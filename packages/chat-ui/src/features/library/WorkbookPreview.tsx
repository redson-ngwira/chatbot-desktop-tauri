import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Printer } from 'lucide-react';
import './workbook-preview.css';

export type WorkbookSheet = {
  name: string;
  rows: string[][];
  truncated: boolean;
  formulas?: Record<string, string>;
  cellStyles?: Record<string, number>;
  styles?: Record<number, SheetStyle>;
  columnWidths?: number[];
  merges?: string[];
  printArea?: string;
};

type SheetStyle = {
  fill?: string;
  color?: string;
  size?: number;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  wrap?: boolean;
};

type Cell = { row: number; col: number };
type Merge = Cell & { lastRow: number; lastCol: number };
const firstCell: Cell = { row: 0, col: 0 };

function columnName(index: number) {
  let name = '';
  for (let column = index + 1; column; column = Math.floor((column - 1) / 26)) {
    name = String.fromCharCode(65 + ((column - 1) % 26)) + name;
  }
  return name;
}

function position(address: string) {
  const match = /^([A-Z]{1,2})([1-9][0-9]{0,2})$/.exec(address);
  if (!match) return;
  let col = 0;
  for (const letter of match[1]) col = col * 26 + letter.charCodeAt(0) - 64;
  return { row: Number(match[2]) - 1, col: col - 1 };
}

function mergeMap(sheet: WorkbookSheet | undefined, cols: number) {
  const merged = new Map<string, Merge>();
  if (!sheet) return merged;
  for (const ref of sheet.merges ?? []) {
    const [first, last] = ref.split(':');
    const start = position(first);
    const end = position(last ?? '');
    if (!start || !end || end.row >= sheet.rows.length || end.col >= cols) continue;
    const merge = { ...start, lastRow: end.row, lastCol: end.col };
    for (let row = start.row; row <= end.row; row++) {
      for (let col = start.col; col <= end.col; col++) merged.set(`${row}:${col}`, merge);
    }
  }
  return merged;
}

function rgb(color: string | undefined) {
  return color && /^[a-f0-9]{6}$/i.test(color) ? `#${color}` : undefined;
}

function renderStyle(style: SheetStyle | undefined, display: string): CSSProperties {
  const numeric = /^-?(?:[\d,.]+%?|[$€£][\d,.]+)$/.test(display.trim());
  return {
    backgroundColor: rgb(style?.fill),
    color: rgb(style?.color),
    fontSize: style?.size && style.size >= 8 && style.size <= 72 ? `${style.size}pt` : undefined,
    fontWeight: style?.bold ? 700 : undefined,
    fontStyle: style?.italic ? 'italic' : undefined,
    textAlign: style?.align || (numeric ? 'end' : 'start'),
    whiteSpace: style?.wrap ? 'pre-wrap' : undefined,
  };
}

export default function WorkbookPreview({
  sheets,
  csv = false,
}: {
  sheets: WorkbookSheet[];
  csv?: boolean;
}) {
  const [active, setActive] = useState(0);
  const [cell, setCell] = useState<Cell>(firstCell);
  const grid = useRef<HTMLTableElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const sheet = sheets[active] ?? sheets[0];
  const columns = Math.max(
    1,
    sheet?.columnWidths?.length ?? 0,
    ...(sheet?.rows.map((row) => row.length) ?? []),
  );
  const merges = useMemo(() => mergeMap(sheet, columns), [sheet, columns]);
  const names = Array.from({ length: columns }, (_, col) => columnName(col));
  if (!sheet) return <p>No worksheets could be previewed.</p>;
  const address = names[cell.col] + (cell.row + 1);
  const formula = sheet.formulas?.[address];
  const value = sheet.rows[cell.row]?.[cell.col] ?? '';

  function navigate(event: KeyboardEvent<HTMLButtonElement>, row: number, col: number) {
    if (!sheet) return;
    const move: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const delta = move[event.key];
    if (!delta) return;
    event.preventDefault();
    const merge = merges.get(`${row}:${col}`);
    const nextRow = Math.max(
      0,
      Math.min(sheet.rows.length - 1, (delta[0] > 0 ? (merge?.lastRow ?? row) : row) + delta[0]),
    );
    const nextCol = Math.max(
      0,
      Math.min(columns - 1, (delta[1] > 0 ? (merge?.lastCol ?? col) : col) + delta[1]),
    );
    const target = merges.get(`${nextRow}:${nextCol}`) ?? { row: nextRow, col: nextCol };
    setCell(target);
    requestAnimationFrame(() => {
      grid.current
        ?.querySelector<HTMLButtonElement>(`button[data-cell="${target.row}:${target.col}"]`)
        ?.focus();
    });
  }

  return (
    <div className="workbook-preview">
      <div className="workbook-formula-bar" aria-live="polite">
        <span className="workbook-address">{address}</span>
        {!csv && (
          <span className="workbook-fx" aria-hidden>
            ƒx
          </span>
        )}
        <span className="workbook-cell-content">
          {formula ? `=${formula.replace(/^=/, '')}` : value || 'Empty cell'}
        </span>
        {formula && (
          <span className="workbook-saved-value">{value === '' ? 'No saved value' : value}</span>
        )}
      </div>
      <div
        className="workbook-scroll"
        role="region"
        aria-label={`${sheet.name} worksheet`}
        ref={scroller}
      >
        <table className="workbook-grid" ref={grid}>
          <colgroup>
            <col style={{ width: 36 }} />
            {names.map((name, index) => (
              <col
                key={name}
                style={{
                  width: Math.max(62, Math.min(480, (sheet.columnWidths?.[index] ?? 12) * 7 + 12)),
                }}
              />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Row</span>
              </th>
              {names.map((name) => (
                <th scope="col" key={name}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                <th scope="row">{rowIndex + 1}</th>
                {names.map((name, col) => {
                  const key = `${rowIndex}:${col}`;
                  const merge = merges.get(key);
                  if (merge && (merge.row !== rowIndex || merge.col !== col)) return null;
                  const cellAddress = name + (rowIndex + 1);
                  const selected = rowIndex === cell.row && col === cell.col;
                  const expression = sheet.formulas?.[cellAddress];
                  const display = row[col] ?? '';
                  const format = sheet.styles?.[sheet.cellStyles?.[cellAddress] ?? -1];
                  return (
                    <td
                      key={key}
                      data-selected={selected || undefined}
                      rowSpan={merge ? merge.lastRow - rowIndex + 1 : undefined}
                      colSpan={merge ? merge.lastCol - col + 1 : undefined}
                    >
                      <button
                        type="button"
                        className="workbook-cell"
                        style={renderStyle(format, display)}
                        tabIndex={selected ? 0 : -1}
                        data-cell={key}
                        aria-label={`${cellAddress}, ${display || (expression ? 'formula, no saved value' : 'empty')}`}
                        title={display || expression}
                        onClick={() => setCell({ row: rowIndex, col })}
                        onKeyDown={(event) => navigate(event, rowIndex, col)}
                      >
                        {display || (expression ? 'ƒ' : '')}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!sheet.rows.length && <p className="workbook-empty">This worksheet is empty.</p>}
      </div>
      {!csv && (
        <div className="workbook-footer">
          <nav className="workbook-sheets" aria-label="Worksheets">
            {sheets.map(({ name }, index) => (
              <button
                key={name}
                type="button"
                aria-pressed={index === active}
                onClick={() => {
                  setActive(index);
                  setCell(firstCell);
                  scroller.current?.scrollTo(0, 0);
                }}
              >
                {name}
              </button>
            ))}
          </nav>
          {sheet.printArea && (
            <span className="workbook-print" title={`Print area ${sheet.printArea}`}>
              <Printer size={14} aria-hidden /> <span>{sheet.printArea}</span>
            </span>
          )}
        </div>
      )}
      {sheet.truncated && (
        <small className="workbook-limit">Download the file to see all rows and columns.</small>
      )}
    </div>
  );
}
