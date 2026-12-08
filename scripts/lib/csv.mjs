/** Minimal RFC 4180 CSV parser/serializer for release-control scripts. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field.length === 0) quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  if (quoted) throw new Error('Malformed CSV: unterminated quoted field');
  if (field.length || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row); }
  if (!rows.length) return [];
  const headers = rows.shift();
  if (new Set(headers).size !== headers.length) throw new Error('Malformed CSV: duplicate header');
  return rows.filter(values => values.some(value => value !== '')).map(values => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ''])));
}

export function stringifyCsv(rows, headers) {
  const cell = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  return [headers.map(cell).join(','), ...rows.map(row => headers.map(header => cell(row[header])).join(','))].join('\r\n') + '\r\n';
}
