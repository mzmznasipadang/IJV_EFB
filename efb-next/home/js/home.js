// IJV home page: clocks, flight widget, apps and settings. The airline EFBs (vGIA, later vCTV, vPAS, vSJY) are in their own folders.
'use strict';
const HKEY = 'ijv-home-1', $ = q => document.querySelector(q), p2 = v => String(Math.floor(v)).padStart(2, '0');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const H = { src: '', last: '', sb: '', code: '', how: '', theme: 'auto', ofp: null, va: null, ...read(HKEY) }; delete H.hoppie; // personal code of older versions, no longer used
const save = () => { try { localStorage.setItem(HKEY, JSON.stringify(H)); SYNC.touch(); return true; } catch (e) { toast('Data could not be saved in this browser'); return false; } };
let note = { sb: '', va: '' };
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2800); }
const hm = (ms, min = 0) => { const d = new Date(ms + min * 6e4); return p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()); }, zt = ms => ms ? hm(ms).replace(':', '') + 'Z' : '–';
const day = ms => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const line = f => (f?.callsign || '').slice(0, 3);

// Source chosen at the sign-in: 'va' = vAMSYS booking with its plan, 'sb' = latest SimBrief plan, 'pdf' = own OFP, loaded in vGIA
const useVa = () => H.src === 'va' && VA.linked();
// ---- flight ----
// The booking in vAMSYS decides. Route, registration and time zones come from the SimBrief plan with the same call sign.
const sameFlight = (a, b) => !!a && !!b && a.callsign === b.callsign && (!a.std || !b.std || Math.abs(a.std - b.std) < 1728e5);
function flownAll() { // closed flights in the EFB of an airline on this device, latest first
  return Object.values(AIRLINES).flatMap(a => a.store ? Object.values(read(a.store)?.flights || {}) : []).filter(f => f.closed && f.o).sort((a, b) => b.std - a.std).map(f => ({ callsign: f.callsign, reg: f.reg, std: f.t?.out || f.std, sta: f.t?.in || f.sta, from: f.o.from.icao, to: f.o.to.icao, fn: f.o.from.name, tn: f.o.to.name }));
}
const flown = () => flownAll()[0] || null;
function loaded() { // current flight of vGIA, for the source OFP PDF
  const s = read(AIRLINES.GIA.store), f = s?.flights?.[s.cur]; return f && !f.closed && f.o ? { callsign: f.callsign, reg: f.reg, std: f.std, sta: f.sta, from: f.o.from.icao, to: f.o.to.icao, fn: f.o.from.name, tn: f.o.to.name } : null;
}
// SimBrief always gives the latest plan, also after the booking is cancelled. A plan that the pilot has removed in vGIA is no next flight (user, 2026-12-27)
const dropped = o => { const s = read(AIRLINES.GIA.store); return !!o.key && !!s?.seen?.includes(o.key) && !Object.values(s.flights || {}).some(f => f.o?.rid + '/' + f.o?.gen === o.key); };
// Next flight of the roster that is not booked yet, for the widget
function rostered() { const now = Date.now(), R = rGet(); return R.plan.length ? rModel({ ...R, book: [] }, now).items.flatMap(i => i.duties.flatMap(d => d.legs || [])).filter(l => l.st === 'plan' && !l.dh && l.std > now).sort((a, b) => a.std - b.std)[0] || null : null; }
function flight() {
  const o = H.ofp, join = v => { const m = sameFlight(v, o) ? o : [flown()].find(x => sameFlight(v, x)); return { ...m, ...Object.fromEntries(Object.entries(v).filter(x => x[1])) }; };
  if (useVa()) return !H.va ? null : H.va.next ? { ...join(H.va.next), st: 'Next flight', booked: true } : H.va.last ? { ...join(H.va.last), st: 'Completed' } : null;
  if (H.src === 'pdf' && loaded()) return { ...loaded(), st: 'Next flight' };
  if (H.src !== 'pdf' && o && !dropped(o)) return { ...o, st: Date.now() < o.sta + 36e5 ? 'Next flight' : 'Completed' };
  if (H.va?.next && VA.linked()) return { ...join(H.va.next), st: 'Next flight', booked: true }; // SimBrief has nothing to fly, vAMSYS has (loadOfp)
  const l = flown(); return l && { ...l, st: 'Completed' };
}
// Airline menu: the booked flight, or the SimBrief plan as long as vAMSYS is not linked. Without one it stays with the open flight or the last one, so that the pilot can finish and read its AML, load sheet and report
const booked = () => { const l = [useVa() || H.src === 'pdf' ? H.va?.next : H.ofp, loaded(), H.va?.last, flown()].map(f => AIRLINES[line(f)]).find(Boolean); return l || (H.src === 'pdf' ? AIRLINES.GIA : null); };

