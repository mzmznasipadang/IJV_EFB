// State, helpers, shell (status bar, header bar, function panel) and event handling.
'use strict';
const KEY = 'vgia-efb-1';
const blank = () => ({
  v: 1, cur: null, view: null, flights: {}, ac: {},
  set: { name: '', id: '', sb: '', theme: 'dark' },
  lib: { read: {}, pin: ['OM-A', 'OM-B', 'OM-C'], recent: [], tabs: [], added: [] }
});
let S = blank();
function readS() { try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && j.v === 1) S = { ...blank(), ...j, set: { ...blank().set, ...j.set }, lib: { ...blank().lib, ...j.lib } }; } catch (e) { /* first start */ } }
readS();
// Theme: Automatic follows the device. The choice on the IJV home page is written here too (act.theme in home.js)
const themeOf = () => S.set.theme === 'auto' ? matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark' : S.set.theme;
// OM-B1 and OM-B3 became one OM-B, OM-B2 was withdrawn (v109)
for (const k of ['pin', 'recent', 'tabs']) S.lib[k] = [...new Set(S.lib[k].map(i => i === 'OM-B1' || i === 'OM-B3' ? 'OM-B' : i))].filter(i => i !== 'OM-B2');
// Inside the IJV home page (folder gia/): the SimBrief user is shared with it and the header has a way back
const HOME = /\/gia\/(index\.html)?$/.test(location.pathname) ? '../' : '', IJV = 'ijv-home-1';
// The IJV ID of the sign-in on the home page decides who is staff (list STAFF in the config.js of the home page)
const ijvUser = () => { let h = null; try { h = JSON.parse(localStorage.getItem(IJV)); } catch (e) { /* not signed in */ } const id = HOME && h && signedIn(h) ? String(h.code || '').toUpperCase().replace(/\s/g, '') : ''; return { id, staff: !!id && STAFF.includes(id) }; };
function ijv(write) {
  if (!HOME) return;
  try {
    const h = JSON.parse(localStorage.getItem(IJV)); if (!h) return;
    if (!write) { if (h.sb) S.set.sb = h.sb; } else if (S.set.sb && S.set.sb !== h.sb) { h.sb = S.set.sb; h.ofp = null; localStorage.setItem(IJV, JSON.stringify(h)); }
  } catch (e) { /* home page not used yet */ }
}
ijv();
function save() { ijv(true); try { localStorage.setItem(KEY, JSON.stringify(S)); if (typeof SYNC !== 'undefined') SYNC.touch(); } catch (e) { toast('Data could not be saved in this browser'); } }

