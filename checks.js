// Shopify product CSV checker. Runs only in the visitor's browser: the file is never uploaded or stored.
// It reports problems and explains them; fixing is what the paid Apify Actor does.
(function (root) {
  'use strict';
  // canonical name -> accepted header spellings (new and legacy Shopify exports)
  const COLS = {
    handle: ['url handle', 'handle'], title: ['title'], status: ['status'],
    published: ['published on online store', 'published'], price: ['price', 'variant price'],
    compare: ['compare-at price', 'variant compare at price', 'compare at price'], cost: ['cost per item'],
    sku: ['sku', 'variant sku'], barcode: ['barcode', 'variant barcode'],
    qty: ['inventory quantity', 'variant inventory qty'], grams: ['weight value (grams)', 'variant grams'],
    tax: ['charge tax', 'variant taxable'], ship: ['requires shipping', 'variant requires shipping'], gift: ['gift card'],
    o1n: ['option1 name'], o1v: ['option1 value'], o2v: ['option2 value'], o3v: ['option3 value'],
    image: ['product image url', 'image src'], vimage: ['variant image url', 'variant image'],
  };
  const MAX_EXAMPLES = 3;
  const SHOPIFY_MAX_BYTES = 15 * 1024 * 1024;

  // Each rule: severity, title, why it matters, how to fix by hand, and what the paid Cleaner does (only verified claims).
  const RULES = {
    not_utf8: { sev: 'error', title: 'The file is not saved as UTF-8',
      why: 'Shopify reads product files as UTF-8. Accented letters and symbols from other encodings arrive garbled.',
      fix: 'In Excel choose File > Save As > "CSV UTF-8 (Comma delimited)". In Google Sheets, download as CSV (it is UTF-8).',
      cleaner: 'Reads Windows-1252, Windows-1250, Latin-1 and UTF-16 files and writes UTF-8.', fixable: true },
    mojibake: { sev: 'error', title: 'Garbled letters such as "CafÃ©"',
      why: 'The file was saved in one encoding and reopened in another, so letters like é became two symbols. Shopify imports them as they are.',
      fix: 'Go back to the original file and save it as CSV UTF-8, or replace the garbled letters by hand.',
      cleaner: 'Repairs the common garbled patterns and lists every repaired cell.', fixable: true },
    separator: { sev: 'error', title: 'Columns are separated by semicolons or tabs',
      why: 'Shopify expects commas. Excel in many European locales saves CSV files with semicolons.',
      fix: 'Save as "CSV UTF-8 (Comma delimited)", or change the list separator in your system settings before saving.',
      cleaner: 'Detects the separator and writes a comma-separated file.', fixable: true },
    not_products: { sev: 'error', title: 'This does not look like a Shopify product file',
      why: 'There is no Title or Handle (URL handle) column, so Shopify cannot tell which product a row belongs to.',
      fix: 'Start from a Shopify product export or the official template, and keep its column names.',
      cleaner: 'Refuses the file and does not charge for it.', fixable: false },
    dup_column: { sev: 'error', title: 'The same column appears twice',
      why: 'Shopify uses only one of the two columns, so the other column\'s values are lost.',
      fix: 'Delete or merge the duplicate column.',
      cleaner: 'Keeps the first and reports the second; it never mixes them.', fixable: false },
    long_row: { sev: 'error', title: 'Rows have more cells than the header',
      why: 'Usually a comma inside an unquoted value. Values shift into the wrong columns.',
      fix: 'Put quotes around values that contain commas, or remove the stray commas.',
      cleaner: 'Reports these rows so no value is silently dropped.', fixable: false },
    empty_handle: { sev: 'warning', title: 'Rows without a handle',
      why: 'Shopify uses the handle to group variants and images. Rows without one can become separate products or be skipped.',
      fix: 'Fill the handle: lowercase words joined by hyphens, the same on every row of one product.',
      cleaner: 'Fills handles from the Title, and on variant rows from the row above.', fixable: true },
    bad_handle: { sev: 'warning', title: 'Handles with spaces, capitals or symbols',
      why: 'Shopify changes such handles on import, so a later update file no longer matches and creates duplicates.',
      fix: 'Use only lowercase letters, digits and hyphens.',
      cleaner: 'Suggests a clean handle; it rewrites only when you say the file creates new products, so existing products are never duplicated.', fixable: false },
    price_format: { sev: 'error', title: 'Prices with currency signs or decimal commas',
      why: 'Shopify needs plain numbers like 12.50. "$12" or "12,50" fails or imports as the wrong price.',
      fix: 'Remove currency signs and thousands separators, and use a dot for decimals.',
      cleaner: 'Converts unambiguous prices ($12, 1.234,50, 1 234,50) and lists each change.', fixable: true },
    price_ambiguous: { sev: 'error', title: 'Prices that could mean two things',
      why: '"1,299" is 1299 in the US but 1.299 in much of Europe. A wrong guess changes the price by a factor of 1,000.',
      fix: 'Check these prices against the source and write them as 1299.00 or 1.30.',
      cleaner: 'Never guesses: it leaves them unchanged and lists them for you to decide.', fixable: false },
    barcode_sci: { sev: 'error', title: 'Barcodes turned into scientific notation (1.23457E+11)',
      why: 'Excel converted long numbers and dropped digits. The barcode is wrong and cannot be recovered from this file.',
      fix: 'Re-export from the source, and format the column as Text before opening the file in Excel.',
      cleaner: 'Lists every damaged barcode so you know which ones to re-enter.', fixable: false },
    bool_value: { sev: 'warning', title: 'Yes/no columns with values other than true or false',
      why: 'Shopify expects true or false in columns such as Published, Charge tax and Requires shipping.',
      fix: 'Replace yes/no, Y/N or 1/0 with true/false.',
      cleaner: 'Converts yes, Y, 1, no, N, 0 to true or false.', fixable: true },
    status_value: { sev: 'warning', title: 'Unknown Status values',
      why: 'Status must be active, draft or archived.',
      fix: 'Use one of those three words.',
      cleaner: 'Lowercases Active, Draft and Archived; other values are reported.', fixable: true },
    qty_value: { sev: 'warning', title: 'Inventory quantities that are not whole numbers',
      why: 'Shopify stores stock as whole numbers. Values like 10.0 or 1,000 may fail.',
      fix: 'Write plain whole numbers: 10, 1000.',
      cleaner: 'Fixes 10.0 and unambiguous separators such as 1,000,000; a value like 1,000 is reported, never guessed.', fixable: true },
    grams_unit: { sev: 'warning', title: 'Weights with units in the grams column',
      why: 'The grams column takes a number only. "0.2 kg" fails.',
      fix: 'Convert to grams: 0.2 kg is 200.',
      cleaner: 'Converts g, kg, lb and oz values to grams; unclear ones are reported.', fixable: true },
    image_url: { sev: 'warning', title: 'Image addresses that are not web links',
      why: 'Shopify downloads images from public https:// links. File names or local paths are skipped.',
      fix: 'Upload the images somewhere public (for example Shopify Files) and paste the https:// links.',
      cleaner: 'Splits lists of links into one image per row and reports anything that is not a link.', fixable: false },
    image_list: { sev: 'warning', title: 'Several image links in one cell',
      why: 'Shopify takes one image link per cell. A list of links in one cell imports no image at all.',
      fix: 'Put each extra image on its own row with the same handle, and number them in Image position.',
      cleaner: 'Splits the list: the first link stays, each further link gets its own image row, numbered in order.', fixable: true },
    excel_error: { sev: 'error', title: 'Spreadsheet error cells such as #N/A',
      why: 'A formula that failed in Excel leaves text like #N/A, #VALUE! or ##### in the cell, and Shopify imports that text as the value.',
      fix: 'Fix the formula in the spreadsheet, or paste the real values, then export again.',
      cleaner: 'Reports these cells with their row; it does not guess the missing value.', fixable: false },
    vimage_list: { sev: 'warning', title: 'Several links in the Variant image column',
      why: 'A variant has exactly one image, so a list of links in that cell imports no variant image.',
      fix: 'Keep one link per variant row; put other images in the Product image URL column on rows of their own.',
      cleaner: 'Reports these cells; it does not choose which image the variant should get.', fixable: false },
    dup_variant: { sev: 'error', title: 'The same variant appears twice',
      why: 'Two rows with the same handle and the same option values make Shopify reject the product ("already exists").',
      fix: 'Delete the duplicate row, or give the variants different option values.',
      cleaner: 'Removes rows that are exact duplicates; rows that differ are kept and reported.', fixable: true },
    no_option: { sev: 'error', title: 'Several variants of one product without option values',
      why: 'Shopify names a variant without options "Default Title". A second one triggers "The variant Default Title already exists".',
      fix: 'Give each variant an option, for example Option1 name "Size" and values "S", "M", "L".',
      cleaner: 'Reports these products; it cannot invent the option values.', fixable: false },
    too_big: { sev: 'warning', title: 'The file is larger than 15 MB',
      why: 'Shopify accepts product CSV files up to 15 MB.',
      fix: 'Split the file into parts, keeping every row of one product in the same part.',
      cleaner: 'Cleans files up to 50 MB and saves a result over 15 MB in parts, keeping all rows of a product in the same part.', fixable: true },
  };

  function delimOf(line) {
    const c = { ',': 0, ';': 0, '\t': 0 }; let q = false;
    for (const ch of line) { if (ch === '"') q = !q; else if (!q && ch in c) c[ch]++; }
    return Object.keys(c).reduce((a, b) => (c[b] > c[a] ? b : a), ',');
  }
  function parse(text, d) {
    const rows = []; let row = [], cell = '', q = false, line = 1, start = 1;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else { if (ch === '\n') line++; cell += ch; }
      } else if (ch === '"') q = true;
      else if (ch === d) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); row.line = start; rows.push(row); row = []; cell = ''; line++; start = line;
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); row.line = start; rows.push(row); }
    return rows.filter(r => r.some(x => x.trim() !== ''));
  }
  // bytes -> {text, utf8}
  function decode(bytes) {
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return { text: new TextDecoder('utf-16le').decode(bytes), utf8: false, enc: 'UTF-16' };
    try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), utf8: true, enc: 'UTF-8' }; }
    catch (e) { return { text: new TextDecoder('windows-1252').decode(bytes), utf8: false, enc: 'Windows-1252 (or similar)' }; }
  }
  const MOJIBAKE = /Ã[\u0080-\u00BF]|â€|Å[\u0080-\u00BF]|Ã©|Ã¨|Ã¼|Ã¶|Ã¤/;
  const PLAIN_PRICE = /^\d+(\.\d{1,2})?$/;
  const AMBIGUOUS = /^[1-9]\d{0,2}[.,]\d{3}$/;  // 0.500 is not ambiguous
  const XL_ERR = /^(#N\/A|#VALUE!|#REF!|#DIV\/0!|#NAME\?|#NUM!|#NULL!|#{3,})$/i;
  const SCI = /^\d([.,]\d+)?E\+?\d+$/i;
  const HANDLE_OK = /^[\p{Ll}\p{Lo}\p{Nd}]+([-_][\p{Ll}\p{Lo}\p{Nd}]+)*$/u;  // same rule as the Cleaner's handle_ok
  const BOOLS = new Set(['true', 'false']);  // compared in lowercase: Excel writes TRUE/FALSE
  const STATUSES = new Set(['active', 'draft', 'archived']);

  function check(input, sizeBytes) {
    let text, enc = 'UTF-8', utf8 = true;
    if (typeof input === 'string') text = input; else ({ text, utf8, enc } = decode(input));
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const found = {};
    const add = (id, line, value) => {
      const f = found[id] || (found[id] = { count: 0, examples: [] });
      f.count++;
      if (line !== undefined && f.examples.length < MAX_EXAMPLES) f.examples.push({ line, value: value === undefined ? '' : String(value).slice(0, 80) });
    };
    if (!utf8) add('not_utf8');
    if (sizeBytes > SHOPIFY_MAX_BYTES) add('too_big');
    const first = text.split(/\r?\n/, 1)[0] || '';
    const d = delimOf(first);
    const rows = parse(text, d);
    const result = { rows: Math.max(rows.length - 1, 0), encoding: enc, separator: d === '\t' ? 'tab' : d === ';' ? 'semicolon' : 'comma', problems: [] };
    if (rows.length < 2 || /^\s*</.test(first)) { add('not_products'); return finish(result, found); }
    const head = rows[0].map(x => x.trim());
    const idx = {};
    head.forEach((h, j) => { const l = h.toLowerCase(); for (const k in COLS) if (COLS[k].includes(l) && !(k in idx)) idx[k] = j; });
    if (!('handle' in idx) && !('title' in idx)) { add('not_products'); return finish(result, found); }
    if (d !== ',') add('separator');
    const seen = {};
    head.forEach(h => { const l = h.toLowerCase(); let c = l; for (const k in COLS) if (COLS[k].includes(l)) c = 'col:' + k; if (l && seen[c]) add('dup_column', 1, h); seen[c] = 1; });
    const get = (r, k) => (k in idx ? (r[idx[k]] || '').trim() : '');
    const variants = {}; const noOpt = {}; let lastHandle = '';
    for (const r of rows.slice(1)) {
      const ln = r.line;
      if (r.length > head.length && r.slice(head.length).some(x => x.trim())) add('long_row', ln, r.slice(head.length).join(d));
      for (const v of r) if (MOJIBAKE.test(v)) { add('mojibake', ln, v); break; }
      let h = get(r, 'handle');
      if ('handle' in idx) {
        if (!h) add('empty_handle', ln, get(r, 'title'));
        else if (!HANDLE_OK.test(h)) add('bad_handle', ln, h);
      }
      h = h || (get(r, 'title') ? get(r, 'title').toLowerCase() : lastHandle);
      lastHandle = h;
      for (const k of ['price', 'compare', 'cost']) {
        const s = get(r, k); if (!s || XL_ERR.test(s)) continue;
        if (AMBIGUOUS.test(s)) add('price_ambiguous', ln, s);
        else if (!PLAIN_PRICE.test(s)) add('price_format', ln, s);
      }
      const bc = get(r, 'barcode'); if (bc && SCI.test(bc)) add('barcode_sci', ln, bc);
      for (const k of ['published', 'tax', 'ship', 'gift']) { const s = get(r, k); if (s && !BOOLS.has(s.toLowerCase())) { add('bool_value', ln, s); break; } }
      const st = get(r, 'status'); if (st && !STATUSES.has(st.toLowerCase())) add('status_value', ln, st);
      const q = get(r, 'qty'); if (q && !/^-?\d+$/.test(q)) add('qty_value', ln, q);
      const g = get(r, 'grams'); if (g && /[a-z]/i.test(g)) add('grams_unit', ln, g);
      for (const c of r) { if (XL_ERR.test(String(c).trim())) { add('excel_error', ln, c); break; } }
      for (const k of ['image', 'vimage']) {
        const s = get(r, k); if (!s) continue;
        const links = (s.match(/https?:\/\//gi) || []).length;
        if (links > 1) { add(k === 'image' ? 'image_list' : 'vimage_list', ln, s); break; }
        if (!/^(https?:)?\/\/\S/i.test(s)) { add('image_url', ln, s); break; }
      }
      // a variant row carries a price or SKU or option value; image-only rows carry none
      const isVariant = get(r, 'price') || get(r, 'sku') || get(r, 'o1v');
      if (isVariant && h) {
        const key = h + '\u0000' + get(r, 'o1v') + '\u0000' + get(r, 'o2v') + '\u0000' + get(r, 'o3v');
        if (get(r, 'o1v')) { if (variants[key]) add('dup_variant', ln, h); variants[key] = 1; }
        else { noOpt[h] = (noOpt[h] || 0) + 1; if (noOpt[h] === 2) add('no_option', ln, h); }
      }
    }
    return finish(result, found);
  }
  function finish(result, found) {
    const order = Object.keys(RULES);
    result.problems = order.filter(id => found[id]).map(id => Object.assign({ id }, RULES[id], found[id]));
    result.errors = result.problems.filter(p => p.sev === 'error').reduce((a, p) => a + p.count, 0);
    result.warnings = result.problems.filter(p => p.sev === 'warning').reduce((a, p) => a + p.count, 0);
    return result;
  }
  const api = { check, parse, decode, RULES };
  if (typeof module !== 'undefined') module.exports = api; else root.CsvCheck = api;
})(this);
