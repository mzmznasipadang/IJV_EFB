// Safety Suite of the IJV home page: the PIREPs of all pilots. Flights that were flown with the EFB have their briefing package and AML in the logbook of the server (/api/logbook), shown by gia/js/logbook.js.
'use strict';
const SF = { q: '', one: '', rows: null, err: '', busy: false, no: 0, t: 0 };
const sfDur = s => { const m = Math.round((s || 0) / 60); return s ? `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` : '–'; };
function safety() {
  const e = $('#safety'); if (!isStaff()) { e.innerHTML = stDeny('Safety Suite'); return; }
  e.innerHTML = `${stHead('Safety Suite', '', '', 'Safety Suite')}<div class="stm"><div class="find"><input id="sfq" type="search" value="${esc(SF.q)}" placeholder="IJV ID, name, flight, registration or airport" aria-label="Search PIREPs"></div><div id="sfl"></div></div>`; sfShow(); sfLoad();
}
async function sfLoad() { // a whole IJV ID loads the PIREPs of this pilot, otherwise the newest of all pilots
  if (H.how !== 'va') { SF.err = 'The PIREPs are shown in the online EFB only.'; return sfShow(); } const no = ++SF.no, one = (/^IJV\d{4}$/i.exec(SF.q.trim())?.[0] || '').toUpperCase(); if (one !== SF.one) SF.rows = null; SF.one = one; SF.busy = true; SF.err = ''; sfShow();
  try {
    for (let i = 0; i < 12; i++) { // aerodromes are read in steps, because vAMSYS limits the requests
      const r = await fetch('api/logbook' + (one ? '?pilot=' + one : ''), { cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key() } }), j = await r.json().catch(() => null); if (no !== SF.no) return;
      if (!r.ok || !j?.rows) { SF.err = r.status === 503 ? 'The vAMSYS key is not set up on the server.' : r.status === 403 ? 'The server did not accept your staff sign-in.' : 'No answer from vAMSYS at the moment. Open the page again later.'; break; }
      SF.rows = j.rows; if (!j.more || $('#safety').hidden) break; sfShow(); await new Promise(f => setTimeout(f, 5000)); if (no !== SF.no) return;
    }
  } catch (e) { if (no !== SF.no) return; SF.err = 'No connection.'; }
  SF.busy = false; sfShow();
}
function sfShow() {
  const e = $('#sfl'); if (!e) return; const w = SF.q.trim().toUpperCase().split(/\s+/).filter(Boolean), l = (SF.rows || []).filter(r => w.every(x => [r.by, r.name, r.cs, r.reg, r.from, r.to].join(' ').toUpperCase().includes(x)));
  const day = ms => ms ? new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–', open = (r, t, n) => `<a class="btn s" href="gia/?log=${r.id}&from=safety#briefing/${t}">${n}</a>`;
  e.innerHTML = SF.err ? `<div class="card none"><b>${esc(SF.err)}</b></div>` : !SF.rows ? '<div class="card none"><b>Loading…</b></div>' : !l.length ? '<div class="card none"><b>No PIREPs found</b><span>Enter the whole IJV ID to see older flights of a pilot.</span></div>'
    : `<div class="card tw"><p>${l.length} PIREP${l.length > 1 ? 's' : ''}, ${SF.one ? 'the newest of ' + esc(SF.one) : 'the newest of all pilots. Enter the whole IJV ID to see older flights of a pilot'}.${SF.busy ? ' Still loading…' : ''}</p><table><thead><tr><th>Date</th><th>Pilot</th><th>Flight</th><th>Route</th><th>Aircraft</th><th>Block</th><th>Fuel used</th><th>Landing</th><th>Status</th><th>EFB</th></tr></thead><tbody>${l.map(r => `<tr><td>${day(r.off)}</td><td><b>${esc(r.by || '–')}</b><small>${esc(r.name)}</small></td><td><b>${esc(r.cs || '–')}</b></td><td>${esc(r.from || '–')} → ${esc(r.to || '–')}</td><td>${esc(r.reg || '–')}</td><td>${sfDur(r.block)}</td><td>${r.fuel ? Math.round(r.fuel).toLocaleString('en-US') + ' kg' : '–'}</td><td>${r.fpm == null ? '–' : esc(r.fpm) + ' fpm'}${r.g == null ? '' : `<small>${esc(r.g)} G</small>`}</td><td>${esc(r.st)}</td><td>${r.kept ? open(r, 'pkg', 'Briefing Package') + ' ' + open(r, 'aml', 'AML') : 'Not flown with the EFB'}</td></tr>`).join('')}</tbody></table></div>`;
}
document.addEventListener('input', ev => { if (ev.target.id !== 'sfq') return; SF.q = ev.target.value; sfShow(); clearTimeout(SF.t); const one = /^IJV\d{4}$/i.test(SF.q.trim()); if (one || SF.one) SF.t = setTimeout(sfLoad, 500); });