// ---- helpers ----
const $ = q => document.querySelector(q);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n0 = v => v == null || v === '' || isNaN(v) ? '–' : (Math.round(v) || 0).toLocaleString('en-US').replace(/,/g, '\u00a0');
const num = v => { const x = parseFloat(String(v ?? '').replace(/[\s,]/g, '')); return isNaN(x) ? 0 : x; };
const p2 = v => String(Math.floor(v)).padStart(2, '0');
const hm = ms => ms ? p2(new Date(ms).getUTCHours()) + ':' + p2(new Date(ms).getUTCMinutes()) : '–';
const dur = sec => { const m = Math.round((sec || 0) / 60), a = Math.abs(m); return (m < 0 ? '-' : '') + p2(a / 60) + ':' + p2(a % 60); };
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const dmy = ms => { const d = new Date(ms); return p2(d.getUTCDate()) + MON[d.getUTCMonth()] + String(d.getUTCFullYear()).slice(2); };
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
function gc(a, b) { // distance NM and initial true track
  const f1 = rad(a.lat), f2 = rad(b.lat), dl = rad(b.lon - a.lon);
  const h = Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  return { d: 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h))), t: (deg(Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl))) + 360) % 360 };
}
function mid(a, b, f) { // point on the great circle, fraction f
  const D = gc(a, b).d / 3440.065; if (D < 1e-6) return { lat: a.lat, lon: a.lon };
  const A = Math.sin((1 - f) * D) / Math.sin(D), B = Math.sin(f * D) / Math.sin(D), c = Math.cos, s = Math.sin;
  const x = A * c(rad(a.lat)) * c(rad(a.lon)) + B * c(rad(b.lat)) * c(rad(b.lon)), y = A * c(rad(a.lat)) * s(rad(a.lon)) + B * c(rad(b.lat)) * s(rad(b.lon)), z = A * s(rad(a.lat)) + B * s(rad(b.lat));
  return { lat: deg(Math.atan2(z, Math.hypot(x, y))), lon: deg(Math.atan2(y, x)) };
}
const AP = Object.fromEntries(AIRPORTS.map(a => [a.icao, a]));
const apFind = q => { q = String(q || '').trim().toUpperCase(); return AP[q] || AIRPORTS.find(a => a.iata === q); };
// HHMM text -> UTC ms nearest to a reference time
function parseHM(t, ref) {
  const m = String(t).trim().match(/^(\d{1,2}):?(\d{2})$/); if (!m || +m[1] > 23 || +m[2] > 59) return null;
  const d = new Date(ref); d.setUTCHours(+m[1], +m[2], 0, 0); let x = d.getTime();
  while (x - ref > 432e5) x -= 864e5; while (ref - x > 432e5) x += 864e5; return x;
}
// Flight of the logbook that is shown read only (logbook.js), address gia/?log=PIREP
const LOGV = new URLSearchParams(location.search).get('log') || '';
// Time at which the PIREP closes an open flight, 0 = no PIREP, closed already or opened again by the pilot
const PIRMIN = 15, pirEnd = f => f?.pirep && !f.pirep.re && !f.closed ? f.pirep.at + PIRMIN * 6e4 : 0;
const pirNote = f => pirEnd(f) ? `<div class="note" id="pirn"><b>PIREP received.</b> Complete the Nav Log and sign the AML before ${hm(pirEnd(f))} UTC. Then the flight closes by itself.</div>` : '';
// After the PIREP the flight is closed by itself; times, AML and report stay open until the pilot has signed the report
const postOk = f => !LOGV && (!f.closed || !!f.pirep && !f.rep?.sign);
const F = () => S.flights[S.view] || S.flights[S.cur] || null;
// Aircraft of the flight from the database of OCC. The values are kept with the flight (f.acd), so a signed load sheet, an accepted, started or closed flight no longer changes.
function acRec(f) {
  const own = f.acd?.reg === f.reg && f.acd.type === f.type ? f.acd : null, a = acFind(f.reg), now = a?.type === f.type ? a : null;
  if (f.sign || f.ls?.sign || f.closed || f.t?.out) return own || now && { ...now, dow: '' }; // signed before v159: the DOW of the OFP stays
  return now ? f.acd = Object.fromEntries(AC_USE.filter(k => now[k] != null && now[k] !== '').map(k => [k, now[k]])) : own;
}
const typeBase = f => FLEET[f.type] || { name: TYPENAME[f.type] || f.type, dow: f.o.wt.dow, mzfw: f.o.wt.mzfw, mtow: f.o.wt.mtow, mlw: f.o.wt.mlw, maxFuel: 0, seats: 0, ff: 2500, hold: 2300, tas: 450, climb: 0, fl: 350, xw: { Dry: 30, Wet: 25, Medium: 15, 'Medium/Poor': 10, Poor: 0 }, tw: 10, zfwTol: 1000, etops: 60 };
const typeOf = f => { const a = acRec(f); return a ? { ...typeBase(f), ...acSpec(a), acDow: a.dow || 0 } : typeBase(f); };