const packOfp = j => { // the few values of a SimBrief plan that the home page needs
  const s = x => typeof x === 'string' || typeof x === 'number' ? String(x) : '', t = j.times, n = x => (+s(x) || 0) * 1000, z = x => s(x) === '' || isNaN(+s(x)) ? null : +s(x) * 60;
  return { key: s(j.params?.request_id) + '/' + n(j.params?.time_generated), callsign: (s(j.atc?.callsign) || s(j.general?.icao_airline) + s(j.general?.flight_number)).toUpperCase(), reg: s(j.aircraft?.reg).replace(/^(PK)(?=\w)/, 'PK-'), std: n(t.sched_out) || n(t.est_out), sta: n(t.sched_in) || n(t.est_in), from: s(j.origin.icao_code), to: s(j.destination.icao_code), fn: s(j.origin.name), tn: s(j.destination.name), fz: z(t.orig_timezone), tz: z(t.dest_timezone) };
};
async function loadOfp(quiet) {
  const u = H.sb; if (H.src === 'pdf' && VA.linked()) { const v = await VA.load().catch(() => null); if (v && H.src === 'pdf') { H.va = v; save(); draw(); } } if (H.src === 'va' || H.src === 'pdf') return; if (!u) { H.ofp = null; save(); draw(); return; }
  note.sb = 'Loading…'; draw();
  try {
    const r = await fetch('https://www.simbrief.com/api/xml.fetcher.php?json=1&' + (/^\d+$/.test(u) ? 'userid=' : 'username=') + encodeURIComponent(u)), j = await r.json().catch(() => null);
    if (u !== H.sb) return; // changed while loading
    if (!j?.origin || !j.destination || !j.times) { const no = /unknown user/i.test(String(j?.fetch?.status || '')); if (no) H.ofp = null; throw new Error(no ? NOUSER : 'No flight plan found'); }
    H.ofp = packOfp(j); note.sb = `${H.ofp.callsign} ${H.ofp.from}–${H.ofp.to}`;
  } catch (e) { if (u !== H.sb) return; note.sb = e instanceof TypeError ? 'No connection to SimBrief' : e.message; if (!quiet) toast(note.sb); }
  if (H.how === 'va' && !(H.ofp?.sta + 36e5 > Date.now() && !dropped(H.ofp))) { const v = await VA.load().catch(() => null); if (H.src !== 'sb') return; H.va = v; } // no plan to fly: is there a booking?
  save(); draw(); noBook();
}
const NOUSER = 'SimBrief does not know this user';
const ENDED = 'Your vAMSYS sign-in has ended. Please sign in again.';
async function checkId() { // the vAMSYS account decides who the pilot is, whatever the source of the flights
  if (H.how !== 'va') return; try { const id = await VA.who(); if (id && id !== H.code && H.how === 'va') { H.code = id; save(); show(location.hash.slice(1)); } } catch (e) { if (H.how === 'va' && !VA.linked()) signOut(ENDED); }
}
// No booking (user, 2026-12-27): a pop-up once per visit, not over another page. The mark is shared with vGIA in the same tab
async function noBook() {
  if (H.how !== 'va' || !signedIn(H) || !['va', 'sb'].includes(H.src) || sessionStorage.getItem('ijv-nobook') || document.hidden) return;
  if (H.src === 'sb') { if (!H.va || flight()?.st === 'Next flight') return; } else if (note.va !== 'Signed in' || H.va?.next) return;
  if ($('#home').inert || $('#nobook')) return; sessionStorage.setItem('ijv-nobook', '1');
  const d = document.createElement('dialog'); d.id = 'nobook'; d.setAttribute('aria-labelledby', 'nbt');
  d.innerHTML = '<h2 id="nbt">No flight booked</h2><p>Please book a flight. Open Crew Roster to book one of your schedule, or to choose another flight under Flights.</p><button type="button" class="p" data-k="r">Open Crew Roster</button><button type="button">Close</button>';
  d.onclick = e => { const b = e.target.closest('button'); if (b) { d.close(); if (b.dataset.k) act.roster(); } }; d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}
