// One flight of the logbook, read only: the briefing package with the entries of the pilot, the AML and the flight report. Address gia/?log=PIREP, for its pilot and for staff (Safety Suite).
// The flight comes from the server (/api/logbook) and is never stored in this browser. Loaded last: it replaces functions of the other files, only when a flight of the logbook is open.
'use strict';
async function logView() {
  const back = /[?&]from=(safety|myfoqa)/.test(location.search) ? '../#' + RegExp.$1 : './#flights/closed', msg = t => { $('#main').innerHTML = `<div class="wrap"><div class="card empty">${esc(t)}</div></div>`; };
  save = () => { }; SYNC.load = AMLNET.load = () => { }; amlEdit = () => false; act.panel = () => { }; go = (p, t) => { if (p === 'briefing') { setTab(p, t); render(); } };
  S = { ...blank(), set: { ...S.set, name: '', id: '' } }; document.documentElement.dataset.theme = themeOf(); page = 'briefing'; if (/^#briefing\/(pkg|aml|rep)$/.test(location.hash)) U.mtab.briefing = location.hash.split('/')[1];
  header = () => { const f = F(); $('#header').innerHTML = `<a class="ib" href="${back}" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></a>${f ? `<div class="apt"><b>${esc(f.o.from.icao)}</b><span>ATD ${hm(f.t.out)}Z</span></div><div class="apt"><b>${esc(f.o.to.icao)}</b><span>ATA ${hm(f.t.in)}Z</span></div>` : ''}<span class="mu">Logbook, read only</span>`; };
  header(); msg('Loading…'); let j;
  try { const r = await fetch(HOME + 'api/logbook?log=' + encodeURIComponent(LOGV), { cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key() } }); if (!r.ok) return msg(r.status === 404 ? 'This flight is not in the logbook.' : 'The logbook does not answer. Try again later.'); j = await r.json(); acFetch().catch(() => { }); } catch (e) { return msg('No connection.'); }
  const f = { ...j.f, o: j.o }, db = { v: 1, pages: j.hold, seq: {} }; f.closed ||= f.pirep.at; if (f.ls) delete f.ls.tx; amlDb = () => db; S.flights = { [f.id]: f }; S.cur = S.view = f.id;
  // The weather charts are live pictures of NOAA, NASA and JMA and are not kept: only the route map is drawn
  bpCharts = () => ({ a: [{ k: 'route' }], b: [], c: [] }); const end = bpEnd; bpEnd = x => { const e = end(x); e.miss.push('weather charts (not kept in the logbook)'); return e; };
  TABS.briefing = () => [['pkg', 'Package'], ['aml', 'AML', j.own.length], ['rep', 'Report']];
  PAGES.briefing = (x, t) => t === 'aml' ? `<div class="wrap">${j.own.map(p => amlHead(p) + amlSlip(p)).join('') || '<div class="card empty">The pilot has not signed an AML page for this flight.</div>'}</div>` : t === 'rep' ? `<div class="wrap"><div class="card"><h2>Times in UTC</h2><div class="tiles">${[['Block off', 'out'], ['Take-off', 'off'], ['Landing', 'on'], ['Block on', 'in']].map(([l, k]) => tile(l, hm(x.t[k]))).join('')}${tile('Departure delay', x.t.out ? delay(x) + ' min' : '–')}</div><p class="mu sm" style="margin:10px 0 0">${x.rep.sign ? `Report signed by ${esc(x.rep.sign)}.` : 'The pilot has not signed the report.'} Logbook of ${esc(j.id)}, last change ${dmy(j.at)} ${hm(j.at)} UTC.</p></div><div class="grid">${repCards(x)}</div></div>` : bpPage(x);
  window.addEventListener('popstate', () => { const t = location.hash.split('/')[1]; if (t) { U.mtab.briefing = t; render(); } }); render();
}