const I = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', tower: 'M8 3h8l-1 6H9zM10 9l-1 12h6l-1-12M5 21h14', folder: 'M3 6h6l2 2h10v11H3z', sun: 'M9 5a4 4 0 014 4M9 2v1M3 9h1M5 4l1 1M13 4l-1 1M8 20h9a4 4 0 000-8 5 5 0 00-9-1 4.500 4.500 0 000 9z', report: 'M6 3h12v18H6zM9 14l6-6M9 14v2h2M9 6h3', pfr: 'M3 20h18M4 9l3 1 3 3 8 2c2 1 1 2 0 2L8 15zM15 3v6M12.500 6.500L15 9l2.500-2.500', swap: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4', user: 'M12 4a4 4 0 110 8 4 4 0 010-8zM4 21c0-5 4-7 8-7s8 2 8 7', note: 'M5 3h14v18H5zM8 7h8M8 11h8M8 15h5', eye: 'M3 3l18 18M10 6c6-1 10 6 10 6l-3 3M6 8c-2 2-3 4-3 4s4 7 11 5', route: 'M5 19a2 2 0 100-4 2 2 0 000 4zM19 9a2 2 0 100-4 2 2 0 000 4zM7 16l4-6 3 3 3-5',
  menu: 'M4 6h16M4 12h16M4 18h16', plane: 'M3 14l18-6-6 13-3-6-9-1z', search: 'M11 4a7 7 0 110 14 7 7 0 010-14zM16 16l5 5', bell: 'M6 17V11a6 6 0 0112 0v6l2 2H4zM10 21h4', book: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14', map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  clip: 'M6 4h12v17H6zM9 2h6v4H9zM9 11h6M9 15h6', chart: 'M4 4h16v16H4zM8 16l3-5 3 3 3-6', scale: 'M12 4v16M6 20h12M4 8h16M4 8l-2 6h5zM20 8l-3 6h5z', up: 'M3 20h18M5 15l14-9M14 5h5v5', cruise: 'M3 12h18M13 6l6 6-6 6', down: 'M3 20h18M5 5l14 10M19 9v6h-6', wrench: 'M15 4a5 5 0 00-5 7l-7 7 3 3 7-7a5 5 0 007-5l-3 2-3-3 2-3z', log: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3', gear: 'M12 8a4 4 0 110 8 4 4 0 010-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2', sync: 'M20 12a8 8 0 01-14 5M4 12a8 8 0 0114-5M18 3v4h-4M6 21v-4h4', wind: 'M3 9h11a3 3 0 10-3-3M3 14h15a3 3 0 11-3 3', dots: 'M12 5v.1M12 12v.1M12 19v.1'
};
const ic = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${I[k]}"/></svg>`;
// vGIA lettering, same drawing as img/logo.svg but coloured by the theme
const LOGO = () => airl() === 'PAS' ? LOGOPAS() : '<svg viewBox="0 2860 6700 2490" role="img" aria-label="vGIA"><path class="v" d="M0 3542l300 0c80,0 122,36 146,110l424 1240 440 -1350 370 0 -640 1761 -380 0 -560 -1590c-32,-92 -60,-128 -100,-171z"/><path transform="translate(1830 0)" d="M1454 5315c-142,19 -227,26 -365,26 -362,0 -592,-109 -767,-280 -256,-254 -322,-676 -322,-940 0,-213 36,-631 378,-953 158,-148 404,-274 773,-274 329,0 487,94 487,94l61 218c-13,-6 -183,-104 -466,-104 -581,0 -825,399 -825,1020 0,939 457,1013 716,1013 184,0 258,-29 258,-29l0 -933 -202 0c-136,0 -194,21 -194,21l29 -189 746 0 0 1243c-122,32 -187,51 -309,67z"/><path transform="translate(-6830 0)" d="M10878 5303c-73,0 -117,-31 -117,-120l0 -2078c0,-131 -101,-181 -101,-181l340 0c101,0 146,49 146,122l0 2258 -270 0z"/><path transform="translate(4550 0)" d="M820 2924l330 0c78,0 118,34 144,104l856 2275 -290 0c-82,0 -120,-34 -146,-108l-140 -395 -1010 0 -178 503 -386 0 820 -2379zM1070 3400l-390 1100 780 0 -390 -1100z"/></svg>';

