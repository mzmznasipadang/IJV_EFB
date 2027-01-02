// Settings of the IJV home page.
'use strict';
const VERSION = '1.0';
// Client ID of the Pilot API client in vAMSYS (Orwell, Settings, API, API v3). This is a public number, not a secret.
// Empty: nobody can sign in on the web; on localhost the test mode is left.
const VAMSYS_CLIENT = '867';
// vAMSYS bookings give aerodromes as vAMSYS numbers. The route is taken from the SimBrief plan with the same call sign;
// numbers entered here are used when there is no such plan, for example { 217: 'WIII', 218: 'WADD' }.
const VAMSYS_AIRPORTS = {};
// Airlines by the first three letters of the call sign. ready: false shows the icon with a note that it is not available yet.
const AIRLINES = {
  GIA: { name: 'vGIA', path: 'gia/', store: 'vgia-efb-1', ready: true, c: ['#232b36', '#10151c'], logo: '<svg class="lg" viewBox="0 2860 6700 2490" fill="#fff" aria-hidden="true"><path fill="#45B5C6" d="M0 3542l300 0c80,0 122,36 146,110l424 1240 440 -1350 370 0 -640 1761 -380 0 -560 -1590c-32,-92 -60,-128 -100,-171z"/><path transform="translate(1830 0)" d="M1454 5315c-142,19 -227,26 -365,26 -362,0 -592,-109 -767,-280 -256,-254 -322,-676 -322,-940 0,-213 36,-631 378,-953 158,-148 404,-274 773,-274 329,0 487,94 487,94l61 218c-13,-6 -183,-104 -466,-104 -581,0 -825,399 -825,1020 0,939 457,1013 716,1013 184,0 258,-29 258,-29l0 -933 -202 0c-136,0 -194,21 -194,21l29 -189 746 0 0 1243c-122,32 -187,51 -309,67z"/><path transform="translate(-6830 0)" d="M10878 5303c-73,0 -117,-31 -117,-120l0 -2078c0,-131 -101,-181 -101,-181l340 0c101,0 146,49 146,122l0 2258 -270 0z"/><path transform="translate(4550 0)" d="M820 2924l330 0c78,0 118,34 144,104l856 2275 -290 0c-82,0 -120,-34 -146,-108l-140 -395 -1010 0 -178 503 -386 0 820 -2379zM1070 3400l-390 1100 780 0 -390 -1100z"/></svg>' },
  CTV: { name: 'vCTV', path: 'ctv/', ready: false, c: ['#4fae3c', '#1d6b2c'] },
  // vPAS, Pelita Air (user, 2027-01-02): the same EFB as vGIA; the airline of the flight decides what is shown. Own drawing in the style of the lettering of the airline
  PAS: { name: 'vPAS', path: 'gia/?al=PAS', ready: true, c: ['#ffffff', '#e3e8ee'], logo: '<svg class="lg" viewBox="0 0 693 167" fill="#003865" aria-hidden="true"><path d="M0 49H36L77 131 118 49H154L97 167H78C67 167 61 163 57 155Z"/><path fill-rule="evenodd" d="M170 0H274C318 0 331 30 331 53S318 106 274 106H203V167C184 167 170 155 170 138ZM203 28V78H274C290 78 298 68 298 53S290 28 274 28Z"/><path fill-rule="evenodd" d="M332 167L411 0H451L532 167H512C502 167 495 162 491 154L479 130H384L366 167ZM396 103H467L431 28Z"/><path d="M689 0C689 18 679 28 663 28H595C581 28 574 36 574 48.500S581 69 595 69H639C675 69 693 86 693 118S675 167 639 167H545C545 149 555 139 571 139H639C653 139 660 131 660 118S653 97 639 97H595C559 97 541 80 541 48.500S559 0 595 0Z"/></svg>' },
  SJY: { name: 'vSJY', path: 'sjy/', ready: false, c: ['#2f6fd0', '#1a3577'] }
};
// IJV IDs that may open OCC, MCC and FOQA, for example ['IJV0001', 'IJV0002']. The ID comes from the vAMSYS sign-in
// (on localhost also from the test mode). The check runs in the browser: it hides the pages, but data kept on a server must be protected there. Empty: open with any ID on localhost, closed on the web.
const STAFF = ['IJV0002', 'IJV0003', 'IJV0006', 'IJV0007', 'IJV0008', 'IJV0009', 'IJV0010', 'IJV0011', 'IJV0012', 'IJV0013', 'IJV0015', 'IJV0024', 'IJV0026', 'IJV0059', 'IJV0101', 'IJV0126', 'IJV0129', 'IJV0166', 'IJV0233'];
// e-Learning: false = only the IDs of STAFF see it, as a preview that does not count; true = every pilot (user, 2026-12-28: preview first). The server reads this line too.
const LEARN_ALL = false;
// IJV IDs that may use their own OFP as a PDF as dispatch source (user, 2026-12-26). The others do not see this choice.
const OFPPDF = ['IJV0008']; // the same ID may also print and save as PDF, all others only read (user, 2026-12-27; noprint.js)
const pdfOk = h => OFPPDF.includes(String(h?.code || '').toUpperCase().replace(/\s/g, ''));
const CHARTS = 'https://charts.navigraph.com/';
