// Bulk fundamentals downloads can be CSV even when the response headers are generic.
// Existing JSON arrays and single-row objects retain their original value types.
export function parseFmpBulkRows(body) {
  const text = body.replace(/^\uFEFF/, '');
  const first = text.trimStart()[0];
  if (first === '[' || first === '{') return JSON.parse(text);

  let headers;
  const records = [];
  let fields = [];
  let value = '';
  let quoted = false;
  let closed = false;

  function finishField() {
    fields.push(value);
    value = '';
    closed = false;
  }

  function finishRecord() {
    finishField();
    if (fields.length === 1 && fields[0] === '') {
      fields = [];
      return;
    }
    if (!headers) {
      headers = fields.map(field => field.trim());
      if (!headers.includes('symbol') || headers.includes('') || new Set(headers).size !== headers.length)
        throw new Error('Invalid bulk fundamentals CSV header');
    } else {
      if (fields.length !== headers.length) throw new Error('Invalid bulk fundamentals CSV column count');
      const record = Object.create(null);
      for (let i = 0; i < headers.length; i++) record[headers[i]] = fields[i];
      records.push(record);
    }
    fields = [];
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') value += char;
      else if (text[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (char === ',') finishField();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      finishRecord();
    } else if (char === '"' && !value && !closed) quoted = true;
    else {
      if (closed || char === '"') throw new Error('Invalid quoting in bulk fundamentals CSV');
      value += char;
    }
  }
  if (quoted) throw new Error('Unclosed quote in bulk fundamentals CSV');
  finishRecord();
  return records;
}