function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); }
let dlg = null;
function dialog(title, body, buttons) { // buttons: [label, class, fn(read) -> false keeps it open]
  dlg = buttons;
  $('#modal').innerHTML = `<div class="md" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${body}<div class="row">${buttons.map((b, i) => `<button class="btn ${b[1] || ''}" data-a="dlg" data-i="${i}">${esc(b[0])}</button>`).join('')}</div></div>`;
  $('#modal').classList.add('on');
  const x = $('#modal input,#modal select,#modal textarea'); (x || $('#modal .btn')).focus();
}
function closeDialog() { $('#modal').classList.remove('on'); $('#modal').innerHTML = ''; dlg = null; }
const field = (l, name, v = '', at = '') => `<label class="f">${esc(l)}<input name="${name}" value="${esc(v)}" ${at}></label>`;
const options = (arr, v) => arr.map(o => { const [k, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(k)}"${String(k) === String(v ?? '') ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
const pick = (l, name, arr, v) => `<label class="f">${esc(l)}<select name="${name}">${options(arr, v)}</select></label>`;
const tile = (l, v, c = '') => `<div class="tile"><span>${esc(l)}</span><b class="${c}">${v}</b></div>`;
// inputs bound to state: path starts with f (flight), s (settings) or u (screen state)
const U = { q: {}, mtab: {}, sub: {} };
const root = k => ({ f: F(), s: S.set, u: U }[k]);
function getP(p) { return p.split('.').slice(1).reduce((o, k) => o == null ? o : o[k], root(p[0])); }
function setP(p, v) { const k = p.split('.'), l = k.pop(); let o = root(k.shift()); for (const x of k) o = o[x] ??= {}; o[l] = v; }
const bind = (l, p, at = '', type = 'text') => `<label class="f">${esc(l)}<input type="${type}" data-b="${p}" value="${esc(getP(p) ?? '')}" ${at}></label>`;
const bindSel = (l, p, arr) => `<label class="f">${esc(l)}<select data-b="${p}">${options(arr, getP(p))}</select></label>`;

// ---- shell ----
const PAGES = {}, TABS = {}, act = {};
const NAV = [
  ['Flight', [['briefing', 'Briefing · OFP', 'clip'], ['map', 'Map · Charts', 'map'], ['library', 'Library', 'book']]],
  ['Performance', [['loadsheet', 'Loadsheet', 'scale'], ['takeoff', 'Take-off', 'up'], ['inflight', 'Diversion', 'cruise'], ['landing', 'Landing', 'down']]],
  ['Aircraft', [['techlog', 'AML', 'wrench']]],
  ['Tools', [['updates', 'Updates', 'sync'], ['settings', 'Settings', 'gear'], ['units', 'Unit conversion', 'scale'], ['wind', 'Wind calculation', 'wind']]]
];
const TITLE = { flights: 'Flight Manager', ...Object.fromEntries(NAV.flatMap(g => g[1].map(x => [x[0], x[1]]))) };
let page = 'flights';
const navOf = () => airl() === 'PAS' ? NAV.map(([g, it]) => [g, it.filter(x => x[0] !== 'takeoff' && x[0] !== 'landing')]) : NAV; // no take-off and landing pages for the A320 yet
// A folder of the briefing can hold several documents: tab "prep:crew" is document crew in folder prep.
const DOCS_OF = {}, docsOf = k => (DOCS_OF[k] || []).filter(x => !x[2] || x[2](F())); // third value: shown only when it is true for the flight
function setTab(p, t) { const [a, d] = t.split(':'); U.mtab[p] = a; if (d) U.sub[a] = d; }
const sub = k => { const l = docsOf(k).map(x => x[0]); return l.includes(U.sub[k]) ? U.sub[k] : l[0]; };
function go(p, tab) {
  if (!PAGES[p]) p = 'flights';
  U.ap = ''; page = p; if (tab) setTab(p, tab); $('#panel').classList.remove('on');
  const h = '#' + p + (U.mtab[p] ? '/' + U.mtab[p] + (p === 'briefing' && DOCS_OF[U.mtab[p]] ? ':' + sub(U.mtab[p]) : '') : ''); if (location.hash !== h) history.pushState(null, '', h);
  render(); $('#main').scrollTop = 0;
}
function fromHash() { const [p, t] = (location.hash === '#charts' ? '#map/charts' : location.hash).slice(1).split('/'); page = PAGES[p] ? p : 'flights'; if (t) setTab(page, page === 'techlog' && t === 'pages' ? 'log' : t); render(); }

function status() {
  const f = F(), cur = f && f.id === S.cur, d = new Date();
  $('#status').innerHTML = `<div class="${f && !cur ? 'warn' : ''}">${f ? `<b>${esc(f.callsign)}</b> · ${dmy(f.std)} · ${esc(f.reg)} · ${esc(f.type)}${cur ? '' : f.closed ? ' · Closed' : ' · Not current'}` : 'No flight'}</div><div class="b">${esc(TITLE[page].split(' · ')[0])}</div><div class="num"><span class="dot ${navigator.onLine ? 'ok' : 'warn'}" style="display:inline-block" title="${navigator.onLine ? 'Network available' : 'Offline'}"></span> ${hm(d.getTime())} UTC · ${dmy(d.getTime())}</div>`;
}
function header() {
  const f = F(); let mid = `<span class="mu">No current flight set</span>`;
  if (f) {
    const n = nav(f), late = Math.round((n.eta - n.pta) / 6e4), t = f.o;
    mid = `<div class="apt"><b>${esc(t.from.icao)}</b><span>${f.t.out ? 'ATD ' + hm(f.t.out) : 'ETD ' + hm(f.std)}Z</span></div><button class="ib" data-a="go" data-p="map" data-t="route" aria-label="Route map">${ic('route')}</button><div class="apt"><b>${esc(t.to.icao)}</b><span>${f.t.in ? 'ATA ' + hm(f.t.in) : (n.started ? 'RETA ' : 'ETA ') + hm(n.eta)}Z</span></div>${n.started && !f.t.in && late ? `<span class="pill ${late > 0 ? 'warn' : 'ok'}">${late > 0 ? '+' : ''}${late} min</span>` : ''}`;
  }
  const un = unread().length + cnOpen(NT.d).length, av = alerts().length;
  $('#header').innerHTML = (HOME ? `<a class="ib" href="${HOME}" aria-label="IJV home">${ic('home')}</a>` : '') + `<button class="ib" data-a="panel" aria-label="Open functions">${ic('menu')}</button><button class="brand" data-a="go" data-p="flights" aria-label="Flight Manager">${LOGO()}</button>${mid}<div class="sp"></div><button class="ib" data-a="search" aria-label="Search">${ic('search')}</button><button class="ib" data-a="alerts" aria-label="Notifications">${ic('bell')}${av ? `<span class="bdg a">${av}</span>` : ''}</button><button class="ib" data-a="go" data-p="library" aria-label="Library">${ic('book')}${un ? `<span class="bdg">${un}</span>` : ''}</button><button class="ib" data-a="go" data-p="map" aria-label="Map">${ic('map')}</button>${f ? `<button class="ib" data-a="flMenu" data-id="${f.id}" aria-label="Flight actions">${ic('dots')}</button>` : ''}`;
}
function alerts() {
  const a = [], f = F(), un = unread().filter(d => d.crit);
  if (un.length) a.push(['library', 'Unread', `${un.length} operationally critical document${un.length > 1 ? 's' : ''} not read`]);
  const nt = cnOpen(NT.d).length; if (nt) a.push(['library', 'NOTAM', `${nt} company NOTAM${nt > 1 ? 's' : ''} to acknowledge`]);
  if (f && !f.closed) {
    const st = acStatus(f.reg); if (st.k !== 'ok') a.push(['techlog', 'overview', `${f.reg}: ${st.t}`]); if (!f.t.out && hilCheck(f).some(x => x.k === 'bad')) a.push(['techlog', 'overview', 'The OFP does not keep the limits of the hold items']);
    const n = nav(f); if (n.state !== 'ok') a.push(['briefing', 'nav:log', n.state === 'bad' ? 'Expected landing fuel is below final reserve' : 'Expected landing fuel does not cover alternate plus final reserve']);
    if (!f.sign) a.push(['briefing', 'prep:accept', 'Flight not accepted yet']);
  }
  return a;
}
act.alerts = () => { const a = alerts(); dialog('Notifications', a.length ? a.map(x => `<button class="doc" style="margin-bottom:7px" data-a="go" data-p="${x[0]}" data-t="${x[1]}" data-close="1">${esc(x[2])}</button>`).join('') : '<p class="mu">Nothing needs your attention.</p>', [['Close', '', () => { }]]); };
act.panel = () => {
  $('#panel').innerHTML = `<nav class="pn" aria-label="Functions"><button class="bk" data-a="closepanel">← Back to ${esc(TITLE[page])}</button>${navOf().map(([g, it]) => `<h3>${g}</h3>${it.map(([p, t, i]) => `<button class="it${p === page ? ' on' : ''}" data-a="go" data-p="${p}">${ic(i)}<span>${t}</span>${p === 'library' && unread().length + cnOpen(NT.d).length ? `<span class="bdg">${unread().length + cnOpen(NT.d).length}</span>` : ''}</button>`).join('')}`).join('')}<div style="height:16px"></div><button class="fm" data-a="go" data-p="flights">FLIGHT MANAGER</button></nav>`;
  $('#panel').classList.add('on'); $('#panel .bk').focus();
};
act.closepanel = () => $('#panel').classList.remove('on');
act.go = e => { if (e.dataset.close) closeDialog(); if (e.dataset.p === 'library' && e.dataset.t) { U.lib = e.dataset.t; U.libTab = null; U.nt = 0; U.libQ = ''; go('library'); } else go(e.dataset.p, e.dataset.t); };
act.tab = e => { go(page, e.dataset.t); };
act.dlg = e => {
  const b = dlg && dlg[+e.dataset.i]; if (!b) return; const v = {};
  document.querySelectorAll('#modal [name]').forEach(x => v[x.name] = x.type === 'checkbox' ? x.checked : x.value.trim());
  if (b[2] && b[2](v) === false) return; if (dlg === b.owner || dlg) closeDialog(); save(); render();
};

function needFlight() { return `<div class="wrap"><div class="card empty"><h2>No current flight set</h2><p>Import your flight plan in the Flight Manager.</p><button class="btn p" data-a="go" data-p="flights">Open Flight Manager</button></div></div>`; }
function render() {
  autoCur();
  const m = $('#main'), keep = m.scrollTop, ae = document.activeElement, fb = ae && ae.dataset && ae.dataset.b;
  document.documentElement.dataset.theme = themeOf(); document.title = alName() + ' EFB';
  const f = F(), tabs = TABS[page] && (TABS[page].free || f) ? TABS[page](f) : null;
  if (tabs && !tabs.some(t => t[0] === U.mtab[page])) U.mtab[page] = tabs[0][0];
  document.body.classList.toggle('fold', !!tabs && page === 'briefing');
  $('#tabs').innerHTML = tabs ? tabs.map(([k, t, b, i]) => `<button class="tab${k === U.mtab[page] ? ' on' : ''}" data-a="tab" data-t="${k}"${k === U.mtab[page] ? ' aria-current="page"' : ''}>${i ? ic(i) : ''}<span>${t}</span>${b ? ` <span class="bdg a">${b > 99 ? '99+' : b}</span>` : ''}</button>`).join('') : '';
  m.className = page === 'library' || (['takeoff', 'landing'].includes(page) && isA330(f)) || (page === 'map' && f && U.mtab.map === 'route') ? 'flush' : ''; $('#bottom').innerHTML = '';
  m.innerHTML = PAGES[page](f, U.mtab[page]);
  const on = $('#tabs .on'); if (on) { const b = $('#tabs'), x = on.offsetLeft - b.offsetLeft; if (x < b.scrollLeft || x + on.offsetWidth > b.scrollLeft + b.clientWidth) b.scrollLeft = x - 40; }
  status(); header(); m.scrollTop = keep;
  if (fb) { const x = document.querySelector(`[data-b="${fb}"]`); if (x) { x.focus(); if (x.select && x.type === 'text') x.select(); } }
}
document.addEventListener('click', ev => {
  if (ev.target.id === 'panel') return act.closepanel();
  const e = ev.target.closest('[data-a]'); if (e && act[e.dataset.a] && !e.disabled) act[e.dataset.a](e, ev);
});
document.addEventListener('change', ev => {
  const e = ev.target; if (!e.dataset) return;
  if (e.dataset.c && act[e.dataset.c]) { act[e.dataset.c](e, ev); return; }
  clearTimeout(typed); if (e.dataset.b) { setP(e.dataset.b, e.type === 'checkbox' ? e.checked : e.value.trim()); save(); setTimeout(render, 0); }
});
// What the pilot types is stored without waiting for the next field: after a short pause, and when the window is closed or another app comes to the front
let typed = 0;
document.addEventListener('input', ev => { const e = ev.target; clearTimeout(typed); if (/^[fs]\./.test(e.dataset?.b || '') && /^(text|number|)$/.test(e.type) || e.dataset?.b && e.tagName === 'TEXTAREA') typed = setTimeout(() => { if (e.isConnected) { setP(e.dataset.b, e.value.trim()); save(); } }, 700); });
const typedAll = () => { const e = document.activeElement; if (/^(INPUT|TEXTAREA)$/.test(e?.tagName || '') && (e.dataset.b || e.dataset.c)) e.blur(); }; // leaving the field gives the change event
document.addEventListener('visibilitychange', () => { if (document.hidden) typedAll(); }); window.addEventListener('pagehide', typedAll);
document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && ev.target.matches?.('div[role=button][data-a]')) ev.target.click();
  if (ev.key === 'Escape') { if (dlg) closeDialog(); act.closepanel(); }
  if (ev.key === 'Enter' && dlg && ev.target.tagName === 'INPUT') { ev.preventDefault(); const i = dlg.findIndex(b => /p/.test(b[1] || '')); if (i >= 0) act.dlg({ dataset: { i } }); }
});
function boot() {
  if (LOGV) return logView();
  window.addEventListener('popstate', fromHash); window.addEventListener('online', status); window.addEventListener('offline', status);
  // closed flights stay 10 days, their AML pages and the flight history remain
  for (const [k, f] of Object.entries(S.flights)) if (f.closed && Date.now() - f.closed > 864e6) { delete S.flights[k]; if (S.view === k) S.view = null; }
  setInterval(status, 15000); alStart(); Object.values(S.flights).forEach(lsActual); fromHash(); autoStart(); docIndex(); ntLoad(); setInterval(() => { if (!document.hidden) ntLoad(); }, 6e5);
}
