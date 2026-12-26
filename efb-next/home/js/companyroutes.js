// Company Routes (OCC, staff; user, 2026-12-27): routes, alternates, enroute / ETOPS alternates and taxi fuel read from the company OFPs, and the routes of the airline that have no OFP yet.
// The data stands on the server only (/api/routes): database/mkroutes.py makes ijv-routes.json, Import brings it in. Loaded after occ.js; roster.js gives the airports (R_AP, R_IC) and rosterdata.js the network.
'use strict';
const CDB = { d: null, err: '', busy: false, tab: '', q: '', so: {} }, CDB_TAB = [['', 'Routes'], ['altn', 'Alternates'], ['enroute', 'Enroute / ETOPS'], ['taxi', 'Taxi Fuel'], ['missing', 'Routes without OFP']];
const cdbAp = c => { const i = R_IC[c]?.i; return `<b>${esc(c)}</b>${i ? ` <small>${esc(i)}</small>` : ''}`; }, cdbNm = n => n ? n.toLocaleString('en-US') + ' NM' : '–', cdbDay = d => d ? d.split('-').reverse().join('-') : '–', cdbSpan = (a, b) => a == null ? '–' : a === b ? String(a) : `${a} – ${b}`;
const cdbFam = t => /^(B77|77)/.test(t) ? '777' : /^(A33|33)/.test(t) ? 'A330' : '737', CDB_FLOW = { 777: 33, A330: 25, 737: 12 }; // taxi fuel flow in kg/min, as on the tab Cost Index & Taxi
const cdbTypes = l => [...new Set(l.map(cdbFam))].sort().join(', ');
function cdbMissing(d) { // network of the airline = timetable of the Crew Roster
  const net = new Map(), leg = (ty, s) => { for (const m of s.matchAll(/(\d[^\s,;]*) ([A-Z]{3}) ([A-Z]{3}) /g)) { const k = m[2] + m[3] + cdbFam(ty), v = net.get(k) || net.set(k, { a: R_AP[m[2]]?.c, b: R_AP[m[3]]?.c, f: cdbFam(ty), no: new Set() }).get(k); v.no.add('GA' + parseInt(m[1])); } };
  for (const p of ROSTER_PLANS) for (const r of p.split(/[\/\n]/)) leg(r.split(';')[0].trim(), r); for (const r of ROSTER_WEEK.split('\n')) { const [, ty, ...s] = r.split(';'); leg(ty, s.join(';')); }
  return [...net.values()].filter(v => v.a && v.b).map(v => { const l = d.routes.filter(r => r.from === v.a && r.to === v.b), own = l.filter(r => cdbFam(r.type) === v.f).map(r => r.last).sort().at(-1) || ''; return { ...v, own, why: !l.length ? 'No OFP' : !own ? `No ${v.f} OFP` : own < '2025' ? 'Old OFP' : '' }; }).filter(v => v.why);
}
// heading, value to sort and search, cell; one list per tab
const CDB_COL = {
  '': [['From', r => r.from, r => cdbAp(r.from)], ['To', r => r.to, r => cdbAp(r.to)], ['Type', r => r.type], ['Track', r => r.tracks.join(' '), r => esc(r.tracks.join(', ') || 'Optimised')], ['Cost index', r => r.ci ? r.ci[1] : -1, r => r.ci ? cdbSpan(...r.ci) : esc(r.mode.join(', '))], ['Distance', r => r.nm || 0, r => cdbNm(r.nm)], ['First level', r => r.fl.join(' ')], ['Route', r => r.route, r => `<span class="rtx">${esc(r.route)}</span>`], ['OFPs', r => r.ofps], ['Last OFP', r => r.last, r => cdbDay(r.last)]],
  altn: [['Destination', r => r.to, r => cdbAp(r.to)], ['Alternate', r => r.altn, r => cdbAp(r.altn)], ['Status', r => r.st, r => `<span class="pill ${r.st === 'Approved' ? 'ok' : 'warn'}">${r.st}</span>`], ['Approved for', r => r.ok], ['Used by', r => r.used], ['Distance', r => r.nm || 0, r => cdbNm(r.nm)], ['Route to the alternate', r => r.route || '', r => `<span class="rtx">${esc(r.route || '–')}</span>`], ['Last OFP', r => r.last || '', r => cdbDay(r.last)]],
  enroute: [['From', r => r.from, r => cdbAp(r.from)], ['To', r => r.to, r => cdbAp(r.to)], ['Type', r => r.type], ['ETOPS', r => r.etops, r => r.etops ? r.etops + ' min' : 'No'], ['Enroute alternates', r => r.altn.join(' '), r => r.altn.map(x => r.notRom.includes(x) ? `<span class="pill warn" title="Not in the ROM">${esc(x)}</span>` : `<b>${esc(x)}</b>`).join(' ')], ['OFPs', r => r.ofps], ['Last OFP', r => r.last, r => cdbDay(r.last)]],
  taxi: [['Aerodrome', r => r.at, r => cdbAp(r.at)], ['Type', r => r.type], ['Usual', r => r.kg, r => `<b>${r.kg.toLocaleString('en-US')} kg</b>`], ['Time', r => Math.round(r.kg / CDB_FLOW[cdbFam(r.type)]), r => Math.round(r.kg / CDB_FLOW[cdbFam(r.type)]) + ' min'], ['Lowest', r => +Object.keys(r.seen)[0], r => Object.keys(r.seen)[0] + ' kg'], ['Highest', r => +Object.keys(r.seen).at(-1), r => Object.keys(r.seen).at(-1) + ' kg'], ['OFPs', r => Object.values(r.seen).reduce((a, b) => a + b, 0)]],
  missing: [['From', r => r.a, r => cdbAp(r.a)], ['To', r => r.b, r => cdbAp(r.b)], ['Fleet', r => r.f], ['Status', r => r.why, r => `<span class="pill ${r.why === 'No OFP' ? 'bad' : 'warn'}">${esc(r.why)}</span>`], ['Flights', r => [...r.no].join(', ')], ['Last OFP', r => r.own, r => cdbDay(r.own)]]
};
const CDB_ROWS = {
  '': d => d.routes, enroute: d => d.enroute, taxi: d => d.taxi, missing: cdbMissing,
  altn: d => { const m = new Map(d.rom.map(r => [r.to + r.altn, { ...r, ok: cdbTypes(r.types), used: '', st: 'Approved' }])); for (const a of d.alternates) { const r = m.get(a.to + a.altn); m.set(a.to + a.altn, { ...r, ...a, nm: a.nm || r?.nm, ok: r?.ok || '', used: cdbTypes(Object.keys(a.types)), st: a.rom ? 'Approved' : r ? 'Other type' : 'OFP only' }); } return [...m.values()].sort((a, b) => a.to < b.to ? -1 : a.to > b.to ? 1 : (a.nm || 0) - (b.nm || 0)); }
};
const CDB_NOTE = {
  '': 'Without SID and STAR, because they follow the runway in use. Not sent to vAMSYS or SimBrief.', altn: 'Approved = in the ROM, chapters 2.2.2 and 2.2.3 (2018), which the OM-C refers to. OFP only = used by the airline in an OFP, but not in that edition. Other type = in the list, but not for this aircraft type.',
  enroute: 'As printed in the OFPs. A code in a frame is not in the ROM (chapter 2.2.4 or a destination there).', taxi: 'Taxi fuel printed in the OFPs, all years. Time = fuel divided by 12 kg/min for the 737, 25 for the A330, 33 for the 777.', missing: 'Network = timetable of the Crew Roster, winter 2026/27. Old OFP = the last one is from before 2025.'
};
const cdbPage = () => `<nav class="txn" aria-label="Company Routes">${CDB_TAB.map(([k, t]) => `<button class="${k === CDB.tab ? 'on' : ''}" data-a="stGo" data-k="occ/routes${k && '/' + k}"${k === CDB.tab ? ' aria-current="page"' : ''}>${t}</button>`).join('')}</nav><div class="find"><input id="cdq" type="search" value="${esc(CDB.q)}" placeholder="Airport, type, track or waypoint" aria-label="Search company routes"></div><div id="cdl" role="status"></div>`;
function cdbShow() {
  const e = $('#cdl'), d = CDB.d; if (!e) return; const none = (a, b = '') => { e.innerHTML = `<div class="card none"><b>${esc(a)}</b>${esc(b)}</div>`; };
  if (!d?.routes) return CDB.err ? none(CDB.err) : CDB.busy ? none('Loading…') : none('No company routes yet', 'Press Import and choose ijv-routes.json from the project folder database.');
  const C = CDB_COL[CDB.tab], w = CDB.q.trim().toUpperCase().split(/\s+/).filter(Boolean), iata = c => R_IC[c]?.i || '', all = CDB_ROWS[CDB.tab](d), [k, dir] = CDB.so[CDB.tab] || [-1, 1];
  let l = all.filter(r => { const t = [...C.map(c => c[1](r)), ...[r.from, r.to, r.altn, r.at, r.a, r.b].flat().filter(Boolean).map(iata), ...(r.flights || [])].join(' ').toUpperCase(); return w.every(x => t.includes(x)); }); if (C[k]) l = [...l].sort((a, b) => { const x = C[k][1](a), y = C[k][1](b); return (x > y ? 1 : x < y ? -1 : 0) * dir; });
  if (!l.length) return none(all.length ? 'Nothing fits this search' : 'Nothing to show');
  e.innerHTML = `<div class="card tw srt"><p>${l.length === all.length ? l.length : `${l.length} of ${all.length}`} lines, from ${d.ofps} company OFPs, file of ${cdbDay(d.made)}. ${CDB_NOTE[CDB.tab]}</p><table><thead><tr>${C.map((c, i) => `<th aria-sort="${i !== k ? 'none' : dir > 0 ? 'ascending' : 'descending'}"><button data-a="cdbSort" data-k="${i}" title="Sort by ${c[0]}">${c[0]}<i aria-hidden="true">${i !== k ? '↕' : dir > 0 ? '▲' : '▼'}</i></button></th>`).join('')}</tr></thead><tbody>${l.map(r => `<tr>${C.map(c => `<td>${c[2] ? c[2](r) : esc(c[1](r))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
async function cdbAsk(body) {
  const r = await fetch('api/routes', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key(), 'Content-Type': 'application/json' }, body }), j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error({ 'bad request': 'This is not a file of company routes.', 'staff only': 'The server did not accept your staff sign-in.', 'not set up': 'The server has no store for the routes yet.' }[j?.error] || 'No answer from the server.'); return j;
}
async function cdbLoad() { if (H.how !== 'va') { CDB.err = CDB.d ? '' : 'The company routes are shown in the online EFB only.'; return cdbShow(); } CDB.busy = true; cdbShow(); try { CDB.d = await cdbAsk(); CDB.err = ''; } catch (e) { CDB.err = e.message; } CDB.busy = false; cdbShow(); }
async function cdbImport(f) {
  const t = await f.text(); let j; try { j = JSON.parse(t); } catch { } if (!Array.isArray(j?.routes) || !Array.isArray(j.rom)) return alert('This is not a file of company routes. Choose ijv-routes.json.');
  if (!confirm(`Import ${j.routes.length} routes from ${j.ofps} OFPs, file of ${cdbDay(j.made)}?${CDB.d?.routes ? ` They replace the ${CDB.d.routes.length} routes of ${cdbDay(CDB.d.made)}.` : ''}`)) return;
  try { CDB.d = await cdbAsk(JSON.stringify(j)); CDB.err = ''; toast('Company routes imported'); } catch (e) { alert('Not imported. ' + e.message); } cdbShow();
}
document.addEventListener('input', ev => { if (ev.target.id === 'cdq') { CDB.q = ev.target.value; cdbShow(); } });
document.addEventListener('change', ev => { const t = ev.target; if (t.id === 'cdf' && t.files[0]) { const f = t.files[0]; t.value = ''; cdbImport(f); } });
const CDB_ACT = { cdbSort: b => { const i = +b.dataset.k, o = CDB.so[CDB.tab]; CDB.so[CDB.tab] = [i, o?.[0] === i ? -o[1] : 1]; cdbShow(); $(`#cdl th button[data-k="${i}"]`)?.focus({ preventScroll: true }); }, cdbPick: () => $('#cdf').click() };
