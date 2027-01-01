// Finds quoting and line-ending faults in a CSV, in the visitor's browser: the file is never uploaded or stored.
// The rules and messages follow the standard Ruby CSV reader, whose wording matches the errors merchants quote from Shopify.
(function (root) {
  'use strict';
  const NAMES = { '\n': 'LF', '\r\n': 'CRLF', '\r': 'CR' };
  const clip = s => s.replace(/[\r\n]+/g, '⏎').slice(0, 90);

  // The first line ending in the file decides what counts as a line ending in all of it.
  function ending(text) { const m = /\r\n|\n|\r/.exec(text); return m ? m[0] : '\n'; }

  // One pass from position i. Returns the first fault {kind, line, at} or null.
  function firstFault(t, i, line, sep) {
    const n = t.length;
    while (i < n) {
      if (t[i] === '"') {
        const start = line; let j = i + 1;
        for (;;) {
          if (j >= n) return { kind: 'unclosed', line: start, at: i };
          if (t[j] === '"') { if (t[j + 1] === '"') { j += 2; continue; } break; }
          if (t[j] === '\r') { line++; j += t[j + 1] === '\n' ? 2 : 1; continue; }
          if (t[j] === '\n') line++;
          j++;
        }
        i = j + 1;
        if (i < n && t[i] !== ',' && !t.startsWith(sep, i)) return { kind: /[\r\n]/.test(t[i]) ? 'after_eol' : 'after', line: start, at: i };
      } else {
        while (i < n && t[i] !== ',' && t[i] !== '"' && t[i] !== '\r' && t[i] !== '\n') i++;
        if (i < n && t[i] === '"') return { kind: 'illegal', line, at: i };
        if (i < n && t[i] !== ',' && !t.startsWith(sep, i)) return { kind: 'eol', line, at: i };
      }
      if (i >= n) break;
      if (t[i] === ',') i++; else { i += sep.length; line++; }
    }
    return null;
  }

  const TEXT = {
    illegal: ['Illegal quoting', 'A quotation mark stands inside a value that does not start with one, for example 24" TV stand.',
      'Put the whole value in quotation marks and double the one inside: "24"" TV stand". Or write 24 in.'],
    after: ["Any value after quoted field isn't allowed", 'The value was closed by a quotation mark, and more text follows it before the next comma.',
      'If the marks belong to the text, put the whole value in quotation marks and double each one inside: """Blue mug"" large". If not, delete them.'],
    unclosed: ['Unclosed quoted field', 'A quotation mark opens here and is never closed, so everything after it is read as one value.',
      'Add the missing closing quotation mark, or delete this one if the value has no comma or line break in it.'],
    after_eol: ["Any value after quoted field isn't allowed", 'The text is fine. This line ends with a different invisible line ending than the first line of the file.',
      'Convert the whole file to one kind of line ending (see below). Nothing in the text needs changing.'],
    eol: ['Unquoted fields do not allow new line', 'The text is fine. This line ends with a different invisible line ending than the first line of the file.',
      'Convert the whole file to one kind of line ending (see below). Nothing in the text needs changing.'],
  };

  function scan(text, max) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const sep = ending(text), faults = [], counts = {}; let i = 0, line = 1, total = 0;
    const lines = text.split(/\r\n|\n|\r/);
    const starts = [0]; { const re = /\r\n|\n|\r/g; let m; while ((m = re.exec(text))) starts.push(m.index + m[0].length); }
    for (;;) {
      const f = firstFault(text, i, line, sep); if (!f) break;
      total++; counts[f.kind] = (counts[f.kind] || 0) + 1;
      if (faults.length < (max || 25)) faults.push({ kind: f.kind, line: f.line, message: TEXT[f.kind][0] + ' in line ' + f.line, why: TEXT[f.kind][1], fix: TEXT[f.kind][2], text: clip(lines[f.line - 1] || '') });
      if (f.kind === 'unclosed') break;                       // nothing after it can be trusted
      let k = 0, lo = 0, hi = starts.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (starts[mid] > f.at) hi = mid; else lo = mid + 1; }
      k = lo; if (k >= starts.length) break;                  // go on at the next line, as if this one were repaired
      i = starts[k]; line = k + 1;
    }
    const kinds = {}; for (const m of text.matchAll(/\r\n|\n|\r/g)) kinds[NAMES[m[0]]] = (kinds[NAMES[m[0]]] || 0) + 1;
    const head = lines[0] || '';
    return { faults, total, counts, endings: kinds, mixed: !!(counts.eol || counts.after_eol),   // Excel writes LF inside cells and CRLF between rows: two kinds alone are no fault
       lines: lines.length - (text.length && /[\r\n]$/.test(text) ? 1 : 0),
      semicolons: (head.match(/;/g) || []).length > (head.match(/,/g) || []).length };
  }
  const api = { scan, ending };
  if (typeof module !== 'undefined') module.exports = api; else root.CsvQuotes = api;

  if (typeof document === 'undefined') return;
  const box = document.getElementById('qtool'); if (!box) return;
  const input = document.getElementById('qfile'), out = document.getElementById('qout');
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  function show(name, text) {
    const r = scan(text); out.textContent = '';
    const bad = r.total > 0;
    out.append(el('p', bad ? r.total.toLocaleString() + (r.total === 1 ? ' fault' : ' faults') + ' found in ' + name + ' (' + r.lines.toLocaleString() + ' lines).'
      : 'No quoting or line-ending fault found in ' + name + ' (' + r.lines.toLocaleString() + ' lines).', 'verdict ' + (bad ? 'err' : 'ok')));
    if (r.semicolons) out.append(el('p', 'The columns are separated by semicolons. Shopify expects commas, so save the file as "CSV UTF-8 (Comma delimited)" first.', 'verdict warn'));
    if (r.mixed) out.append(el('p', 'Line endings in this file: ' + Object.entries(r.endings).map(e => e[1].toLocaleString() + ' ' + e[0]).join(', ') + '. They should all be the same kind.', 'verdict warn'));
    r.faults.forEach(f => {
      const d = el('div', '', 'fault'); d.append(el('strong', f.message)); d.append(el('div', f.text, 'ex')); d.append(el('p', f.why)); d.append(el('p', f.fix)); out.append(d);
    });
    if (r.total > r.faults.length) out.append(el('p', 'and ' + (r.total - r.faults.length).toLocaleString() + ' more. Fix these first; many share one cause.', 'small'));
    const next = el('p'); const a = el('a', bad ? 'When these are fixed, check prices, handles and variants too' : 'Now check prices, handles, variants and images', 'btn ghost');
    a.href = '../'; next.append(a); out.append(next); out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  const step = name => { if (root.csvStep) root.csvStep(name); };     // events.js: a fixed name, nothing about the file
  function read(file) {
    if (!file) return;
    file.arrayBuffer().then(b => {
      const u = new Uint8Array(b); let t;
      if (u[0] === 0x50 && u[1] === 0x4B) { out.textContent = ''; out.append(el('p', 'This is an Excel workbook, not a CSV. Save it as "CSV UTF-8 (Comma delimited)" and choose that file.', 'verdict err')); return; }
      if (u[0] === 0xFF && u[1] === 0xFE) t = new TextDecoder('utf-16le').decode(u);
      else try { t = new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (e) { t = new TextDecoder('windows-1252').decode(u); }
      show(file.name, t); step('finder-finished');
    });
  }
  box.addEventListener('click', e => { if (e.target.id !== 'qsample') input.click(); });
  box.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === box) { e.preventDefault(); input.click(); } });
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('over'); read(e.dataTransfer.files[0]); });
  input.addEventListener('change', () => { read(input.files[0]); input.value = ''; });
  document.getElementById('qsample').addEventListener('click', () => { show('the sample file',
    'Handle,Title,Variant Price\ntv-stand,24" TV stand,99.00\nblue-mug,"Blue mug" large,12.00\ncup,"Cup",3.00\r\nplate,Plate,5.00\n'); step('finder-sample'); });
})(this);
