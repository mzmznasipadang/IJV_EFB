// Cost index of the airline (OCC, tab Cost Index; user, 2026-12-26). Ranges read from company OFPs, plan = value to use.
// CI_TYPE: type, cruise, from, to, plan, note. A worker copy of the plan values stands in vaSb (deploy/worker.js, CIPLAN): change both together.
'use strict';
const CI_TYPE = [
  ['B738', 'CI', 12, 14, 13, 'All routes, 57 OFPs since September 2026. Until May 2026 the airline used 18 to 28.'],
  ['B38M', 'CI', 14, 21, 14, 'December 2026: 14. One OFP of November 2025 had 21.'],
  ['A333', 'CI', 13, 22, 17, 'Ten aircraft in September and December 2026. Shanghai in March 2026: 35 to 37.'],
  ['A332', 'CI', 17, 26, 17, 'Two OFPs of PK-GPM on 31 December 2026.'],
  ['B77W', 'CI', 17, 37, 22, 'Depends on the route, see below. Three routes in 2025 had 44 to 46.'],
  ['A320', 'CI', 15, 21, 18, 'Pelita Air, 34 OFPs of November 2026 to January 2027: mostly 18, some flights 17, one from Singapore 21; PK-PWE 17, PK-PWN 20, once 15.'],
  ['A339', 'M82', '', '', '', 'Fixed Mach 0.82, no cost index.'],
  ['A345', 'M82', '', '', '', 'Fixed Mach 0.82, no cost index.']
];
// type, from, to, lowest, highest, plan, number of OFPs, newest OFP
const CI_ROUTE = `A333 WIII ZSPD 35 37 17 2 2026-03
B738 VHHH WIII 25 25 13 1 2026-03
B738 VTBS WIII 13 13 13 1 2026-11
B738 WADD WAHI 13 13 13 1 2026-11
B738 WADD WARR 13 13 13 1 2026-12
B738 WADD WAYY 12 13 13 4 2026-11
B738 WADD WICC 12 13 12 2 2026-12
B738 WADD WSSS 12 12 12 1 2026-11
B738 WAHH WIHH 18 18 13 1 2026-04
B738 WAHI WADD 12 12 12 1 2026-11
B738 WAHS WIII 13 13 13 1 2026-12
B738 WAJJ WAKK 18 18 13 1 2026-02
B738 WAKK WAJJ 18 18 13 1 2026-02
B738 WALL WIII 19 19 13 1 2026-02
B738 WALS WIII 18 18 13 1 2026-02
B738 WARR WADD 12 13 12 2 2026-12
B738 WARR WIII 13 13 13 1 2026-12
B738 WIBB WIII 12 12 12 2 2026-11
B738 WICC WADD 13 13 13 1 2026-12
B738 WIHH WAHH 19 19 13 1 2026-04
B738 WIII VHHH 24 24 13 5 2026-04
B738 WIII VTBS 12 12 12 1 2026-11
B738 WIII WAAA 25 25 13 1 2026-03
B738 WIII WADD 12 14 13 7 2026-12
B738 WIII WAHI 13 13 13 1 2026-10
B738 WIII WAHQ 12 12 12 1 2026-11
B738 WIII WAHS 12 13 12 2 2026-12
B738 WIII WAJJ 13 13 13 1 2026-10
B738 WIII WALL 13 13 13 1 2026-11
B738 WIII WALS 25 25 13 1 2026-02
B738 WIII WAMG 22 22 13 1 2026-02
B738 WIII WAPP 12 13 12 2 2026-11
B738 WIII WARR 12 14 14 3 2026-12
B738 WIII WIBB 12 13 12 2 2026-11
B738 WIII WIEE 12 12 12 1 2026-11
B738 WIII WIHH 24 24 13 1 2026-04
B738 WIII WIJJ 24 24 13 1 2026-04
B738 WIII WIMM 12 14 14 5 2026-12
B738 WIII WIOO 13 13 13 1 2026-11
B738 WIII WIPP 13 13 13 1 2026-10
B738 WIII WITT 13 13 13 1 2026-11
B738 WIII WMKK 12 12 12 1 2026-11
B738 WIII WSSS 12 12 12 1 2026-11
B738 WIMM WIII 13 14 13 2 2026-12
B738 WIOO WIII 12 12 12 1 2026-11
B738 WIPP WIII 12 12 12 1 2026-10
B738 WITT WIII 12 12 12 1 2026-11
B738 WSSS WADD 12 12 12 1 2026-11
B738 WSSS WIII 12 12 12 1 2026-11
B77W EHAM WIII 20 20 20 2 2026-02
B77W OEJN WIII 20 20 20 1 2026-09
B77W OEJN WITT 37 37 37 1 2026-05
B77W OEMA WIEE 34 34 34 1 2026-04
B77W OEMA WIII 18 18 18 1 2026-03
B77W WAAA WIMM 20 20 20 2 2026-04
B77W WADD RJAA 33 33 33 2 2026-04
B77W WADD WIII 22 22 22 1 2026-03
B77W WIEE OEMA 20 20 20 1 2026-04
B77W WIHH RJTT 34 34 34 1 2026-03
B77W WIHH UUWW 20 20 20 2 2026-04
B77W WIHH WIII 34 34 34 1 2026-04
B77W WIII EGSS 46 46 46 1 2025-07
B77W WIII EHAM 24 24 24 2 2026-10
B77W WIII OEJN 22 22 22 2 2026-11
B77W WIII OEMA 22 22 22 6 2026-03
B77W WIII OTHH 44 44 44 1 2025-10
B77W WIII RJTT 28 28 28 1 2026-05
B77W WIII WAAA 44 44 44 1 2025-04
B77W WIII WADD 28 28 28 1 2026-12
B77W WIII WIHH 29 29 29 1 2026-09
B77W WIMM OEMA 20 20 20 2 2026-04
B77W WITT OEJN 17 17 17 1 2026-05`.split('\n').map(r => r.split(' '));
const CIV = { q: '' };
const ciPage = () => `<div class="card tw"><h2>By aircraft type</h2><table><thead><tr><th>Type</th><th>Cruise</th><th>Range</th><th>Plan</th><th>Note</th></tr></thead><tbody>${CI_TYPE.map(([t, c, a, b, p, n]) => `<tr><td><b>${t}</b></td><td>${c}</td><td>${a ? `${a} – ${b}` : '–'}</td><td><b>${p || '–'}</b></td><td style="white-space:normal">${n}</td></tr>`).join('')}</tbody></table></div>
<div class="card tw"><h2>Taxi-out time</h2><div id="txt"><p>Loading</p></div></div>
<div class="find"><input id="ciq" type="search" value="${esc(CIV.q)}" placeholder="Search route or type, for example WADD" aria-label="Search route"></div><div id="cil"></div><p>Read from company OFPs since 2025. When a route has OFPs since September 2026, only those count; the 737 and A330-300 routes with older OFPs only take the plan value of the type, because the airline has used lower values since then. Send to vAMSYS uses the cost index of the aircraft in the Aircraft Database, otherwise the plan value of the type.</p>`;
// Taxi-out minutes per aerodrome, kept in vAMSYS (TAXI in deploy/worker.js). Taxi fuel = minutes x taxi fuel flow of the SimBrief profile
let TXT = null;
async function txLoad(now) { // now = the values the staff member has seen: send
  const e = () => $('#txt'), say = t => { if (e()) e().innerHTML = `<p>${esc(t)}</p>`; }; if (!VA.linked()) return say('This works in the online EFB only.');
  try {
    const r = await fetch('api/taxi', { method: now ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key(), 'Content-Type': 'application/json' }, body: now && JSON.stringify({ now }) }), j = await r.json().catch(() => null);
    if (!r.ok || !j?.l) throw new Error({ changed: 'The values have changed in the meantime. Open this page again.', 'read only': 'Changes are switched off on the server.' }[j?.error] || 'No answer from vAMSYS.');
    TXT = j; const n = Object.values(j.l).filter(a => a.now !== a.next).length; if (now) j.why ? alert('Not all values were taken over: ' + j.why) : toast(n ? `${n} values were not taken over` : 'vAMSYS has the taxi times'); if (!e()) return;
    e().innerHTML = `<table><thead><tr><th>Aerodrome</th><th>Company</th><th>vAMSYS</th><th>737</th><th>A330</th><th>777</th></tr></thead><tbody>${Object.entries(j.all).map(([k, m]) => { const a = j.l[k]; return `<tr><td><b>${k}</b></td><td><b>${m} min</b></td><td>${!a ? 'Not in vAMSYS' : a.now == null ? 'Not set' : a.now + ' min'}</td>${[12, 25, 33].map(q => `<td>${m * q} kg</td>`).join('')}</tr>`; }).join('')}</tbody></table><p style="white-space:normal">Minutes from company OFPs. Taxi fuel = minutes x fuel flow in the SimBrief profile: 12 kg/min for the 737, 25 for the A330, 33 for the 777. The time counts for all airlines and types at the aerodrome.</p>${n && j.write ? `<button class="btn p" data-a="txSend">Send ${n} to vAMSYS</button>` : ''}`;
  } catch (x) { say(x.message); }
}
function txSend() { const l = Object.entries(TXT?.l || {}), d = l.filter(([, a]) => a.now !== a.next); if (d.length && isStaff() && confirm(`Send the taxi-out time of ${d.length} aerodromes to vAMSYS?\n\n${d.map(([k, a]) => `${k}: ${a.now == null ? 'not set' : a.now} → ${a.next} min`).join('\n')}`)) { $('#txt').innerHTML = '<p>Sending</p>'; txLoad(Object.fromEntries(l.map(([k, a]) => [k, a.now]))); } }
function ciShow() {
  const e = $('#cil'); if (!e) return; const w = CIV.q.toUpperCase().split(/[\s\-]+/).filter(Boolean), name = i => AIRPORTS.find(a => a.icao === i)?.iata, l = CI_ROUTE.filter(r => w.every(x => r.slice(0, 3).some(c => c.includes(x)) || r.slice(1, 3).some(c => name(c) === x)));
  e.innerHTML = l.length ? `<div class="card tw"><h2>By route</h2><table><thead><tr><th>Type</th><th>Route</th><th>Range</th><th>Plan</th><th>OFPs</th><th>Newest</th></tr></thead><tbody>${l.map(([t, a, b, lo, hi, p, n, d]) => `<tr><td><b>${t}</b></td><td>${a} → ${b}${name(a) && name(b) ? `<small>${name(a)}-${name(b)}</small>` : ''}</td><td>${lo === hi ? lo : `${lo} – ${hi}`}</td><td><b>${p}</b></td><td>${n}</td><td>${d}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card none"><b>No OFP of this route</b>Use the plan value of the aircraft type.</div>';
}
document.addEventListener('input', ev => { if (ev.target.id === 'ciq') { CIV.q = ev.target.value; ciShow(); } });
