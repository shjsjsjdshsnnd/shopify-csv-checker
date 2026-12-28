// Counts five steps on the way from a page to the paid Cleaner, in the same private, cookie-free visitor counter as the
// page views. Each count is a fixed name from this file. Nothing about a checked file goes with it: not its name, size,
// rows, contents, problems or result.
//   check-finished, check-sample      the free checker showed a result (own file, sample file)
//   finder-finished, finder-sample    the line finder showed a result
//   open-checker/PAGE                 someone went from PAGE to the free checker
//   open-cleaner/PAGE                 someone went from PAGE to the Cleaner on Apify
//   open-download/PAGE                someone went from PAGE to the store page of the offline Cleaner
(function (root) {
  'use strict';
  const NAMES = ['check-finished', 'check-sample', 'finder-finished', 'finder-sample'];
  const pageOf = path => { const f = path.split('/').pop().replace(/\.html$/, ''); return !f || f === 'index' ? 'checker' : f; };
  function stepOf(link, here) {
    if (link.hostname === 'apify.com') return 'open-cleaner/' + pageOf(here);
    if (link.hostname === 'payhip.com') return 'open-download/' + pageOf(here);
    const top = here.replace(/(help\/)?[^/]*$/, '');
    if (link.hostname === root.location.hostname && (link.pathname === top || link.pathname === top + 'index.html') && pageOf(here) !== 'checker') return 'open-checker/' + pageOf(here);
    return null;
  }
  function send(name, tries) {
    const g = root.goatcounter;
    if (g && g.count) g.count({ path: name, title: name, event: true });
    else if (tries > 0) setTimeout(() => send(name, tries - 1), 500);     // the counter loads after the page; without it nothing is counted
  }
  root.csvStep = name => { if (NAMES.includes(name)) send(name, 10); };
  const click = e => { const a = e.target.closest && e.target.closest('a[href]'); const s = a && (e.type === 'click' || e.button === 1) && stepOf(a, root.location.pathname); if (s) send(s, 0); };
  root.document.addEventListener('click', click); root.document.addEventListener('auxclick', click);
})(window);
