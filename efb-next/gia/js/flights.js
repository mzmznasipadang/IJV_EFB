// Flight Manager: current flight, open and closed flights, import. Flights come from vAMSYS, SimBrief or the pilot's own OFP as a PDF (ofppdf.js).
'use strict';
TABS.flights = () => [['open', 'OPEN'], ['closed', 'CLOSED']]; TABS.flights.free = true;
function flightCard(f, big) {
  const o = f.o, sel = f.id === S.cur, e = nav(f);
  return `<div class="card fl${sel ? ' sel' : ''}" ${big ? '' : `data-a="viewFlight" data-id="${f.id}"`}><div class="row sb"><b>${esc(f.callsign)}</b><span class="mu num">${dmy(f.std)} · ${esc(f.reg)} · ${esc(f.type)}</span></div><div class="row sb" style="margin:8px 0"><div><div class="big">${esc(o.from.iata || o.from.icao)}</div><span class="mu num">${hm(f.t.out || f.std)}</span></div><div class="mu c">${dur(o.ete)}<br>${n0(o.dist)} NM</div><div class="r"><div class="big">${esc(o.to.iata || o.to.icao)}</div><span class="mu num">${hm(f.t.in || (e.started ? e.eta : f.sta))}</span></div></div><div class="row sb"><div class="row">${o.src === 'Estimate' ? '<span class="pill">Estimate</span>' : `<span class="pill">EDNO ${esc(p2(num(o.release) || 1))}</span><span class="mu sm num">OFP ${dmy(o.gen)} ${hm(o.gen)}Z</span>`}${f.sign ? '<span class="pill">Accepted</span>' : ''}${f.pirep ? '<span class="pill">PIREP</span>' : ''}${f.closed ? '<span class="pill">Closed</span>' : ''}${f.closed && postOk(f) ? `<span class="pill warn">${f.aml?.sign ? 'Report open' : 'AML not signed'}</span>` : ''}</div><div class="row">${f.closed ? '' : sel ? `<button class="btn s" data-a="goFlight" data-id="${f.id}" data-p="map">MAP</button>` : `<button class="btn s" data-a="setCur" data-id="${f.id}">SET AS CURRENT</button>`}<button class="btn s" data-a="goFlight" data-id="${f.id}" data-p="briefing">BRIEFING</button><button class="btn s" data-a="flMenu" data-id="${f.id}" aria-label="More actions">⋮</button></div></div></div>`;
}
PAGES.flights = (_, tab) => {
  const all = Object.values(S.flights).sort((a, b) => a.std - b.std), cur = S.flights[S.cur], rest = all.filter(f => tab === 'closed' ? f.closed : !f.closed && f.id !== S.cur), next = tab === 'open' && cur ? rest.filter(f => f.std >= cur.std) : [], list = rest.filter(f => !next.includes(f)), grid = l => `<div class="grid">${l.map(f => flightCard(f)).join('')}</div>`;
  return `<div class="wrap"><div class="row sb" style="margin-bottom:12px"><div class="mu sm">${esc(S.set.name || 'Pilot name not set')}${S.set.id ? ' · ' + esc(S.set.id) : ''} · <span id="auto">${esc(autoText())}</span></div><div class="row"><button class="btn p" data-a="importFlight">IMPORT FLIGHT</button></div></div>
${tab === 'open' ? `<h3>Current flight</h3>${cur ? flightCard(cur, 1) : `<div class="card empty">No current flight set${all.length ? '' : '. Import your flight plan first.'}</div>`}<h3>Next flight${next.length > 1 ? 's' : ''}</h3>${next.length ? grid(next) : '<div class="card empty">No next flight. A new flight plan for another route is stored here.</div>'}${list.length ? '<h3>Other open flights</h3>' : ''}` : '<p class="mu sm">A flight closes by itself 15 minutes after its PIREP. Closed flights stay here for 10 days and can be reopened; flights with a PIREP stay in your logbook.</p>'}
${list.length ? grid(list) : tab === 'closed' ? '<div class="card empty">No closed flights</div>' : ''}${tab === 'closed' ? flownCard() : ''}</div>`;
};
act.viewFlight = (e, ev) => { if (ev.target.closest('button') && ev.target.closest('button') !== e) return; S.view = e.dataset.id; save(); go('briefing', 'dash'); };
act.goFlight = e => { S.view = e.dataset.id; save(); go(e.dataset.p, e.dataset.p === 'briefing' ? 'dash' : undefined); };
function makeCurrent(id) {
  const old = S.flights[S.cur], set = () => { S.cur = S.view = id; save(); render(); toast('Current flight set'); };
  if (!old || old.closed || old.id === id) return set();
  dialog('Replace the current flight?', `<p>${esc(old.callsign)} is the current flight. It stays in the list of open flights.</p>`, [['Cancel'], ['Set as current', 'p', () => { S.cur = S.view = id; }]]);
}
act.setCur = e => makeCurrent(e.dataset.id);
// Without a current flight the EFB takes one by itself: the one that has started, otherwise the next one. Plans that ended more than a day ago are left to the pilot.
const pickCur = () => { const l = Object.values(S.flights).filter(f => !f.closed && (f.t.out || f.sta + 864e5 > Date.now())).sort((a, b) => a.std - b.std); return l.find(f => f.t.out) || l.find(f => f.sta > Date.now()) || l.at(-1) || null; };
function autoCur() { const c = S.flights[S.cur]; if (c && !c.closed) return; const f = pickCur(); if (f) { S.cur = f.id; if (!S.flights[S.view]) S.view = f.id; save(); } }
function addFlight(f) { S.flights[f.id] = f; if (!S.flights[S.cur] || S.flights[S.cur].closed) S.cur = f.id; S.view = f.id; ac(f.reg, f.type); save(); }

