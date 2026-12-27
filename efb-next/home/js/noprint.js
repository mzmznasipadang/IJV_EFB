// View only (user, 2026-12-27): OFP, load sheet, data cards, AML and manuals are read in the EFB and not printed or saved as a PDF. Loaded first by the home page and by vGIA;
// the library also calls it for the page of a manual. A page that a pilot can see can always be photographed: this takes away the ways of the browser, not the camera.
'use strict';
function noPrint(d = document) {
  const s = d.createElement('style'), say = () => { if (typeof toast === 'function') toast('Printing and saving are switched off. Read it in the EFB.'); };
  s.textContent = '@media print{html,body{display:none!important}}'; d.head.append(s); // the paper or PDF stays empty, whoever starts the print
  d.addEventListener('keydown', ev => { if ((ev.ctrlKey || ev.metaKey) && /^[ps]$/i.test(ev.key)) { ev.preventDefault(); ev.stopPropagation(); say(); } }, true);
  d.addEventListener('contextmenu', ev => { if (!ev.target.closest?.('input,textarea') && !String(d.getSelection() || '')) ev.preventDefault(); }); // marked text can still be copied
}
noPrint();