async function loadVa() {
  if (!useVa()) return; note.va = 'Loading…';
  try {
    H.va = await VA.load(); note.va = 'Signed in';
    let j = H.va.next ? await VA.plan(H.va.next.id) : null; if (H.va.next && !(j?.origin && j.destination && j.times)) j = await VA.near(H.va.next, j?.params?.user_id); H.ofp = j?.origin && j.destination && j.times ? packOfp(j) : null;
  } catch (e) { note.va = 'vAMSYS: ' + (e instanceof TypeError ? 'no connection' : e.message); if (!VA.linked()) return signOut(ENDED); }
  save(); draw(); noBook();
}
// ---- home screen ----
const pt = (a, r) => [(50 + r * Math.sin(a * Math.PI / 180)).toFixed(1), (50 - r * Math.cos(a * Math.PI / 180)).toFixed(1)];
function clock(name, min, now, here) { // min: minutes ahead of UTC, null = not known; here: the same for the location of the pilot
  const ok = min != null, d = new Date(now + (min || 0) * 6e4), h = d.getUTCHours(), m = d.getUTCMinutes(), dark = ok && (h < 6 || h >= 18), diff = ok ? min - here : 0;
  const hand = (a, r, w) => { const [x, y] = pt(a, r); return `<path d="M50 50L${x} ${y}" stroke-width="${w}"/>`; };
  const dt = Math.abs(diff), off = diff ? ` · ${diff > 0 ? '+' : '−'}${Math.floor(dt / 60)}${dt % 60 ? ':' + p2(dt % 60) : ''}h` : '';
  return `<div class="ck${dark ? ' dk' : ''}${ok ? '' : ' no'}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49"/>${Array.from({ length: 12 }, (_, i) => { const [x, y] = pt(i * 30 + 30, 39); return `<text x="${x}" y="${+y + 4}">${i + 1}</text>`; }).join('')}${ok ? hand(h % 12 * 30 + m / 2, 23, 5) + hand(m * 6, 37, 4) + '<circle class="hb" cx="50" cy="50" r="2.500"/>' : ''}</svg><b>${esc(name)}</b><span>${ok ? hm(now, min) + off : '–'}</span></div>`;
}
// Where the pilot is: at the departure aerodrome of the next flight, or where the last flight ended
// or where a jumpseat has brought the pilot since then (rSeat in roster.js)
function place(f) { const s = f?.st !== 'Next flight' && (rGet().seat || []).at(-1), c = s && !(f?.std > s.std) ? [rAp(s.to).c, rAp(s.to).n] : f && (f.st === 'Completed' ? [f.to, f.tn, f.tz] : [f.from, f.fn, f.fz]); for (const e of document.querySelectorAll('.status .loc')) { e.hidden = !c?.[0]; if (c?.[0]) e.querySelector('em').textContent = (CITIES[c[0]] || c[1] || '') + ' · ' + c[0]; } return c || []; }
// Icons at the top right: signal (quality of the connection), Wi-Fi and battery of the device. A browser that does not tell the battery (Safari, Firefox) shows none.
let batt = null;
function device() {
  const on = navigator.onLine, c = navigator.connection, q = !on ? 0 : !c?.effectiveType ? 4 : c.effectiveType !== '4g' ? { '3g': 2 }[c.effectiveType] || 1 : c.rtt > 300 || c.downlink < 2 ? 3 : 4, cell = c?.type === 'cellular', lv = batt ? Math.round(batt.level * 100) : 0;
  const net = on ? cell ? 'Mobile network' : 'Network available' : 'Offline', bt = batt ? `Battery ${lv} %${batt.charging ? ', charging' : ''}` : '';
  const h = `<svg class="sg" viewBox="0 0 20 14" role="img" aria-label="${on ? `Signal ${q} of 4` : 'No signal'}"><title>${net}</title>${[0, 1, 2, 3].map(i => `<rect x="${i * 5}" y="${9 - i * 3}" width="3.600" height="${5 + i * 3}" rx="1"${i < q ? '' : ' class="d"'}/>`).join('')}</svg>`
    + (cell ? '' : `<svg class="wf${on ? '' : ' d'}" viewBox="0 0 20 14" role="img" aria-label="${net}"><title>${net}</title><path d="M1.300 4.700a12.600 12.600 0 0117.400 0M4.300 7.900a8.300 8.300 0 0111.400 0"/><path class="f" d="M10 13.600l-3-3.100a4.300 4.300 0 016 0z"/>${on ? '' : '<path class="x" d="M3 1l14 12"/>'}</svg>`)
    + (batt ? `<svg class="bt${batt.charging ? ' ch' : lv <= 20 ? ' lo' : ''}" viewBox="0 0 29 14" role="img" aria-label="${bt}"><title>${bt}</title><rect class="o" x=".7" y=".7" width="24.600" height="12.600" rx="3.800"/><rect class="l" x="2.600" y="2.600" width="${Math.max(1.5, 20.8 * lv / 100).toFixed(1)}" height="8.800" rx="2.200"/><path d="M26.600 4.800c1.200.4 1.900 1.200 1.900 2.200s-.7 1.800-1.900 2.200z"/>${batt.charging ? '<path class="z" d="M14.300 1.800L9 7.700h3.200l-.9 4.500 5.300-5.900h-3.200z"/>' : ''}</svg>` : '');
  for (const e of document.querySelectorAll('.status .net')) if (e.dataset.h !== h) { e.dataset.h = h; e.innerHTML = h; }
}
navigator.getBattery?.().then(b => { batt = b; device(); for (const x of ['levelchange', 'chargingchange']) b.addEventListener(x, device); }).catch(() => {});
navigator.connection?.addEventListener?.('change', device);
// The status bar of the home screen, also on top of the Crew Roster (user, 2026-12-30); tick fills every bar on the page
const statusBar = () => `<div class="status">${document.querySelector('#home .status').innerHTML.replace(/<img[^>]*>/, '')}</div>`;
let nextUp = null; // flight of the roster that the widget shows
function tick() {
  const now = Date.now(), f = flight(), zone = (icao, z) => { if (z != null) return z; const n = icao && zoneOf(icao); return n ? zoneMin(n, now) : null; };
  const c = place(f), here = zone(c[0], c[2]) ?? -new Date(now).getTimezoneOffset(); // without a flight: the time of the device
  const put = (q, t) => { for (const e of document.querySelectorAll(q)) e.textContent = t; }; put('.status .lt', new Date(now + here * 6e4).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })); put('.status .zt', hm(now) + 'Z'); device();
  const n = nextUp, w = n ? { from: rAp(n.from).c, fn: rAp(n.from).n, to: rAp(n.to).c, tn: rAp(n.to).n } : f; // the clocks follow the flight of the widget
  const ck = [['UTC', 0], ['Jakarta', 420], [w?.from ? CITIES[w.from] || w.fn || w.from : 'Departure', zone(w?.from, w?.fz)], [w?.to ? CITIES[w.to] || w.tn || w.to : 'Destination', zone(w?.to, w?.tz)]]; // UTC and Jakarta always, each city once (user, 2026-12-27)
  $('#clocks').innerHTML = ck.filter((c, i) => ck.findIndex(x => x[0] === c[0]) === i).map(([n, m]) => clock(n, m, now, here)).join('');
}
const JETSVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 12c0-1-1-1.700-2.200-1.700H15L10 3H8l2.300 7.300H5.500L3.800 8H2.300l1 4-1 4h1.500l1.700-2.300h4.800L8 21h2l5-7.300h4.800C21 13.700 22 13 22 12z"/></svg>';
function empty() { // nothing to fly, neither a booking nor a plan: the widget shows the next flight of the roster at once (user, 2026-12-30); without a roster a completed flight stays for 12 hours
  const f = flight(), pdf = H.src === 'pdf'; if (f && f.st !== 'Completed' || !(useVa() ? H.va : pdf || H.sb && H.ofp)) return false;
  return !!rostered() || !pdf && (!f || f.sta < Date.now() - 432e5);
}
function widget() {
  const f = flight(), b = $('#flt'); nextUp = null; if (empty()) {
    const l = nextUp = rostered(), a = x => rAp(x).c || x; b.innerHTML = `<div class="r"><span>${l ? 'Next on your roster' : 'Next flight'}</span><span>${H.va ? 'Not booked' : ''}</span></div>` + (l ? `<div class="rt"><b>${esc(a(l.from))}</b>${JETSVG}<b>${esc(a(l.to))}</b></div><div class="r nm" style="text-transform:none"><span>Tap to book it in Crew Roster</span></div><div class="r tm"><div><span>Departure · ${day(l.std)}</span><b>${zt(l.std)}</b></div><div><span>Flight</span><b>${esc(rNr(l))}</b></div><div><span>Arrival</span><b>${zt(l.sta)}</b></div></div>` : '<div class="e"><b>No flight booked</b><span>Tap to book one in Crew Roster</span></div>'); return;
  }
  if (!f) { b.innerHTML = `<div class="r"><span>Next flight</span><span>${esc(H.code)}</span></div><div class="e"><b>No flight loaded</b><span>${useVa() ? note.va === 'Signed in' ? 'No booking in vAMSYS' : esc(note.va || 'Tap to load your booking') : H.src === 'pdf' ? 'Tap to load your OFP PDF in vGIA' : H.sb ? esc(note.sb || 'Tap to load your SimBrief plan') : 'Tap to enter your SimBrief username'}</span></div>`; return; }
  const sec = f.block || (f.std && f.sta > f.std ? (f.sta - f.std) / 1000 : 0), m = Math.round(sec / 60);
  b.innerHTML = `<div class="r"><span>${esc(f.callsign)}${f.reg ? ' · ' + esc(f.reg) : ''}</span><span>${f.st}</span></div>` + (f.from && f.to ? `<div class="rt"><b>${esc(f.from)}</b>${JETSVG}<b>${esc(f.to)}</b></div><div class="r nm"><span>${esc(f.fn)}</span><span>${esc(f.tn)}</span></div>` : '<div class="e"><b>Booked</b><span>Dispatch the flight in vAMSYS to see the route</span></div>') + `<div class="r tm"><div><span>Departure${f.std ? ' · ' + day(f.std) : ''}</span><b>${zt(f.std)}</b></div><div><span>Block time</span><b>${m ? Math.floor(m / 60) + 'h ' + p2(m % 60) + 'm' : '–'}</b></div><div><span>Arrival</span><b>${zt(f.sta)}</b></div></div>`;
}
const G = { // icon drawings, 100 x 100
  roster: '<g transform="translate(19.300 27.600) scale(.086)"><path fill="none" stroke="#2666f5" stroke-width="59" d="M328 185A117.500 117.500 0 1 0 328 333"/><path fill="#2666f5" d="M-145 203h65l41 124 41-124h64l-74 200h-63zM463 117h62l109 286h-61zM421 232l119 103H440l-25 68h-63zM662 117h196v56H721v59h120v53H721v59h137v59H662z"/></g>',
  steps: '<path class="l" d="M44 24h40M44 50h40M44 76h40M14 24l6 6 11-12M14 50l6 6 11-12M14 76l6 6 11-12"/>',
  book: '<path class="l" d="M50 30C40 21 26 20 14 23v52c12-3 26-2 36 7 10-9 24-10 36-7V23c-12-3-26-2-36 7zM50 30v52M24 37c6-.6 11 .3 16 3M24 50c6-.6 11 .3 16 3M76 37c-6-.6-11 .3-16 3M76 50c-6-.6-11 .3-16 3"/>',
  faq: '<path class="l" d="M24 20h52a10 10 0 0110 10v32a10 10 0 01-10 10H50L34 86V72H24a10 10 0 01-10-10V30a10 10 0 0110-10z"/><path class="l" d="M41 38c1-6 5-8 9-8 5 0 9 3 9 8 0 7-9 7-9 14M50 61v.5"/>',
  learn: '<path class="l" d="M50 24L10 42l40 18 40-18zM26 50v20c8 8 16 10 24 10s16-2 24-10V50M90 42v24"/>',
  charts: '<path class="s" d="M80 20L22 46l24 7 8 25z"/>',
  occ: '<g fill="none" stroke="#fff"><circle cx="50" cy="52" r="38" stroke-width="4"/><g stroke-width="2.200" opacity=".6"><ellipse cx="50" cy="52" rx="17" ry="38"/><path d="M50 14v76M12 52h76M17 33h66M17 71h66"/></g><path d="M22 72Q34 22 74 30" stroke="#ffc43d" stroke-width="5" stroke-linecap="round"/></g><circle cx="22" cy="72" r="6" fill="#ffc43d"/><path fill="#ffc43d" stroke="#3a4d98" stroke-width=".8" transform="translate(77 31) rotate(8) scale(1.350) translate(-12 -12)" d="M22 12c0-1-1-1.700-2.200-1.700H15L10 3H8l2.300 7.300H5.500L3.800 8H2.300l1 4-1 4h1.500l1.700-2.300h4.800L8 21h2l5-7.300h4.800C21 13.700 22 13 22 12z"/>', // globe with a route, chosen by the user (2026-12-28)
  mcc: '<g transform="translate(-5 -6.300) scale(.42)">' + SKYMARK + '</g>',
  safety: '<g transform="translate(10.500 9.500) scale(.23)">' + FOQADOTS + '</g>',
  gear: '<path class="s" fill-rule="evenodd" d="M44 16h12l2 9 7 3 8-5 8 8-5 8 3 7 9 2v12l-9 2-3 7 5 8-8 8-8-5-7 3-2 9H44l-2-9-7-3-8 5-8-8 5-8-3-7-9-2V48l9-2 3-7-5-8 8-8 8 5 7-3zM50 38a16 16 0 100 32 16 16 0 000-32z"/>'
};
function apps() { // key, name, colours, drawing or logo, link or action
  const a = booked();
  return [
    { t: 'Crew Roster', c: ['#ffffff', '#ffffff'], g: G.roster, a: 'roster' },
    ...(a ? [{ t: a.name, c: a.c, w: a.name, logo: a.logo, bd: cnOpen(NT.d, a === AIRLINES.PAS ? 'PAS' : 'GIA').length, ...(a.ready ? { href: a.path } : { soon: a.name }) }] : []),
    { t: 'My FOQA', n: 'Your own landings and grade', c: ['#ffffff', '#ffffff'], g: G.safety, a: 'myfoqa', bd: SF.mn }, ...(lnOn() ? [{ t: 'e-Learning', n: 'Exams of your recurrent training', c: ['#a06bff', '#4b1fa8'], g: G.learn, a: 'learn', bd: LN.n }] : []),
    { t: 'Charts', c: ['#6db4ff', '#0c62dd'], g: G.charts, href: CHARTS, out: 1 }, { t: 'EFB Manual', c: ['#35b59b', '#0b5c50'], g: G.book, a: 'manual' }, { t: 'Settings', c: ['#66718c', '#20283f'], g: G.gear, a: 'settings' }];
}
// Staff icons: only pilots on the staff list see them (occ.js)
const staffApps = () => isStaff() ? [{ t: 'OCC', n: 'Operational Control Center', c: ['#5a72cf', '#2b3b80'], g: G.occ, a: 'occ' }, { t: 'MCC', n: 'Maintenance Control Center', c: ['#001233', '#001233'], g: G.mcc, a: 'mcc', bd: mcBy('review').length }, { t: 'FOQA', n: 'Flight Operations Quality Assurance', c: ['#ffffff', '#ffffff'], g: G.safety, a: 'safety', bd: (SF.n || 0) + (SF.an || 0) }] : [];
const appBtn = x => { const s = `<i style="background:linear-gradient(160deg,${x.c[0]},${x.c[1]})">${x.logo || (x.w ? `<em>${esc(x.w)}</em>` : `<svg viewBox="0 0 100 100" aria-hidden="true">${x.g}</svg>`)}</i>${x.bd ? `<span class="bdg mcn" aria-label="${x.bd} to review">${x.bd}</span>` : ''}<span>${esc(x.t)}</span>`; return x.href ? `<a class="app" href="${x.href}"${x.out ? ' target="_blank" rel="noopener" aria-label="Charts, opens Navigraph Charts"' : ''}>${s}</a>` : `<button class="app${x.soon ? ' soon' : ''}" data-a="${x.a || 'soon'}" data-n="${esc(x.soon || '')}"${x.n ? ` title="${x.n}"` : ''}>${s}</button>`; };
function draw() { widget(); tick(); $('#apps').innerHTML = apps().map(appBtn).join(''); const st = staffApps(); $('#staff').innerHTML = '<p class="stl">Staff only</p>' + st.map(appBtn).join(''); $('#staff').hidden = !st.length; txShow(); if (!$('#settings').hidden) state(); }