// Menu of the sources. It opens by itself when the pilot has no flight, neither here nor on the server. The last choice becomes the dispatch source on all devices.
const hNow = () => { try { return JSON.parse(localStorage.getItem(IJV)); } catch (e) { return null; } }, pdfMay = () => !!HOME && pdfOk(hNow()), anyOpen = () => Object.values(S.flights).some(f => !f.closed);
function setSrc(k) { const h = HOME && hNow(); if (!h || h.src === k) return; Object.assign(h, { src: k, ofp: null, va: null }); localStorage.setItem(IJV, JSON.stringify(h)); }
act.importFlight = () => {
  const b = (a, t, s, off) => `<button class="doc" style="display:block;width:100%;margin-bottom:8px;text-align:left" data-a="${a}"${off ? ' disabled' : ''}><b>${t}</b><br><span class="mu sm">${s}</span></button>`, va = typeof VA !== 'undefined' && VA.linked();
  dialog('Import flight', `<div id="imenu"><p class="mu">Where is your flight plan?</p>${b('impVa', 'vAMSYS booking', va ? 'The flight plan of your next booking' : 'Not available in test mode', !va)}${va ? '' : b('impSb', 'SimBrief', 'Your latest SimBrief flight plan')}${pdfMay() ? b('impPdf', 'OFP PDF', 'Your own OFP as a file') : ''}<p id="im" class="mu sm" role="status"></p></div>`, [['Cancel']]); if (va) impBare();
};
act.impVa = async () => {
  $('#im').textContent = 'Loading…'; let t = 'There is no Garuda booking in vAMSYS. Book a flight in Crew Roster first.';
  try { const l = await VA.plans('GIA'); if (!$('#imenu')) return; if (l.length) { setSrc('va'); return takeSb(l[0]); } if (VA.bare.length) return impBare(); if (VA.booked) { impBare(); if ($('#im')) return; } } catch (e) { t = 'Not loaded: ' + (e.message === 'Failed to fetch' ? 'no connection to vAMSYS.' : e.message); } if ($('#im')) $('#im').textContent = t;
};
// Booked, but no flight plan yet: the way to Generate flight plan of this booking
function impBare() { const b = VA.bare[0], m = $('#im'); if (m && (b || VA.odd)) m.innerHTML = `${b ? `<b>${esc(b.cs)} is booked, but vAMSYS has no flight plan for it yet.</b> ${esc(b.why)}<br><button class="btn p" style="margin-top:8px" data-a="impGen">Make the flight plan</button>` : `<b>The flight plan in vAMSYS is not complete.</b> Please send this line to staff: ${esc(VA.odd)}`}${VA.sbUser() ? '' : `<br><label class="f" style="margin-top:12px">Already made in SimBrief? Your SimBrief username or ID<input name="sbn" autocomplete="off" autocapitalize="off" spellcheck="false"></label><button class="btn" style="margin-top:8px" data-a="impFind">Find my flight plan</button>`}`; }
act.impFind = () => { const u = $('#im [name=sbn]').value.trim(); if (!/^[\w.-]+$/.test(u)) return $('#im [name=sbn]').focus(); S.set.sb = u; save(); ijv(true); act.impVa(); };
act.impGen = () => { sessionStorage.setItem('ijv-plan', String(VA.bare[0]?.id || '')); location.assign(HOME + '#roster'); };
act.impPdf = () => pdfDialog();
act.impSb = () => dialog('Import from SimBrief', `<p class="mu">Load your latest SimBrief plan.</p><div class="row" style="justify-content:start;margin:0 0 14px;align-items:end"><div style="flex:1">${field('SimBrief username or pilot ID', 'sb', S.set.sb)}</div></div><p id="im" class="mu sm"></p>`, [['Cancel'], ['Load from SimBrief', 'p', v => { fetchSb(v.sb); return false; }]]);
async function fetchSb(u) {
  const m = $('#im'); if (!u) { m.textContent = 'Enter your SimBrief username first.'; return; }
  m.textContent = 'Loading…';
  try {
    const r = await fetch(sbUrl(u));
    const j = await r.json().catch(() => null); if (!r.ok || !j || !j.navlog) throw new Error(j?.fetch?.status || 'SimBrief has no plan for this user.');
    S.set.sb = u; setSrc('sb'); takeSb(j);
  } catch (e) { if ($('#im')) $('#im').textContent = 'Not loaded: ' + e.message + (navigator.onLine ? '' : ' You are offline.'); }
}
// Is this the same flight? Same call sign and route within 12 hours. Anything else is another flight.
const sameSb = f => Object.values(S.flights).filter(x => !x.closed && x.callsign === f.callsign && x.o.from.icao === f.o.from.icao && x.o.to.icao === f.o.to.icao && Math.min(Math.abs(x.std - f.std), Math.abs((x.std0 || x.std) - f.std)) < 432e5).sort((a, b) => Math.abs(a.std - f.std) - Math.abs(b.std - f.std))[0];
const sbKey = o => o.rid + '/' + o.gen;
// Stores a plan and returns what happened: 'new', 'rev' (new edition of a flight), 'same' or '' (left out, automatic loading only)
function putSb(j, auto) { // j: answer of SimBrief, or a plan already read from a PDF
  const h = j.o ? j : parseSimbrief(j), f = newFlight(h, h.o), o = f.o, same = sameSb(f), old = same?.o.src === o.src ? same.o : null, seen = S.seen ||= [];
  if (auto) {
    if (same?.o.src === 'OFP PDF') return ''; // the pilot flies with the own OFP
    if (!num(j.params?.time_generated) || !/^GIA/.test(f.callsign + ' ') && !/^GIA/.test(h.no) || Math.max(o.gen + 864e5, f.sta + 36e5) < Date.now()) return '';
    if (seen.includes(sbKey(o)) || Object.values(S.flights).some(x => x.o.src === 'SimBrief' && sbKey(x.o) === sbKey(o)) || old && o.gen <= old.gen) return '';
    if (same?.t.out) { if (U.late !== sbKey(o)) { U.late = sbKey(o); toast('A new flight plan is available. The flight has started, so it was not loaded.'); } return ''; }
  }
  const again = old && o.gen === old.gen, ed = j.o ? num(o.release) : Math.max(old ? (num(old.release) || 1) + (again ? 0 : 1) : 1, num(o.release)); o.release = String(ed);
  if (!seen.includes(sbKey(o))) { seen.push(sbKey(o)); if (seen.length > 30) seen.shift(); }
  if (same) { // new edition: keep times and logs, ask for a new acceptance
    const etd = same.std; if (same.swap && same.type === f.type && f.reg === same.swap.from) f.reg = same.reg; else { delete same.swap; if (f.reg !== same.reg) acLeave(same); }
    Object.assign(same, { type: f.type, reg: f.reg, std: f.std, sta: f.sta, o, sign: null, ...([f, same].some(q => isA330(q) || isB738(q) || isB777(q)) ? { tk: undefined, to: {}, lk: undefined, ld: {} } : {}) }); if (!same.t.off) { same.log = {}; if (!same.ls.sign) same.ls = f.ls; } if (same.std0) { const e = etd; if (same.std0 === f.std && !same.t.out) etdMove(same, e); else delete same.std0; } /* the new OFP still has the old STD: the ETD of the pilot stays */ ac(f.reg, f.type); lsActual(same); if (!auto) S.view = same.id; save(); U.put = same; standLoad(same, !auto); enrLoad(same); return again ? 'same' : 'rev';
  }
  const v = S.view; addFlight(f); lsActual(f); save(); if (auto && S.cur !== f.id) { S.view = v; save(); } U.put = f; standLoad(f); enrLoad(f); return 'new';
}
function takeSb(j) { const k = putSb(j); closeDialog(); go('briefing', 'dash'); toast(k === 'new' ? 'Flight imported' : `OFP EDNO ${U.put.o.release} loaded. A new acceptance is needed.`); }

