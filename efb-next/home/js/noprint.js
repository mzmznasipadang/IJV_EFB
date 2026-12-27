// View only (user, 2026-12-27): OFP, load sheet, data cards, AML and manuals are read in the EFB and not printed or saved as a PDF, except by the IDs in OFPPDF of config.js.
// Loaded first by the home page and by vGIA; the library also calls it for the page of a manual. A page that a pilot can see can always be photographed: this takes away the ways of the browser, not the camera.
'use strict';
const pdfMine = () => { try { return pdfOk(JSON.parse(localStorage.getItem('ijv-home-1'))); } catch (e) { return false; } };
function noPrint(d = document) {
  const s = d.createElement('style'), set = () => d.documentElement.classList.toggle('pdf', pdfMine());
  s.textContent = '@media print{html:not(.pdf),html:not(.pdf) body{display:none!important}}'; d.head.append(s); // the paper or PDF stays empty, whoever starts the print
  set(); d.addEventListener('DOMContentLoaded', set); d.defaultView.addEventListener('beforeprint', set);
  d.addEventListener('keydown', ev => { if ((ev.ctrlKey || ev.metaKey) && /^[ps]$/i.test(ev.key) && !pdfMine()) { ev.preventDefault(); ev.stopPropagation(); if (typeof toast === 'function') toast('Printing and saving are switched off. Read it in the EFB.'); } }, true);
  d.addEventListener('contextmenu', ev => { if (!pdfMine() && !ev.target.closest?.('input,textarea') && !String(d.getSelection() || '')) ev.preventDefault(); }); // marked text can still be copied
}
noPrint();