// ---- settings ----
const act = { ...STAFF_ACT, ...CDB_ACT, ...CN_ACT, ...MCC_ACT, ...SF_ACT, ...LN_ACT, ...ROSTER_ACT };
function theme() { document.documentElement.dataset.theme = H.theme === 'auto' ? matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark' : H.theme; stTheme(); }
function settings() {
  const row = (l, k, ph, at = '') => `<label class="row"><span>${l}</span><input data-s="${k}" value="${esc(H[k])}" placeholder="${ph}" autocomplete="off" autocapitalize="off" spellcheck="false" ${at}></label>`;
  $('#settings').innerHTML = `<div class="sw"><header><button class="back" data-a="back" aria-label="Back to home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4l-8 8 8 8"/></svg>Back</button><span id="sv" role="status"></span></header><h1>Settings</h1>
<div class="card who"><i id="av"></i><div><b id="wn"></b><span id="ws"></span></div></div>
<h2>Account</h2><div class="card"><div class="row"><span>IJV ID</span><em>${esc(H.code)}</em></div><div class="row"><span>Signed in with</span><em>${H.how === 'va' ? 'vAMSYS' : 'Test mode, this computer only'}</em></div><button class="row lk" data-a="signout">Sign out</button></div><p>Your flights and settings are kept in your account on the IJV server: every device shows the same after the sign-in.</p>
<h2>Dispatch source</h2><div class="card"><div class="row"><span id="vn"></span><em id="vs"></em></div>${H.how === 'va' && !pdfOk(H) ? '' : '<button class="row lk" data-a="source">Change source</button>'}</div>
<h2>Appearance</h2><div class="card"><div class="seg" role="group" aria-label="Appearance">${[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, t]) => `<button data-a="theme" data-k="${k}">${t}</button>`).join('')}</div></div><p>Applies to this page and to the airline EFB. OCC and MCC have their own button.</p>
<h2>SimBrief</h2><div class="card">${row('Username', 'sb', 'Username or Pilot ID')}<button class="row lk" data-a="ofp">Load flight plan</button></div><p>${H.how === 'va' ? 'Optional. The EFB uses it to find the flight plan of your booking when vAMSYS does not have it.' : 'Used to load your latest OFP.'}</p>
${isStaff() ? `<h2>Telex</h2><div class="card">${txSettings()}</div><p>With telex standby on, telexes to ${esc(station())} arrive as long as this home page is open. No Hoppie code is needed.</p>` : ''}
<h2>App</h2><div class="card"><div class="row"><span>Your data</span><em id="syn"></em></div><div class="row"><span>SimBrief</span><em id="ss"></em></div></div>
<h2>About</h2><div class="card"><div class="row"><span>IJV EFB</span><em>${VERSION}</em></div><a class="row lk" href="privacy.html">Privacy</a></div><p>For flight simulation only. Not affiliated with any real airline.</p></div>`;
  state();
}
function state() {
  const c = H.code || 'Pilot'; $('#av').textContent = (c.match(/\d{1,4}$/) || [c.slice(0, 2)])[0]; $('#wn').textContent = c; $('#ws').textContent = H.src === 'pdf' ? 'OFP PDF' : H.src === 'va' ? 'vAMSYS booking' : H.sb ? 'SimBrief: ' + H.sb : 'Set your SimBrief username below';
  $('#syn').textContent = H.how !== 'va' ? 'On this device only' : SYNC.ok ? `Saved on the server ${hm(SYNC.ok)}Z` : 'Not yet saved on the server';
  $('#ss').textContent = H.src === 'va' ? H.sb || 'No username' : H.sb ? note.sb || 'Not loaded yet' : 'Set your username'; $('#vn').textContent = { va: 'vAMSYS booking', pdf: 'OFP PDF' }[H.src] || 'SimBrief'; $('#vs').textContent = H.src === 'va' ? note.va : H.src === 'pdf' ? 'Loaded in vGIA' : note.sb;
  document.querySelectorAll('[data-a=theme]').forEach(x => x.setAttribute('aria-pressed', x.dataset.k === H.theme));
}
// ---- sign-in: first vAMSYS (who is the pilot), then where the flights come from ----
let lg = null;
function login() {
  const id = !signedIn(H), c = lg.src, opt = (k, t, s, off) => `<label class="op${off ? ' off' : ''}"><input type="radio" name="src" value="${k}"${c === k ? ' checked' : ''}${off ? ' disabled' : ''}><span><b>${t}</b>${s}</span></label>`;
  $('#login').innerHTML = `<div class="lgc"><form class="lgf" id="lf" novalidate><div class="lgh"><img src="img/ijv-logo.png?v=1" alt="Indonesia Journey Virtual"><h1>${id ? 'Sign in to IJV EFB' : 'Flight setup'}</h1><p>${id ? 'Use your IJV account on vAMSYS' : 'Signed in as ' + esc(H.code) + (H.how === 'test' ? ' (test mode)' : '')}</p></div>
<div class="lgb">${id ? `<button type="button" class="go" data-a="vain" ${!VA.on() || lg.busy ? 'disabled' : ''}>${lg.busy ? 'Please wait…' : 'Sign in with vAMSYS'}</button><p class="hint">${VA.on() ? 'You sign in on the vAMSYS website. The EFB never sees your password.' : 'The vAMSYS sign-in is not set up yet.'}</p><p class="err" role="alert">${esc(lg.err)}</p>${LOCALHOST ? `<fieldset class="tst"><legend>Test mode</legend><p class="hint">Only on this computer, without a check of the ID. It does not exist in the online EFB.</p><label class="lf">IJV ID<input name="code" value="${esc(lg.code)}" placeholder="IJV0123" autocomplete="off" autocapitalize="characters" spellcheck="false"></label><button class="go alt" ${lg.busy ? 'disabled' : ''}>Continue in test mode</button></fieldset>` : ''}</div>` : `<fieldset><legend>Dispatch source</legend>${opt('va', 'vAMSYS booking', VA.linked() ? 'Load your active vAMSYS booking' : 'Not available in test mode', !VA.linked())}${VA.linked() ? '' : opt('sb', 'SimBrief', 'Load your latest SimBrief OFP')}${pdfOk(H) ? opt('pdf', 'OFP PDF', 'Load your own OFP') : ''}</fieldset>
${c === 'sb' ? `<label class="lf">SimBrief username or ID<input name="sb" value="${esc(lg.sb)}" placeholder="123456 or username" autocomplete="off" autocapitalize="off" spellcheck="false"></label>` : ''}
<p class="err" role="alert">${esc(lg.err)}</p><button class="go" ${lg.busy ? 'disabled' : ''}>${lg.busy ? 'Please wait…' : 'Continue'}</button><button type="button" class="out" data-a="signout">Sign out</button></div>`}
<div class="lgn"><b>For flight simulation use only. Not for real-world navigation or flight operations.</b><span>© 2026 Indonesia Journey Virtual · <a href="privacy.html">Privacy</a></span></div></form>
<div class="lga" aria-hidden="true"><svg viewBox="0 0 1000 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="k1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2a63"/><stop offset=".45" stop-color="#4a63ac"/><stop offset=".7" stop-color="#c79a6b"/><stop offset=".78" stop-color="#e8bd7c"/><stop offset=".785" stop-color="#2c3560"/><stop offset="1" stop-color="#0d1330"/></linearGradient><radialGradient id="k2" cx=".7" cy=".77" r=".45"><stop offset="0" stop-color="#ffe3ae" stop-opacity=".85"/><stop offset="1" stop-color="#ffe3ae" stop-opacity="0"/></radialGradient></defs><path fill="url(#k1)" d="M0 0h1000v900H0z"/><path fill="url(#k2)" d="M0 0h1000v706H0z"/><path fill="#26305f" d="M0 706V682l120-26 90 14 130-62 70 34 60-14 110 40 160 20 260 18z" opacity=".85"/><g class="wing" fill="url(#w2)" stroke="url(#w3)" transform="translate(60 40) scale(.8)"><use href="#wf"/><use href="#wf" transform="translate(1186 580) scale(.789) translate(-1186 -580)"/><use href="#wf" transform="translate(1186 580) scale(.578) translate(-1186 -580)"/></g></svg><div><b>Welcome aboard.</b><span>Indonesia Journey Virtual</span></div></div></div>`;
}
function askLogin(err = '') { lg = { src: H.last === 'pdf' && pdfOk(H) ? 'pdf' : VA.linked() ? 'va' : 'sb', sb: H.sb, code: H.code, err, busy: false }; }
function setup(err) { clearTimeout(wait); wait = 0; H.last = H.src || H.last; H.src = ''; H.va = H.ofp = null; note = { sb: '', va: '' }; save(); askLogin(err); history.replaceState(null, '', location.pathname); $('#login').hidden = true; show(''); }
function signOut(err) { if (!occLeave('')) return; H.how = H.code = ''; Object.assign(OM, { sel: 0, telex: false, text: '', to: '', l: [], at: 0 }); clearTimeout(OM.poll); OM.poll = 0; clearTimeout(FW.bg); FW.bg = 0; if ($('#fwb')) $('#fwb').hidden = true; TX.length = 0; txShow(); localStorage.removeItem(TXKEY); localStorage.removeItem(VKEY); setup(err); }
act.signout = () => signOut(); act.source = () => setup();
act.vain = () => { if (lg.busy) return; lg.err = ''; lg.busy = true; login(); VA.login().catch(() => { lg.busy = false; lg.err = 'The sign-in page of vAMSYS could not be opened.'; login(); }); };
document.addEventListener('change', ev => { if (!ev.target.closest('#lf')) return; if (ev.target.name !== 'src') return; lg.src = ev.target.value; lg.err = ''; login(); $('#lf [name=src]:checked').focus(); });
document.addEventListener('submit', async ev => {
  ev.preventDefault(); if (ev.target.id !== 'lf' || lg.busy) return; const fail = (t, n) => { lg.err = t; lg.busy = false; login(); $(`#lf [name=${n}]`)?.focus(); };
  if (!signedIn(H)) { // test mode
    if (!LOCALHOST) return; const id = cleanId(lg.code); if (!/^[A-Z]{3}\d{1,5}$/.test(id)) return fail('Enter your IJV ID, for example IJV0123.', 'code');
    H.how = 'test'; H.code = id; save(); askLogin(); login(); return $('#lf [name=src]:checked')?.focus();
  }
  if (lg.src === 'sb' && !/^[\w.-]+$/.test(lg.sb)) return fail(lg.sb ? 'Use letters, numbers and . _ - only.' : 'Enter your SimBrief username or ID.', 'sb');
  lg.err = ''; lg.busy = true; login();
  if (lg.src === 'va') { H.src = 'va'; lg.busy = false; save(); show(location.hash.slice(1)); return loadVa(); }
  if (lg.src === 'pdf') { H.src = 'pdf'; H.va = H.ofp = null; lg.busy = false; save(); return location.assign(AIRLINES.GIA.path + '#flights/pdf'); } // the file is chosen in vGIA
  H.sb = lg.sb; await loadOfp(true); if (!signedIn(H)) return; if (note.sb === NOUSER) return fail(NOUSER + '.', 'sb');
  H.src = 'sb'; H.va = null; save(); show(location.hash.slice(1));
});
// EFB Manual (user, 2026-12-28): opens like a folder of iOS with one icon for each manual. The First Flight Guide is the same for everybody. The guides to the OFP, load sheet, data cards, AML and calculator stand in the library of vGIA only (user, 2026-12-28). The server gives staff their own edition with OCC, MCC and FOQA. Read only, like the manuals in the library
const MANUALS = { guide: ['First Flight Guide', 'EFB-GUIDE', 'steps', ['#ffb14a', '#e06a00']], book: ['EFB Manual', 'EFB', 'book', ['#35b59b', '#0b5c50']], faq: ['FAQ', 'EFB-FAQ', 'faq', ['#6f9bff', '#2b46c8']] }; // title, document, icon, colours
async function efbManual(p) {
  const e = $('#manual'), k = p.split('/')[1], head = `<header class="mnh"><button class="back" data-a="back" aria-label="Back to home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4l-8 8 8 8"/></svg>Back</button><b>${MANUALS[k]?.[0] || 'EFB Manual'}</b>`; e.classList.toggle('fold', !MANUALS[k]);
  if (!MANUALS[k]) { e.innerHTML = `<button class="fdb" data-a="back" aria-label="Back to home"></button><h1>EFB Manual</h1><nav class="fdp" aria-label="Manuals">${Object.entries(MANUALS).map(([x, [t, , g, c]]) => `<a class="app" href="#manual/${x}" aria-label="${t}"><i style="background:linear-gradient(160deg,${c[0]},${c[1]})"><svg viewBox="0 0 100 100" aria-hidden="true">${G[g]}</svg></i><span>${t}</span></a>`).join('')}</nav><button class="back" data-a="back">Close</button>`; return; }
  const id = MANUALS[k][1]; e.innerHTML = head + `<select id="mnt" aria-label="Go to" hidden></select></header><p id="mnp" role="status">Loading…</p><iframe id="mnf" title="${MANUALS[k][0]}" hidden></iframe>`;
  const o = $('#mnf'), say = t => { if (o.isConnected) $('#mnp').textContent = t; }; let r;
  try { r = H.how === 'va' ? await fetch('api/doc?id=' + id, { headers: { Authorization: 'Bearer ' + await VA.key() } }) : await fetch(`gia/docs/${id}${k === 'book' && isStaff() ? '-STAFF' : ''}.html`); } catch (x) { return say('No connection. Open the manual again later.'); }
  if (!r.ok) return say(r.status === 403 ? 'Sign in with vAMSYS to read the manual.' : 'The manual cannot be loaded at the moment. Open it again later.'); const t = await r.text(); if (!o.isConnected) return;
  o.onload = () => {
    const d = o.contentDocument, pg = d?.querySelector('.page'); if (!pg) return; const s = d.createElement('style'), go = k => d.getElementById(k)?.scrollIntoView(); s.textContent = '@media screen{body{background:#5c6670}.bd{overflow:visible}.page{margin:0 auto 10px;background:#fff}}@media print{body{zoom:1!important}}'; d.head.append(s); noPrint(d);
    const c = JSON.parse(d.getElementById('m').textContent).ch, m = $('#mnt'); m.innerHTML = '<option value="">Contents</option>' + c.map(x => `<optgroup label="${x.n} ${x.t}">${x.toc.filter(y => y[0] < 2).map(y => `<option value="s${y[1]}">${y[1]} ${y[2]}</option>`).join('')}</optgroup>`).join(''); m.onchange = () => { if (m.value) go(m.value); m.value = ''; };
    d.addEventListener('click', ev => { const a = ev.target.closest('a[href^="#"]'); if (a) { ev.preventDefault(); go(a.getAttribute('href').slice(1)); } });
    m.hidden = false; const w = pg.offsetWidth, fit = () => { if (o.clientWidth) d.body.style.zoom = Math.min(1.5, (o.clientWidth - 18) / w); }; fit(); new ResizeObserver(fit).observe(o);
  };
  $('#mnp').hidden = true; o.hidden = false; o.srcdoc = t.replace('<meta charset="utf-8">', '$&<meta name="format-detection" content="telephone=no,date=no,address=no,email=no"><meta name="chrome" content="nointentdetection">'); // the frame must be on the screen first: the manual measures its pages while it loads
}
const SHEETS = { login, settings, roster, occ, mcc, safety, manual: efbManual };
function show(p) {
  if (H.src === 'pdf' && !pdfOk(H)) { H.src = ''; save(); askLogin(); }
  if (H.how === 'va' && signedIn(H) && (H.src === 'sb' || !H.src && !pdfOk(H) && !lg?.busy)) { H.src = 'va'; H.ofp = null; save(); } // everybody works with the vAMSYS booking (user, 2026-12-27); SimBrief alone is left for the test mode
  if (!H.src || !signedIn(H)) p = 'login'; else if (p === 'login') p = '';
  if (!occLeave(p)) return; if (['occ', 'mcc', 'safety'].includes(p.split('/')[0]) && !isStaff()) { p = ''; history.replaceState(null, '', location.pathname); }
  const path = p; p = p.split('/')[0]; if (p === 'myfoqa' || p === 'learn') p = 'safety'; // occ has pages below it; My FOQA and e-Learning stand in the frame of FOQA
  stTheme(); for (const k in SHEETS) { const e = $('#' + k), on = k === p; if (on && (e.hidden || k === 'manual' || k === 'occ' || k === 'mcc' || k === 'safety')) { SHEETS[k](path); e.hidden = false; e.querySelector('.back')?.focus(); } else e.hidden = !on; }
  $('#home').inert = p in SHEETS; if (!(p in SHEETS)) draw(); txSeen(); txListen(); fwListen(); sfListen(); cnListen(); if ($('#fwb')) fwAlarm();
}
act.roster = () => { location.hash = 'roster'; };
for (const k of ['occ', 'mcc', 'safety', 'myfoqa', 'manual']) act[k] = () => { location.hash = k; };
act.settings = () => { location.hash = 'settings'; };
act.back = () => { const h = location.hash.slice(1); if (h.split('/').length > 2 || h.startsWith('manual/')) { location.hash = h.split('/').slice(0, -1).join('/'); return; } flush(); history.replaceState(null, '', location.pathname); show(''); };
act.theme = e => {
  H.theme = e.dataset.k; for (const a of Object.values(AIRLINES)) { const s = a.store && read(a.store); if (s?.set) { s.set.theme = H.theme; localStorage.setItem(a.store, JSON.stringify(s)); } } // the airline EFB gets the same theme
  if (save()) saved(); theme(); state(); };
act.ofp = () => { flush(); if (useVa()) return loadVa(); if (H.src === 'pdf') return toast('The dispatch source is OFP PDF'); if (!H.sb) return toast('Enter your SimBrief username first'); loadOfp(); };
act.soon = e => toast(e.dataset.n + ' is not available yet');
act.flight = () => { if (empty()) return act.roster(); const a = booked(), f = flight(); if (!useVa() && !H.sb && H.src !== 'pdf') return act.settings(); if (f && a) return a.ready ? location.assign(a.path) : toast(a.name + ' is not available yet'); useVa() ? loadVa() : loadOfp(); };
// Every change is saved at once; the plan is loaded when typing has stopped
let wait = 0; function flush() { if (wait) { clearTimeout(wait); wait = 0; loadOfp(); } }
function saved() { const e = $('#sv'); if (!e) return; e.textContent = 'Saved'; clearTimeout(saved.t); saved.t = setTimeout(() => { e.textContent = ''; }, 1800); }
document.addEventListener('input', ev => {
  if (ev.target.closest('#lf') && ['sb', 'code'].includes(ev.target.name)) { lg[ev.target.name] = ev.target.value.trim(); return; }
  const k = ev.target.dataset.s; if (!k) return;
  H[k] = ev.target.value.trim(); if (k === 'sb') { H.ofp = null; note.sb = ''; clearTimeout(wait); wait = setTimeout(flush, 1200); }
  if (save()) saved(); state();
});

document.addEventListener('click', ev => { const e = ev.target.closest('[data-a]'); if (e && act[e.dataset.a]) act[e.dataset.a](e); });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && $('#home').inert) act.back(); });
window.addEventListener('hashchange', () => show(location.hash.slice(1)));
window.addEventListener('pageshow', ev => { if (ev.persisted) { Object.assign(H, read(HKEY)); draw(); } });
matchMedia('(prefers-color-scheme: light)').addEventListener('change', theme);
window.addEventListener('online', tick); window.addEventListener('offline', tick);
// New data of the pilot from the server (sync.js)
SYNC.busy = () => !$('#login').hidden || !!ED.id || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
SYNC.load = () => { const old = H.src + H.sb; Object.assign(H, read(HKEY)); theme(); if (!H.src || !$('#login').hidden) return; show(location.hash.slice(1)); if (old !== H.src + H.sb) useVa() ? loadVa() : loadOfp(true); };
(async () => {
  theme(); let err = ''; if (!signedIn(H)) { if (H.how === 'va') err = ENDED; H.how = ''; } askLogin(err); lg.busy = /[?&]state=/.test(location.search); if (lg.busy || !signedIn(H)) show('');
  const back = await VA.callback();
  if (back !== null) { // back from vAMSYS: the profile says who the pilot is
    const toBook = sessionStorage.getItem('ijv-book'), what = /"seat"/.test(toBook) ? 'Jumpseats' : 'Bookings', id = back && await VA.who().catch(() => ''); if (id && id === H.code && H.how === 'va' && H.src) { if (toBook) history.replaceState(null, '', '#roster'); toast(what + ((what === 'Bookings' ? VA.more() : VA.seat()) ? ' are allowed' : ' were not allowed')); } else if (id) Object.assign(H, { code: id, how: 'va', last: H.src || H.last, src: '', va: null, ofp: null }); else if (toBook && signedIn(H)) { history.replaceState(null, '', '#roster'); toast(what + ' were not allowed'); } else if (!signedIn(H) || back) { H.how = ''; localStorage.removeItem(VKEY); err = back ? 'vAMSYS did not send your pilot profile. Please try again.' : 'The sign-in with vAMSYS did not work. Please try again.'; }
    save(); if (id) SYNC.again();
  }
  if (H.how === 'va' && signedIn(H) && !H.src) await SYNC.first(); // the last choice of the pilot, also from another device
  askLogin(err); $('#login').hidden = true; show(location.hash.slice(1)); acSync(); AMLNET.run(); setInterval(tick, 10000);
  const again = () => { if (!signedIn(H)) { if (H.how) signOut(ENDED); return; } checkId(); if (useVa()) loadVa(); else if (H.src && (H.sb || H.src === 'pdf')) loadOfp(true); }; again(); let at = Date.now(); setInterval(() => { if (!document.hidden) { at = Date.now(); again(); } }, 3e5);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - at > 15000) { at = Date.now(); again(); } }); // a plan may have been made in another tab
})();
