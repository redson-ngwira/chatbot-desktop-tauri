// Neutralize spreadsheet formulas when exporting model-generated cell values.
function safeCell(value: string) {
  return /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
export function tableTSV(rows: string[][]): string {
  return rows
    .map((row) => row.map((v) => safeCell(v.replace(/[\t\r\n]/g, ' '))).join('\t'))
    .join('\n');
}
export function tableCSV(rows: string[][]): string {
  return rows
    .map((row) =>
      row
        .map((value) => {
          const safe = safeCell(value);
          return `"${safe.replace(/"/g, '""')}"`;
        })
        .join(','),
    )
    .join('\r\n');
}