// Automatic loading: the plans of the vAMSYS bookings when the pilot is signed in there, and the latest SimBrief plan of the user
const AUTO = { at: 0, ok: 0, msg: '', busy: false };
const sbUrl = u => 'https://www.simbrief.com/api/xml.fetcher.php?json=1&' + (/^\d+$/.test(u) ? 'userid=' : 'username=') + encodeURIComponent(u);
const typing = () => !!dlg || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
// Source chosen at the sign-in of the home page: 'va', 'sb', 'pdf', or '' without the home page
const source = () => { try { const s = HOME ? JSON.parse(localStorage.getItem(IJV))?.src || '' : ''; return s === 'sb' && VA.linked() ? 'va' : s; } catch (e) { return ''; } }; // SimBrief alone: test mode only
if (HOME) { let h = null; try { h = JSON.parse(localStorage.getItem(IJV)); } catch (e) { /* not signed in */ } if (!h?.src || !signedIn(h) || h.src === 'pdf' && !pdfOk(h)) location.replace(HOME); } // the sign-in is on the home page
const hasVa = () => !['sb', 'pdf'].includes(source()) && typeof VA !== 'undefined' && VA.linked();
const sbUser = () => ['va', 'pdf'].includes(source()) ? '' : S.set.sb;
async function autoSb(wait = 0) {
  if (AUTO.busy || document.hidden || !navigator.onLine || Date.now() - AUTO.at < wait || !sbUser() && !hasVa()) return;
  AUTO.busy = true; AUTO.at = Date.now(); const plans = [], u = sbUser(); let bad = '';
  try {
    if (hasVa()) try { plans.push(...await VA.plans('GIA')); } catch (e) { bad = 'no answer from vAMSYS'; }
    if (u) try { const r = await fetch(sbUrl(u)), j = await r.json().catch(() => null); if (j?.navlog) plans.push(j); else bad = /unknown user/i.test(j?.fetch?.status || '') ? 'SimBrief does not know this user' : 'no plan in SimBrief'; } catch (e) { bad = 'no connection to SimBrief'; }
    while (SYNC.busy()) await new Promise(r => setTimeout(r, 1500)); // do not disturb an entry; the import menu opens by itself and must not hold up the plan
    plans.sort((a, b) => num(a.params?.time_generated) - num(b.params?.time_generated)); let k = '';
    for (const j of plans) try { k = putSb(j, true) || k; } catch (e) { bad = 'the plan could not be read'; }
    if (!bad && hasVa() && !u && !plans.length) bad = VA.booked ? 'your vAMSYS booking has no flight plan yet. Make it in Crew Roster, under the booked flight, or in vAMSYS' : 'no Garuda booking in vAMSYS';
    AUTO.msg = bad; if (!bad) AUTO.ok = Date.now();
    if (k) { const f = U.put; if ($('#imenu')) closeDialog(); render(); toast(k === 'rev' ? `${f.callsign}: OFP EDNO ${f.o.release} loaded. A new acceptance is needed.` : `${f.callsign} ${f.o.from.icao}–${f.o.to.icao} loaded as ${f.id === S.cur ? 'current' : 'next'} flight`); } else { const e = $('#auto'); if (e) e.textContent = autoText(); }
  } finally { AUTO.busy = false; }
}
const autoText = () => source() === 'pdf' ? 'Dispatch source: OFP PDF' : !sbUser() && !hasVa() ? source() === 'va' ? 'Sign in with vAMSYS on the IJV home page to load flights automatically' : 'Enter your SimBrief username in Settings to load flights automatically' : AUTO.msg ? 'Automatic loading: ' + AUTO.msg : AUTO.ok ? `Flight plans checked ${hm(AUTO.ok)} UTC` : 'Checking for flight plans…';
let acAt = 0;
async function acLoad() { // aircraft database of OCC: at the start, then every 5 min and when the page is used again
  if (document.hidden || Date.now() - acAt < 3e5) return; acAt = Date.now(); try { if (!await acFetch()) return; } catch (e) { return; }
  while (typing()) await new Promise(r => setTimeout(r, 1500)); render();
}
// Data of the pilot from the server (js/sync.js of the home page)
if (SYNC.cleaned) { S = blank(); readS(); }
SYNC.busy = () => typing() && !$('#imenu');
SYNC.load = () => {
  S = blank(); readS(); const l = Object.values(S.flights).filter(f => !f.closed).sort((a, b) => !!(b.t?.out || b.sign) - !!(a.t?.out || a.sign) || (a.id < b.id ? -1 : 1)), seen = new Set(); // two devices may have loaded the same plan at the same moment
  for (const f of l) { const k = [f.callsign, f.std, sbKey(f.o)].join(); if (!seen.has(k)) { seen.add(k); continue; } delete S.flights[f.id]; for (const x of ['cur', 'view']) if (S[x] === f.id) S[x] = l.find(q => S.flights[q.id] && [q.callsign, q.std, sbKey(q.o)].join() === k)?.id || null; save(); }
  pirClose(); if ($('#imenu') && anyOpen()) closeDialog(); render();
};
// The server has found the PIREP of a flight (f.pirep, logStep in worker.js): Nav Log and AML stay open for 15 minutes from the PIREP, then the flight is closed (user, 2026-12-29), unless the pilot has opened it again. Never while the pilot types
function pirClose() {
  if (LOGV) return; const p = Object.values(S.flights).filter(f => pirEnd(f)), l = typing() ? [] : p.filter(f => pirEnd(f) <= Date.now()); for (const f of p) if (!l.includes(f) && !pirClose.told.has(f.id)) { pirClose.told.add(f.id); toast(`${f.callsign}: PIREP received. Complete the Nav Log and sign the AML before ${hm(pirEnd(f))} UTC.`); }
  for (const f of l) { f.closed = f.pirep.at; addLeg(f); }
  if (!l.length) return; if (l.some(f => f.id === S.cur)) { const n = pickCur(); S.cur = n?.id || null; } save(); toast(`${l.map(f => f.callsign).join(', ')}: flight closed after the PIREP.${l.some(f => !f.aml?.sign) ? ' The AML is not signed yet.' : ''}`);
}
pirClose.told = new Set(); setInterval(() => { if (!Object.values(S.flights).some(f => pirEnd(f) && pirEnd(f) <= Date.now()) || typing()) return; pirClose(); render(); }, 15e3);
window.addEventListener('storage', ev => { if (LOGV) return; if (ev.key === AMLKEY) AMLNET.load(); if (ev.key === KEY && ev.newValue && !typing()) { S = blank(); readS(); render(); } }); // another window of this browser
window.addEventListener('pageshow', ev => { if (ev.persisted && !LOGV) { S = blank(); readS(); render(); } }); // Safari brings the page back as it was left: read the stored data again
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (S.set.theme === 'auto' && !typing()) render(); });
function noBook() { // once per visit, also when the home page has shown it (user, 2026-12-27)
  sessionStorage.setItem('ijv-nobook', '1');
  dialog('No flight booked', '<p class="mu" id="imenu">Please book a flight. In Crew Roster you can book one of your schedule, or choose another flight under Flights.</p>', [['Import another plan', '', () => { act.importFlight(); return false; }], ['Crew Roster', 'p', () => location.assign(HOME + '#roster')]]);
}
// Until v180 a plan of vAMSYS could be imported by hand with wrong times (1970): such flights are removed
function dropBad() { const l = Object.values(S.flights).filter(f => !f.closed && f.std < 1e12); for (const f of l) { delete S.flights[f.id]; for (const x of ['cur', 'view']) if (S[x] === f.id) S[x] = null; } if (l.length) save(); }
async function autoStart() {
  acLoad(); await SYNC.first(); dropBad(); pirClose(); AMLNET.run();
  const run = () => { autoSb(15000); acLoad(); }; document.addEventListener('visibilitychange', run); window.addEventListener('focus', run); window.addEventListener('online', run);
  setInterval(() => { autoSb(hasVa() ? 3e5 : 12e4); acLoad(); }, 30000); await autoSb();
  if (!anyOpen() && !dlg) location.hash === '#flights/pdf' && pdfMay() ? pdfDialog() : hasVa() && VA.booked === 0 && !sessionStorage.getItem('ijv-nobook') ? noBook() : act.importFlight(); // nothing to fly yet
}
function editFlight(f) {
  dialog('Edit flight', `<p class="mu sm">Route, fuel and weights come from the OFP and are not changed here.</p><div class="form">${field('Call sign', 'no', f.callsign)}${field('Date (UTC)', 'date', iso(f.std), 'type="date"')}${field('STD (UTC)', 'std', hm(f.std))}${field('Registration', 'reg', f.reg, 'list="regl"')}</div><datalist id="regl">${acDb().filter(a => a.type === f.type).map(a => `<option>${esc(a.reg)}</option>`).join('')}</datalist><p id="cf" class="bad sm"></p>`,
    [['Cancel'], ['Save', 'p', v => {
      const err = m => { $('#cf').textContent = m; return false; }, day = Date.parse(v.date + 'T00:00Z'), m = v.std.match(/^(\d{1,2}):?(\d{2})$/);
      if (v.no.length < 4) return err('Enter the call sign, for example GIA410.'); if (isNaN(day) || !m || +m[1] > 23 || +m[2] > 59) return err('Enter date and time as HHMM.');
      const std = day + (+m[1] * 60 + +m[2]) * 6e4, reg = v.reg.toUpperCase(), sh = std - f.std;
      if (reg !== f.reg) { acLeave(f); delete f.swap; } Object.assign(f, { callsign: v.no.toUpperCase(), reg, std, sta: f.sta + sh, sign: null });
    }]]);
}
function reopen(f) { f.closed = 0; f.rep.sign = null; if (f.pirep) f.pirep.re = 1; removeLeg(f); }
act.flMenu = e => {
  const f = S.flights[e.dataset.id], b = (t, a, c = '') => `<button class="btn ${c}" style="width:100%;margin-bottom:7px" data-a="flDo" data-id="${f.id}" data-k="${a}">${t}</button>`;
  dialog(f.callsign, b('Open map', 'map') + b('Open briefing', 'briefing') + (f.closed ? (postOk(f) ? b('AML and report', 'report') : '') + b('Reopen flight', 'reopen') : (f.id === S.cur ? '' : b('Set as current', 'cur')) + b('Close flight', 'report') + b('Edit', 'edit')) + b('Duplicate', 'dup') + b('Export as file', 'exp') + b('Remove', 'del', 'd'), [['Cancel']]);
};
act.flDo = e => {
  const f = S.flights[e.dataset.id], k = e.dataset.k; closeDialog();
  if (k === 'map' || k === 'briefing') { S.view = f.id; go(k); }
  if (k === 'cur') makeCurrent(f.id);
  if (k === 'report') { S.view = f.id; go('techlog', 'log'); }
  if (k === 'edit') editFlight(f);
  if (k === 'reopen') { reopen(f); toast('Flight reopened. Its entry in the flight history was withdrawn, the signed AML page stays.'); }
  if (k === 'dup') { const n = newFlight(f, structuredClone(f.o)); n.std += 864e5; n.sta += 864e5; S.flights[n.id] = n; toast('Copied to the next day'); }
  if (k === 'exp') download(`${f.callsign}-${iso(f.std)}.json`, JSON.stringify(f, null, 1));
  if (k === 'del') return dialog('Remove this flight?', `<p>${esc(f.callsign)}, ${dmy(f.std)}, is deleted on all your devices. This cannot be undone.${f.closed ? ' Its AML page and the entry in the flight history stay.' : ''}</p>`, [['Cancel'], ['Remove', 'd', () => { if (f.ls?.tx?.st === 'wait') lsAsk('', { id: f.id, off: true }); delete S.flights[f.id]; if (S.cur === f.id) S.cur = null; if (S.view === f.id) S.view = null; }]]);
  save(); render();
};
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
