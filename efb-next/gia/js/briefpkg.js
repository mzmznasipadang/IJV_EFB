// Briefing package (user, 2026-12-26), second tab of the OFP page: briefing text, NOTAM, weather, enroute charts and ETOPS checklist as A4 pages in one PDF.
// Order and look follow the briefing package of the company; the OFP keeps its own tab, terminal charts are not included. Own wording, no names or contacts of the company.
// Charts use the sources of the weather page (wxpage.js, wx.js); profiles and ETOPS checklist are worked out from the plan.
'use strict';
const BP = { key: '', node: null, h: 0, jobs: {}, wait: false, maps: [] };
const BPLV = [450, 390, 340, 300, 240, 180, 100, 50, 20]; // levels of the vertical profiles
// Stations: ground handling, operating hours (UTC), rescue and fire fighting category. Runways come from rwydb.js. Check the AIP and NOTAMs: hours change.
const BPSTN = Object.fromEntries(`WIII|GAPURA ANGKASA|H24|9
WIHH|GAPURA ANGKASA|H24|9
WADD|GAPURA ANGKASA|H24|9
WARR|GAPURA ANGKASA|H24|8
WAAA|GAPURA ANGKASA|H24|9
WIMM|GAPURA ANGKASA|H24|9
WAHI|GAPURA ANGKASA|H24|8
WAHS|GAPURA ANGKASA|0000-1400|7
WAHQ|GAPURA ANGKASA|0000-1200|8
WILL|GAPURA ANGKASA|2300-1400|8
WIPP|GAPURA ANGKASA|2200-1700|8
WITT|GAPURA ANGKASA|2300-1200|7
WALL|GAPURA ANGKASA|2200-1500|8
WALS|GAPURA ANGKASA|2300-1000|6
WAOO|GAPURA ANGKASA|2200-1500|7
WAGG|MULIO CITRA ANGKASA|2200-1330|7
OEJN|SAUDI GROUND SERVICES COMPANY|H24|10
OEMA|SAUDI GROUND SERVICES COMPANY|H24|10
OERK|UAS+SAUDI ARABIAN AIRLINES|H24|9
OOMS|OMAN AIR|H24|10
OTHH|QATAR AVIATION SERVICES|H24|10
OMDB|UAS+DNATA|H24|9
OMAA|UAS+ETIHAD AIRPORT SERVICE|H24|10
VCBI|UAS+SRILANKAN AIRLINES|H24|9
VABB|AIR INDIA AIR TRANSPORT|H24|10
VOMM|UAS INDIA|H24|9
OPKC|PAKISTAN INTL AIRLINES|H24|9
WSSS|DNATA SINGAPORE|H24|10
WBKK|MALAYSIA AIRLINES|H24|9
WBSB|GLAMCO AVIATION|H24|9
RPLL|DNATA|H24|9
RPVM|VASCOR|H24|9
RCTP|CHINA AIRLINES|H24|10
VHHH|JARDINE AIRPORT SERVICES|H24|10
ZSPD|SHANGHAI INTL AIRPORT|H24|10
RKSI|KOREAN AIR|H24|10
RKPK|KOREAN AIR|2130-1330|9
RKPC|KOREAN AIR|2100-1300|9
RJFF|JAPAN AIRLINES|2200-1300|9
ROAH|IASS JAPAN|H24|9
WICA|GAPURA ANGKASA|2300-1400|8
WMKK|POS AVIATION|H24|10
EHAM|SWISSPORT|H24|10
EDDF|UAS+FRANKFURT AVIATION SERVICES|0530-2330LT|10
LGAV|UAS+UNIVERSAL AVIATION GREECE|H24|9
LOWW|VIENNA INTL AIRPORT HANDLING SERVICES|H24|10
LTFM|UAS+FLY SERVICE|H24|10
LTAC|BILEN AIR|H24|9
HECA|UAS+ZAS EGYPT|H24|10`.split('\n').map(l => { const [i, g, h, r] = l.split('|'); return [i, { g, h, r }]; }));

// UAS+X = with a local partner. Not in the list: Gapura Angkasa in Indonesia, UAS everywhere else (user, 2026-12-26)
const BPUAS = 'UNITED AVIATION SERVICES (UAS)', bpGh = i => (BPSTN[i]?.g || (/^W[AIR]/.test(i) ? 'GAPURA ANGKASA' : BPUAS)).replace(/^UAS\+/, BPUAS + ' IN LIAISON WITH ');
const bpId = f => { const d = new Date(f.std), n = (f.callsign.match(/\d+/) || ['0'])[0].padStart(4, '0'); return `${f.callsign.slice(0, 3)}-${n}-${iso(f.std).slice(2)}-${hm(f.std).replace(':', '')}-${f.o.from.icao}`; };
const bpDay = ms => iso(ms).slice(2).replace(/-/g, '/'), bpUp = ms => `Upload time : ${iso(ms)} ${hm(ms)}Z`, bpEta = f => f.o.eta ? f.o.eta + f.std - f.o.std : f.std + (f.o.taxi + f.o.ete) * 1000, bpOff = f => f.std + (f.o.taxi || 0) * 1000;
const bpSheet = (cls, title, f, body, up) => ({ cls, title, body, up: up || f.o.gen });
function bpNext(t, ref) { const m = String(t).match(/^(\d\d):(\d\d)$/); if (!m) return 0; let v = Date.parse(iso(ref)) + (+m[1] * 60 + +m[2]) * 6e4; while (v < ref - 6e4) v += 864e5; return v; }
function bpStations(f) { // every aerodrome of the package once, with the time it is needed
  const o = f.o, eta = bpEta(f), l = [{ n: 'DEPARTURE AIRPORT', k: 'dep', p: o.from, a: f.std, b: f.std }, { n: 'DESTINATION AIRPORT', k: 'arr', p: o.to, a: eta, b: eta }], has = i => l.some(x => x.p.icao === i);
  for (const p of o.pk?.toa || []) if (!has(p.icao)) l.push({ n: 'TAKE OFF ALTERNATE AIRPORT', k: 'toa', p, a: f.std, b: f.std + 36e5 });
  for (const p of o.altns) if (!has(p.icao)) l.push({ n: 'DESTINATION ALTERNATE AIRPORT', k: 'alt', p, a: eta + (p.time || 0) * 1000, b: eta + (p.time || 0) * 1000 });
  const E = etopsOf(f), known = i => (o.pk?.era || []).find(p => p.icao === i) || { icao: i, iata: AP[i]?.iata || '', name: AP[i]?.name || '', metar: '', taf: '', notams: null };
  for (const a of E?.alts || []) { const from = bpNext(a.from, f.std), to = from && bpNext(a.to, from), s = l.find(x => x.p.icao === a.icao); if (s) s.w = [from, to]; else l.push({ n: 'ENROUTE ALTERNATE AIRPORT', k: 'era', p: known(a.icao), a: from || f.std, b: to || eta, w: from ? [from, to] : null }); }
  for (const i of E?.own ? [] : [...(o.era || []), ...(o.pk?.era || []).map(p => p.icao)]) if (!has(i)) l.push({ n: 'ENROUTE ALTERNATE AIRPORT', k: 'era', p: known(i), a: f.std, b: eta });
  return l.map(s => ({ ...s, metar: s.p.metar || '', taf: s.p.taf || '' })); // only the reports of the plan: a new edition of the plan brings new ones (user, 2026-12-26)
}

// ---- TAF ----
function bpTaf(t, ref) { // groups of a TAF with their times; ref = a time near the flight
  const m = String(t || '').match(/\b(\d{2})(\d{2})\/(\d{2})(\d{2})\b/); if (!m) return null; const at = (d, h, mi = 0) => { const r = new Date(ref); let b = 0; for (const k of [-1, 0, 1]) { const v = Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + k, +d, +h, +mi); if (!b || Math.abs(v - ref) < Math.abs(b - ref)) b = v; } return b; };
  const parts = t.replace(/=\s*$/, '').trim().replace(/\s+/g, ' ').split(/ (?=(?:FM\d{6}|BECMG|TEMPO|INTER|PROB\d\d)\b)/), out = []; for (const p of parts) if (/^PROB\d\d$/.test(out[out.length - 1] || '') && /^(TEMPO|INTER)/.test(p)) out[out.length - 1] += ' ' + p; else out.push(p);
  const v = [at(m[1], m[2]), at(m[3], m[4])];
  return { v, g: out.map((s, i) => { const k = !i ? 'BASE' : s.match(/^(FM|BECMG|TEMPO|INTER|PROB)/)[1], q = s.match(/\b(\d{2})(\d{2})\/(\d{2})(\d{2})\b/), z = s.match(/^FM(\d\d)(\d\d)(\d\d)/); return { k, s, a: k === 'FM' ? at(z[1], z[2], z[3]) : q ? at(q[1], q[2]) : v[0], b: k === 'FM' ? 0 : q ? at(q[3], q[4]) : v[1] }; }) };
}
function bpCond(T, a, b) { // what the TAF says between a and b: words that count, lowest ceiling and visibility, wind
  const on = new Set(), run = []; if (!T || b < T.v[0] || a > T.v[1]) return null;
  const kind = w => /^(?:\d{3}|VRB)\d{2,3}(?:G\d+)?(?:KT|MPS)$/.test(w) ? 'wind' : /^(?:\d{4}|CAVOK|P?\d+SM|\d\/\dSM)$/.test(w) ? 'vis' : /^(?:FEW|SCT|BKN|OVC|VV)\d{3}|^(?:NSC|SKC|NCD)$/.test(w) ? 'cld' : /^(?:NSW|[+-]?(?:VC)?(?:MI|BC|PR|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|PL|GR|GS|BR|FG|FU|VA|DU|SA|HZ|SQ|FC|SS|DS|TS)+)$/.test(w) ? 'wx' : '';
  T.g.forEach((g, i) => {
    const w = g.s.split(' '); if (['TEMPO', 'INTER', 'PROB'].includes(g.k)) { if (g.a <= b && g.b > a) w.forEach((x, j) => { on.add(i + ':' + j); run.push([kind(x), x, i, j, 1]); }); return; }
    const c = {}; w.forEach((x, j) => { const k = kind(x); if (k && !(g.k === 'BASE' && j < 4 && /\d{4}Z?$/.test(x) && k !== 'wind' && w[j + 1] && kind(w[j + 1]) === 'wind')) (c[k] ??= []).push([x, j]); }); if (c.vis?.some(q => q[0] === 'CAVOK')) { c.cld ??= []; c.wx ??= []; }
    const end = g.k === 'FM' ? g.a : g.k === 'BECMG' ? g.b : 0;
    for (const k of g.k === 'FM' ? ['wind', 'vis', 'cld', 'wx'] : Object.keys(c)) for (const r of run) if (r[0] === k && !r[4] && !r[5]) r[5] = end;
    for (const k in c) for (const [x, j] of c[k]) run.push([k, x, i, j, 0, 0, g.a]);
  });
  const act = run.filter(r => r[4] || r[6] <= b && (!r[5] || r[5] > a)); act.forEach(r => on.add(r[2] + ':' + r[3])); T.g.forEach((g, i) => { if (['BECMG', 'FM'].includes(g.k) && act.some(r => r[2] === i)) g.s.split(' ').slice(0, g.k === 'FM' ? 1 : 2).forEach((_, j) => on.add(i + ':' + j)); });
  const vis = act.filter(r => r[0] === 'vis').map(r => r[1] === 'CAVOK' ? 9999 : /SM/.test(r[1]) ? Math.min(9999, Math.round((/\//.test(r[1]) ? r[1][0] / r[1][2] : parseInt(r[1].replace('P', ''))) * 1609)) : +r[1]), cl = act.map(r => r[1].match(/^(?:BKN|OVC|VV)(\d{3})/)).filter(Boolean).map(m => +m[1] * 100), wd = act.filter(r => r[0] === 'wind' && !r[4]).pop()?.[1].match(/^(\d{3}|VRB)(\d{2,3})/);
  return { on, vis: vis.length ? Math.min(...vis) : null, ceil: cl.length ? Math.min(...cl) : null, wind: wd ? { d: wd[1] === 'VRB' ? null : +wd[1], s: +wd[2] } : null, part: b > T.v[1] || a < T.v[0] };
}
function bpTafHtml(t, a, b) { const T = bpTaf(t, a); if (!T) return esc(t); const c = bpCond(T, a - 36e5, b + 36e5); return T.g.map((g, i) => g.s.split(' ').map((w, j) => c?.on.has(i + ':' + j) ? `<b><i><u>${esc(w)}</u></i></b>` : esc(w)).join(' ')).join('\n') + (c ? '' : '\n(NOT VALID AT THIS TIME)'); }

// ---- NOTAM ----
const bpStamp = s => { const x = String(s || ''), t = /^\d{4}-\d\d-\d\d/.test(x) ? Date.parse(/Z|[+-]\d\d:?\d\d$/.test(x) ? x : x.replace(' ', 'T') + 'Z') : NaN; if (t) return t; const m = x.match(/^(\d\d)?(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/); return m ? Date.UTC(2000 + +m[2], m[3] - 1, +m[4], +m[5], +m[6]) : 0; };
const bpYmd = ms => iso(ms).replace(/-/g, '').slice(2) + hm(ms).replace(':', ''), bpImp = n => /(RWY|RUNWAY|ILS|LOC|\bGP\b|AERODROME|\bAD\b).{0,80}?(CLSD|CLOSED|U\/S|UNSERVICEABLE|NOT AVBL|ON TEST|LIMITED)|(CLSD|CLOSED|U\/S|UNSERVICEABLE).{0,40}?(RWY|RUNWAY|ILS)|GNSS|GPS (?:RFI|JAM|INTERF)|SLIPPERY/is.test(n.text) && !/STAND [A-Z]?\d|GRASS/i.test(n.text.slice(0, 60));
const bpValid = (n, a, b) => { const x = bpStamp(n.from), y = /PERM/i.test(n.to || '') ? 0 : bpStamp(n.to); return (!x || x <= b) && (!y || y >= a); };
const bpNote = (l, a, b, max = 4) => (l || []).filter(n => bpValid(n, a, b) && bpImp(n)).slice(0, max);
const bpDmy = ms => dmy(ms) + ' ' + hm(ms).replace(':', '');
function bpNotamBox(l, a, b) { // significant NOTAMs in short form
  if (!l) return 'NO NOTAM DATA IN THIS PLAN - PILOT TO CHECK'; if (!l.length) return 'NO NOTAM IN THIS PLAN - PILOT TO CHECK'; const s = bpNote(l, a, b); if (!s.length) return 'NO SIGNIFICANT NOTAM';
  return s.map(n => { const x = bpStamp(n.from), y = bpStamp(n.to), e = n.text.match(/\bE\)\s*([\s\S]*?)(?=\n?\s*[FG]\) |$)/)?.[1] || n.text, w = e.trim().split(/\r?\n/).flatMap(q => wrapT(q, 84)); return `&bull; ${esc(n.id)}${x ? ' ' + bpDmy(x) + ' - ' + (y ? bpDmy(y) : 'PERM') : ''}\n${w.slice(0, 8).map(q => '  ' + esc(q)).join('\n')}${w.length > 8 ? '\n  ... SEE NOTAM PACKAGE' : ''}`; }).join('\n');
}

// ---- runway and minima ----
function bpRunways(icao) { // [ident, length, heading, ILS]
  const m = (window.RWYDB || '').match(new RegExp('(?:^|\\n|`)' + icao + '\\|[^\\n]*\\|([^|\\n]+)')), a = (AP[icao]?.runways || []).flatMap(r => r.ils || []);
  return (m ? m[1].split(';').map(q => q.split(',')) : (AP[icao]?.runways || []).map(r => [r.le, r.he, r.len])).map(([x, y, len]) => ({ x, y, len: +len, ils: [x, y].filter(i => a.includes(i)) }));
}
function bpApp(s) { // runway and approach at the time needed: planned runway, otherwise into the wind, ILS first
  const R = bpRunways(s.p.icao); if (!R.length) return null; const T = bpTaf(s.taf, s.a), c = bpCond(T, s.a, s.b), w = c?.wind, e = R.flatMap(r => [r.x, r.y].map(i => ({ i, len: r.len, ils: r.ils.includes(i), hw: w?.d == null ? 0 : w.s * Math.cos(rad(w.d - parseInt(i) * 10)) }))).filter(q => q.len >= 1800);
  const q = e.find(x => x.i === s.p.rwy) || e.sort((a, b) => (b.hw > -8) - (a.hw > -8) || b.ils - a.ils || Math.sign(Math.round((b.hw - a.hw) / 5)) || b.len - a.len)[0]; if (!q) return null;
  const two = R.filter(r => r.ils.length).length > 1, n = q.ils ? [200, 800] : [500, 1600]; return { t: (q.ils ? 'ILS ' : 'RNP ') + q.i, n, e: [n[0] + (two ? 200 : 400), n[1] + (two ? 800 : 1600)], c };
}

// ---- weather near the route (SIGWX) ----
const bpRound = ms => Math.round(ms / (3 * HR)) * 3 * HR;
function bpTimes(f) { const a = bpRound(bpOff(f)), b = bpRound(bpEta(f)); return [a, b > a ? b : a + 3 * HR].map(v => Math.min(v, wqLast())).filter((v, i, l) => l.indexOf(v) === i); }
const bpLate = f => bpRound(bpOff(f)) > wqLast();
const bpRoute = f => { const l = [f.o.from, ...f.o.wps]; return l.slice(1).flatMap((p, i) => { const g = gcLine(l[i], p); return i ? g.slice(1) : g; }); };
function bpSig(f) { // section 4 of the briefing text
  const s = bpTimes(f).map(v => WX.sig[v]).filter(x => x?.f); if (!s.length || bpLate(f)) return null; const P = bpRoute(f), ins = (q, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const xi = near180(R[i][0], q.lon), xj = near180(R[j][0], q.lon); if (R[i][1] > q.lat !== R[j][1] > q.lat && q.lon < (xj - xi) * (q.lat - R[i][1]) / (R[j][1] - R[i][1]) + xi) c = !c; } return c; };
  const hit = k => s.flatMap(x => x.f[k] || []).filter(a => { const g = a.geometry, r = g?.type === 'Polygon' ? g.coordinates[0] : g?.type === 'LineString' ? g.coordinates : null; return r && P.some(q => ins(q, r)); }).map(a => a.properties || {}), lv = p => num(p.top);
  const cb = hit('CB'), tu = hit('TURB').filter(p => num(p.top) >= f.o.fl - 40 && (p.base === 'XXX' || num(p.base) <= f.o.fl + 40)), tc = s.flatMap(x => x.f.TC || []).filter(a => a.geometry?.type === 'Point' && P.some(q => gc(q, { lat: a.geometry.coordinates[1], lon: a.geometry.coordinates[0] }).d < 300)).map(a => String(a.properties?.name || 'UNNAMED').toUpperCase());
  const jt = s.flatMap(x => x.f.JET || []).flatMap(j => (j.properties?.fleche || []).filter(q => P.some(p => gc(p, { lat: q.lat, lon: near180(q.lon, p.lon) }).d < 200))), mx1 = (l, k) => l.reduce((a, b) => num(b[k]) > num(a[k]) ? b : a), ext = ['FRQ', 'OCNL', 'ISOL'].filter(e => cb.some(p => p.extent === e));
  return { tc: tc.length ? [...new Set(tc)].join(', ') + ' WITHIN 300 NM OF ROUTE' : 'NIL', tu: tu.length ? `${tu.some(p => p.severity === 'severe') ? 'SEV' : 'MOD'} FL${mx1(tu, 'top').top}/${mx1(tu, 'top').base} (SIGWX). PSE SEE TURB CHART` : 'NO SIGWX AREA ON ROUTE. PSE SEE TURB CHART', jt: jt.length ? `MAX ${mx1(jt, 'speed').speed}KT FL${mx1(jt, 'speed').height}` : 'NIL', cb: cb.length ? `${ext[0] || ''} CB UP TO FL${Math.max(...cb.map(lv))}`.trim() : 'NIL ABOVE FL250' };
}

// ---- pages of text: blocks are measured, then filled into pages ----
function bpFlow(cls, title, f, units, up) { // units: html or [html, stays with the next one]
  const host = document.createElement('div'); host.className = 'sheets'; host.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;--zm:1;width:1200px'; host.innerHTML = `<section class="paper ${cls}" style="height:auto;overflow:visible"><div class="bpc">${units.map(u => `<div>${Array.isArray(u) ? u[0] : u}</div>`).join('')}</div></section>`;
  document.body.append(host); const box = [...host.querySelectorAll('.bpc>div')].map(e => { const r = e.getBoundingClientRect(); return [r.top, r.bottom]; }); host.remove(); const H = 1123 - 38 - 40, out = []; let i = 0;
  while (i < units.length) { let n = i + 1; while (n < units.length && box[n][1] - box[i][0] <= H) n++; if (n < units.length) while (n > i + 1 && Array.isArray(units[n - 1]) && units[n - 1][1]) n--; out.push(units.slice(i, n).map(u => `<div>${Array.isArray(u) ? u[0] : u}</div>`).join('')); i = n; }
  return out.map(b => bpSheet(cls, title, f, `<div class="bpc">${b}</div>`, up));
}
function bpText(f, st) { // briefing text
  const o = f.o, hil = amlPages(f.reg, 'hil', 'review', 'shop'), U = [], days = c => c === 'A' ? 'Cat. A - as limited' : c ? `Cat. ${c} - ${MELDAYS[c]} Consecutive Days` : 'Not in the MEL', d = ms => ms ? iso(ms).split('-').reverse().join('/') : '', E = etopsOf(f), eta = bpEta(f), no = p => { let h = 7; for (const c of p.id) h = (h * 31 + c.charCodeAt(0)) % 1e7; return '2' + z(h, 7); };
  U.push(`<div class="bpl">${LOGO()}<b>FLIGHT DISPATCH CENTER</b></div><h1>BRIEFING TEXT</h1><p class="c">${esc(f.callsign)} ${esc(o.from.icao)}-${esc(o.to.icao)} ${esc(f.reg)} ${bpDay(f.std)}</p>`);
  U.push(`<h2>1. CREW ALERT</h2><pre>   ${esc(wrapT((o.rmk || 'NIL').toUpperCase(), 80, '   ', '').join('\n'))}</pre>`);
  U.push(`<h2>2. AIRCRAFT STATUS</h2><pre>   APU       :${hil.some(p => /^49/.test(p.mel || p.ata || '')) ? 'SEE HIL' : 'SERVICEABLE'}\n   HIL       :${hil.length ? '' : 'NIL'}</pre>`);
  for (const p of hil) { const act = String(p.act?.text || '').trim().split('\n').pop() || (p.st === 'review' ? 'WAITING FOR MCC' : 'NIL'); U.push(`<table class="bh"><colgroup>${[15, 10.5, 9, 8, 8, 5, 6, 10.5, 10.5, 10.5, 7].map(w => `<col style="width:${w}%">`).join('')}</colgroup><tr>${['Subject', 'DateOccur', 'AC Type', 'AC Reg', 'Flight No', 'ATA', 'Sub ATA', 'Due Date', 'Date Insert', 'Date Close', 'Status'].map(h => `<th>${h}</th>`).join('')}</tr><tr class="c"><td>${esc((CHAPTERS[p.ata] || p.eq || 'NIL').toUpperCase())}</td><td>${d(p.at)}</td><td>${esc((FLEET[f.type]?.name || f.type).replace(/^(Boeing|Airbus) /, ''))}</td><td>${esc(p.reg)}</td><td>${esc((p.cs || '').replace(/^GIA/, 'GA'))}</td><td>${esc(p.ata || (p.mel || '').slice(0, 2))}</td><td>${esc((p.mel || '').slice(3, 5))}</td><td>${p.due ? d(Date.parse(p.due)) : ''}</td><td>${d(p.log?.[0]?.[1] || p.at)}</td><td></td><td>${p.st === 'shop' ? 'NO GO' : 'Open'}</td></tr><tr><td>${days(p.cat)}</td><td colspan="10"><b>ItemID :</b> ${no(p)} &nbsp; <b>AML :</b> ${esc(String(p.reg).slice(-3))}-${amlSeq(p.seq)}${p.mel ? ` &nbsp; <b>MEL :</b> ${esc(p.mel)}` : ''}<br><b>Description :</b><br>${esc((p.text || p.eq || '').toUpperCase())}<br><b>Last Follow :</b><br>${esc(act.toUpperCase())}${p.cond ? `<br><b>Condition :</b> ${esc(p.cond.toUpperCase())}` : ''}</td></tr></table>`); }
  U.push(['<h2>3. NOTAM &amp; WEATHER</h2>', 1]);
  for (const s of st) {
    const t = s.w && s.k === 'era' ? `${hm(s.w[0])}-${hm(s.w[1])}` : hm(s.a), one = s.k === 'era' && !s.w ? 'ENROUTE' : t;
    U.push([`<div class="bx hd"><b>${esc(s.p.icao)}${s.p.iata ? '/' + esc(s.p.iata) : ''}</b><br>[${one}]</div>`, 1], `<div class="bx"><i>NOTAM:</i><pre>${bpNotamBox(s.p.notams, Math.min(s.a, s.w?.[0] || s.a), Math.max(s.b, s.w?.[1] || s.b))}</pre></div>`, `<div class="bx"><i>FORECAST WEATHER:</i><pre>${s.taf ? wrapHtml(bpTafHtml(s.taf, s.w && s.k === 'era' ? s.w[0] : s.a, s.w && s.k === 'era' ? s.w[1] : s.b)) : 'NO TAF IN THIS PLAN'}</pre></div>`);
  }
  for (const [fir, l] of Object.entries(o.pk?.firs || {})) U.push([`<div class="bx hd"><b>${esc(fir)}</b></div>`, 1], `<div class="bx"><i>NOTAM:</i><pre>${bpNotamBox(l, f.std, eta)}</pre></div>`);
  const x = bpSig(f), wc = `${o.wc >= 0 ? 'P' : 'M'}${z(Math.abs(o.wc), 3)}`;
  U.push(`<h2>4. SIGNIFICANT WX EN-ROUTE</h2><pre>   TYPHOON    :${esc(x?.tc || 'PSE SEE SIGWX CHART')}\n   TURBULENCE :${esc(x?.tu || 'PSE SEE TURB CHART')}\n   JETSTREAM  :${esc(x?.jt || 'PSE SEE SIGWX CHART')}\n   CLOUDS     :${esc(x?.cb || 'PSE SEE SIGWX CHART')}\n   WIND COMP. :${wc}</pre>`);
  U.push(`<h2>5. EST PAYLOAD</h2><pre>   PAX        :${Math.round(o.pax)} Pax\n   CARGO      :${Math.round(o.cargo)} KGS\n   PAYLOAD    :${Math.round(o.payload)} KGS</pre>`);
  const zone = i => { const q = typeof zoneOf === 'function' && zoneOf(i); if (!q) return ''; const m = zoneMin(q, f.std), a = Math.abs(m); return (m < 0 ? '-' : '+') + Math.floor(a / 60) + (a % 60 ? ':' + p2(a % 60) : ''); }, H = `<tr>${['STATION', 'TIME ZONE', 'GROUND HANDLING', 'COY', 'CALL SIGN', 'RUNWAY', 'OPRT HRS', 'RFFS'].map(h => `<th>${h}</th>`).join('')}</tr>`;
  const cw = '<colgroup><col style="width:9%"><col style="width:7%"><col style="width:26%"><col style="width:9%"><col style="width:9%"><col style="width:21%"><col style="width:13%"><col></colgroup>';
  U.push([`<h2>6. OTHER INFO</h2><table class="bo">${cw}${H}</table>`, 1]);
  for (const s of st) { const q = BPSTN[s.p.icao] || {}, r = bpRunways(s.p.icao); U.push(`<table class="bo">${cw}<tr><td>${esc(s.p.icao)}</td><td>${zone(s.p.icao)}</td><td>${esc(bpGh(s.p.icao))}</td><td>TELEX</td><td>IJVOPS</td><td>${r.map(e => `${e.x} - ${e.y} : ${e.len}M`).join('<br>') || '-'}</td><td>${esc(q.h ? q.h + (/-\d+$/.test(q.h) ? 'Z' : '') : '-')}</td><td>${esc(q.r || '-')}</td></tr></table>`); }
  U.push('<div class="bb"><b>Flight Dispatch Center</b><br>vGIA Operational Control Center (OCC) | Indonesia Virtual Journey<br>Telex: ACARS station IJVOPS (Hoppie), in flight and on the ground<br>Hours and fire category are planning values: check AIP and NOTAM. Flight simulation only.</div>');
  return bpFlow('bpt', 'BRIEFING TEXT', f, U);
}
function wrapHtml(s) { return s.split('\n').map(l => { let n = 0; return l.split(' ').map((w, i) => { const k = w.replace(/<[^>]+>/g, '').length; if (i && n + k + 1 > 88) { n = k; return '\n' + w; } n += k + (i ? 1 : 0); return (i ? ' ' : '') + w; }).join(''); }).join('\n'); }
function bpWx(f, st) { // METAR and TAF of all aerodromes
  return bpFlow('bpt bpw', 'WEATHER BRIEFING', f, [`<p class="c b">THE FOLLOWING ARE EXTRACT FROM:<br>${{ SimBrief: 'SIMBRIEF FLIGHT PLAN', 'OFP PDF': 'COMPANY OFP' + (st.some(s => s.p.live) ? ' AND BMKG / NOAA REPORTS' : '') }[f.o.src] || 'FLIGHT PLAN'}, ${dmy(f.o.gen)} ${hm(f.o.gen)} UTC<br>WHICH MAY AFFECT THE OPERATION OF THE FLIGHT<br><br>WEATHER BRIEFING</p>`, ...st.flatMap(s => [`<hr><b>${s.n} : ${esc(s.p.icao)}</b><hr><pre>${s.metar ? esc(wrapT((/^(METAR|SPECI)/.test(s.metar) ? '' : 'METAR ') + s.metar, 84).join('\n')) + '\n\n' : ''}${s.taf ? esc(wrapT((/^TAF/.test(s.taf) ? '' : 'TAF ') + s.taf, 84).join('\n')) : 'NO TAF IN THIS PLAN'}</pre>`])]);
}
function bpNotam(f, st) { // NOTAM package: two columns, one page after the other
  const N = 72, ROWS = 53, eta = bpEta(f), a = f.std - 36e5, b = eta + 72e5, l = [], ln = (t, c = '', k = 0) => l.push([t, c, k]), mid1 = t => ' '.repeat(Math.max(0, Math.floor((N - t.length) / 2))) + t;
  ln(mid1('NOTAM BRIEFING'), 'b'); ln(mid1(`${f.callsign} - ${bpDay(f.std)}`), 'b'); ln(mid1(`Valid From : 20${bpYmd(a)} - Valid Until : 20${bpYmd(b)}`), 'b'); ln('');
  const sec = (title, list) => {
    ln('', '', 1); ln('_'.repeat(N), 'g', 1); ln(title, 'b', 1); ln('_'.repeat(N), 'g', 1); ln('', '', 1); if (!list) return ln('NO NOTAM DATA IN THIS PLAN - PILOT TO CHECK'), ln(''); const v = list.filter(n => bpValid(n, a, b)); if (!v.length) return ln(list.length ? 'NO NOTAM VALID AT THE TIME OF THE FLIGHT' : 'NO NOTAM IN THIS PLAN - PILOT TO CHECK'), ln('');
    const hot = new Set(bpNote(v, a, b)); for (const n of v) { const icao = title.slice(-4), full = /\bE\)/.test(n.text), x = bpStamp(n.from), y = bpStamp(n.to), c = hot.has(n) ? 'y' : ''; ln(n.id, '', 1); if (!full) ln(`A) ${icao}${x ? ` B) ${bpYmd(x)}` : ''} C) ${/PERM/i.test(n.to || '') || !y ? 'PERM' : bpYmd(y)}${/\bEST\b/.test(n.to || '') ? ' EST' : ''}`, c, 1); (full ? n.text : 'E) ' + n.text).trim().split(/\r?\n/).flatMap(q => q.trim() ? wrapT(q, N) : []).forEach(q => ln(q, c)); ln(''); }
  };
  st.forEach(s => sec(`${{ dep: 'DEPARTURE', arr: 'DESTINATION' }[s.k] || 'ALTERNATE'} AIRPORT : ${s.p.icao}`, s.p.notams)); const F1 = Object.entries(f.o.pk?.firs || {}); F1.forEach(([k, v], i) => sec(`${!i ? 'DEPARTURE' : i === F1.length - 1 ? 'DESTINATION' : 'ENROUTE'} FIR : ${k}`, v)); if (f.o.pk?.cut) { ln(''); ln(`${f.o.pk.cut} MORE ENROUTE NOTAMS ARE NOT INCLUDED - SEE THE OFP`, 'b'); }
  const cols = []; let i = 0; while (i < l.length) { while (i < l.length && !l[i][0] && cols.length) i++; let n = Math.min(l.length, i + ROWS); if (n < l.length) while (n > i + 1 && l[n - 1][2]) n--; if (i < n) cols.push(l.slice(i, n)); i = n; }
  const pre = c => `<pre>${(c || []).map(([t, k]) => k ? `<span class="${k}">${esc(t)}</span>` : esc(t)).join('\n')}</pre>`; return Array.from({ length: Math.ceil(cols.length / 2) }, (_, p) => bpSheet('ls bpn', 'NOTAM PACKAGE', f, pre(cols[p * 2]) + pre(cols[p * 2 + 1])));
}

// ---- vertical profiles from the winds of the plan ----
function bpProfile(f, k) {
  const o = f.o, w = o.wps.filter(p => p.dt > 0 || p.id), D = Math.max(1, w[w.length - 1]?.dt || o.dist), X = d => 62 + d / D * 930, Y = fl => 590 - Math.min(560, fl) / 560 * 540, T = { wind: 'Wind Component (kt, P = tailwind)', temp: 'Temperature (°C)', isa: 'ISA Deviation (°C)' }[k]; if (!w.some(p => p.wl?.length > 2)) return ''; let g = '', last = -99, lab = '';
  for (let i = 0; i < w.length; i++) if (w[i].mora) { const a = X(i ? w[i - 1].dt : 0), b = X(w[i].dt); g += `<rect class="mo" x="${a.toFixed(1)}" y="${Y(w[i].mora / 100).toFixed(1)}" width="${Math.max(0, b - a).toFixed(1)}" height="${(590 - Y(w[i].mora / 100)).toFixed(1)}"/>`; }
  const tr = w.filter(p => p.trop); if (tr.length) g += `<path class="tp" d="M${tr.map(p => X(p.dt).toFixed(1) + ' ' + Y(p.trop / 100).toFixed(1)).join('L')}"/>`;
  g += `<path class="pr" d="M${X(0)} ${Y((o.from.elev || 0) / 100)}L${w.map(p => X(p.dt).toFixed(1) + ' ' + Y(p.fl).toFixed(1)).join('L')}"/>`;
  for (const p of w) { const x = X(p.dt), end = p === w[w.length - 1]; if (x - last < 14 && !end || !end && x > X(D) - 14) continue; if (!/^TO[CD]$/.test(p.id)) lab += `<text class="wn" transform="translate(${(x + 3).toFixed(1)} 600) rotate(-90)" text-anchor="end">${esc(wptId(p.id))}${p.fir && !end ? '-' + esc(p.fir.slice(0, 2)) : ''}</text>`; if (x - (bpProfile.x ?? -99) < 38 || !(p.wl?.length > 2)) { last = x; continue; } last = bpProfile.x = x;
    for (const lv of BPLV) { const v = windAt(p.wl, lv); if (!v) continue; const q = k === 'temp' ? v[2] : k === 'isa' ? v[2] - Math.max(-56.5, 15 - 1.98 * lv / 10) : -v[1] * Math.cos(rad(v[0] - p.tt)), n = Math.round(q); lab += `<text class="v" x="${x.toFixed(1)}" y="${(Y(lv) + 4).toFixed(1)}">${n < 0 ? 'M' : 'P'}${p2(Math.abs(n))}</text>`; } }
  bpProfile.x = undefined; const ax = [500, 400, 300, 200, 100].filter(v => Math.abs(v - o.fl) > 12).concat(o.fl).map(v => `<text class="ax" x="50" y="${Y(v) + 4}" text-anchor="end">${v}</text><text class="ax" x="1012" y="${Y(v) + 4}">${v}</text>`).join('');
  return `<svg class="bpp" viewBox="0 0 1040 690">${g}<path class="bl" d="M62 590H992"/>${ax}<text class="wn" transform="translate(65 600) rotate(-90)" text-anchor="end">${esc(o.from.icao)}</text>${lab}<text class="ti" x="520" y="20">${esc(o.from.icao)} to ${esc(o.to.icao)} ${T}/Tropopause/MORA</text></svg>`;
}

// ---- charts on a map ----
function bpCharts(f) { // list of map pages
  const t = bpTimes(f), m = t.length ? Math.min(wqLast(), Math.max(t[0], bpRound((bpOff(f) + bpEta(f)) / 2))) : 0, near = (l, v) => l.reduce((b, x, i) => Math.abs(x - v) < Math.abs(l[b] - v) ? i : b, 0), cut = (l, n, k) => { const a = Math.max(0, Math.min(l.length - n, k)); return l.slice(a, a + n); };
  const W1 = cut(WQSET.wind.filter(v => ![140, 270].includes(v)), 3, near(WQSET.wind.filter(v => ![140, 270].includes(v)), f.o.fl) - 1), T1 = WQSET.turb.filter(v => v !== 270 && v !== 140), T2 = cut(T1, 4, near(T1, f.o.fl) - 2).reverse();
  return { a: [{ k: 'route' }, ...W1.map(lv => ({ k: 'wind', lv, v: m })), ...t.map(v => ({ k: 'sig', v }))], b: t.map(v => T2.map(lv => ({ k: 'turb', lv, v }))), c: [{ k: 'sat' }] };
}
const BPW = 1043, BPH = 690;
function bpMapHtml(c, w, h) { c.w = w; c.h = h; c.i = BP.maps.push(c) - 1; return `<div class="mp mpl bpm" data-i="${c.i}" style="width:${w}px;height:${h}px"><div class="mt"></div><div class="wi ${c.k}"></div><svg viewBox="0 0 ${w} ${h}"></svg><div class="bpk"></div><div class="mc">© OpenStreetMap contributors${{ route: '', sat: ' · NASA GIBS, JMA' }[c.k] ?? ' · NOAA AWC' + (c.k === 'wind' ? ', GFS' : '')}</div></div>`; }
function bpJob(key, wait, fn) { const j = BP.jobs[key]; if (j && (j.on || Date.now() - j.at < wait)) return; const q = BP.jobs[key] = { on: true, at: Date.now() }; fn().then(() => { q.bad = false; }, () => { q.bad = true; }).then(() => { q.on = false; q.at = Date.now(); bpPaintAll(); }); }
function bpPic(c) { // run and picture of a forecast level
  let q = sigRun(c.v); if (!q) return null; const src = q => `https://aviationweather.gov/data/products/wafs/${wqDay(q.r)}/${p2(new Date(q.r).getUTCHours())}/${wqDay(q.r)}_${p2(new Date(q.r).getUTCHours())}_F${p2(q.h)}_wafs_${WQLV[c.lv][0]}_${WQNAME[c.k]}_m.png`;
  if (Date.now() - (WQ.bad[src(q)] || 0) < 6e5 && q.h + 6 <= 48) q = { r: q.r - 6 * HR, h: q.h + 6 }; return { ...q, src: src(q), key: `${q.r}|${q.h}|${c.lv}` };
}
function bpPaint(f, c, el) {
  const T = el.querySelector('.mt'), B = el.querySelector('.wi'), G = el.querySelector('svg'), K = el.querySelector('.bpk'), { w, h, k } = c, o = f.o, ref = o.from.lon, way = BP.way, E = mapData(f).e, draw = () => bpSoon();
  if (!c.V) { const P = [...way, ...o.altns, ...(k === 'route' && E ? E.alts.map(a => a.p) : [])], xs = P.map(p => mx(near180(p.lon, ref))), ys = P.map(p => my(p.lat)), a = Math.min(...xs), b = Math.max(...xs), d = Math.min(...ys), e = Math.max(...ys), m = h > 400 ? 90 : 36, V = { z: Math.max(1, Math.min(7, Math.log2(Math.min((w - 2 * m) / Math.max(b - a, .02), (h - 2 * m) / Math.max(e - d, .02)) / 256))), x: (a + b) / 2, y: (d + e) / 2 }; if (k !== 'route' && k !== 'sat') V.z = Math.min(V.z, 5); c.V = V; }
  c.tiles ??= new Map(); c.sat ??= new Map(); const V = c.V, S0 = 256 * 2 ** V.z, X = p => (mx(near180(p.lon, ref)) - V.x) * S0 + w / 2, Y = p => (my(p.lat) - V.y) * S0 + h / 2, path = ps => ps.map((p, i) => (i ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(p).toFixed(1)).join(''), box = []; let g = '', top = '', note = '';
  const free = (x, y, W, H) => { if (x < 0 || y < 0 || x + W > w || y + H > h - 16 || box.some(b => x < b[0] + b[2] && x + W > b[0] && y < b[1] + b[3] && y + H > b[1])) return false; box.push([x, y, W, H]); return true; };
  const label = (p, t, cl, force) => { const W = t.length * 7.4 + 10, x = X(p), y = Y(p); if (x < -20 || y < -10 || x > w + 20 || y > h + 10) return ''; for (const [a, b] of [[-W / 2, 10], [-W / 2, -28], [11, -9], [-W - 11, -9]]) if (free(x + a, y + b, W, 18) || force && b === -9 && a < 0) return `<g class="lb ${cl}"><rect x="${(x + a).toFixed(1)}" y="${(y + b).toFixed(1)}" width="${W.toFixed(1)}" height="18" rx="3"/><text x="${(x + a + W / 2).toFixed(1)}" y="${(y + b + 13.5).toFixed(1)}">${esc(t)}</text></g>`; return ''; };
  tilePaint(V, w, h, draw, { el: T, tiles: c.tiles, max: 7, url: TILE, key: '' }); const kh = h > 400 ? 66 : 20; box.push([0, h > 400 ? h - kh - 12 : 0, 330, kh]);
  const lon0 = (V.x - w / 2 / S0) * 360 - 180, lon1 = (V.x + w / 2 / S0) * 360 - 180, la0 = Math.max(-75, unmy(V.y + h / 2 / S0)), la1 = Math.min(75, unmy(V.y - h / 2 / S0)), st = [30, 20, 10, 5].find(s => s / 360 * S0 < 170) || 5;
  for (let v = Math.ceil(lon0 / st) * st; v <= lon1; v += st) g += `<path class="gr" d="M${((mx(v) - V.x) * S0 + w / 2).toFixed(1)} 0V${h}"/>`; for (let v = Math.ceil(la0 / st) * st; v <= la1; v += st) g += `<path class="gr" d="M0 ${((my(v) - V.y) * S0 + h / 2).toFixed(1)}H${w}"/>`;
  for (const p of [o.from, o.to]) box.push([X(p) - 9, Y(p) - 9, 18, 18]);
  if (WQNAME[k]) {
    const q = bpPic(c); if (!q) { c.st = ''; B.innerHTML = ''; note = `${k === 'wind' ? 'WIND/TEMPERATURE' : 'TURBULENCE'} ${wqFl(c.lv)}|NOT AVAILABLE: FLIGHT IS MORE THAN 48 H AHEAD`; } else {
      if (c.src !== q.src) { c.src = q.src; B.innerHTML = '<img alt=""><img alt=""><img alt="">'; [...B.children].forEach((i, n) => { if (!n) { i.onload = () => bpSoon(); i.onerror = () => { WQ.bad[q.src] = Date.now(); i.bad = 1; bpSoon(); }; } i.src = q.src; }); }
      const a = 179.983902 / 180, y0 = (my(75.940536) - V.y) * S0 + h / 2, y1 = (my(-75.940536) - V.y) * S0 + h / 2; [...B.children].forEach((i, n) => { i.style.cssText = `left:${((n - .5 - a / 2 - V.x) * S0 + w / 2).toFixed(1)}px;top:${y0.toFixed(1)}px;width:${(a * S0).toFixed(1)}px;height:${(y1 - y0).toFixed(1)}px${B.children[0].bad ? ';visibility:hidden' : ''}`; });
      note = k === 'wind' ? `FL ${c.lv} WIND/TEMPERATURE|VALID ${dz(c.v)}|BASED ON ${dz(q.r)} RUN, +${q.h} H` : `${wqFl(c.lv)} TURBULENCE  VALID ${dz(c.v)}  (BASE ${dz(q.r)})`; if (B.children[0]?.bad) note += '|PICTURE NOT AVAILABLE';
      if (k === 'wind') { const m = WQ.wind[q.key]; if (!m) bpJob('w' + q.key, 6e4, () => wqWind(q.key, q.r, q.h, c.lv)); else { const s1 = [1, 2, 2.5, 5, 10].find(s => s / 360 * S0 >= 54) || 10; let b = '', t = ''; for (let la = Math.ceil(la0 / s1) * s1; la <= la1; la += s1) for (let lo = Math.ceil(lon0 / s1) * s1; lo <= lon1; lo += s1) { const p = wqAt(m, la, lo); if (!p) continue; const x = (mx(lo) - V.x) * S0 + w / 2, y = (my(la) - V.y) * S0 + h / 2; b += wqBarb(x, y, p, la < 0); t += `<text x="${(x + 4).toFixed(1)}" y="${(y + 13).toFixed(1)}">${Math.round(p.t) > 0 ? '+' : ''}${String(Math.round(p.t)).replace('-', '−')}</text>`; } g += `<g class="wb">${b}</g><g class="wt">${t}</g>`; } if (!m && BP.jobs['w' + q.key]?.bad) note += '|VALUES NOT AVAILABLE'; }
    }
  } else if (k === 'sig') {
    const s = WX.sig[c.v]; if (!s || s.err && Date.now() - (BP.jobs['s' + c.v]?.at || 0) > 6e4) bpJob('s' + c.v, 6e4, async () => { await sigLoad(c.v); BP.text = 1; });
    note = `SIGWX FL250-630|${!s ? 'LOADING' : s.err ? 'NOT AVAILABLE: ' + s.err.toUpperCase() : `VALID ${dz(c.v)}|BASED ON ${dz(s.run)} RUN${s.part ? ', MISSING ' + s.part : ''}`}`;
    if (s?.f) { const v0 = WX.v, m0 = S.set.map; WX.v = c.v; S.set.map = { ...m0, sCB: true, sTURB: true, sJET: true, sTROP: true, sICING: false }; let sx; try { sx = sigShapes(ref, p => [(mx(p.lon) - V.x) * S0 + w / 2, Y(p)], w, h, 10); } finally { WX.v = v0; if (m0) S.set.map = m0; else delete S.set.map; } g += sx.g; c.lb = sx.lb; }
  } else if (k === 'sat') {
    if (!WQ.ahi || Date.now() - WQ.ahi.at > 6e5) bpJob('ahi', 6e4, async () => { const r = await fetch('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/default/GoogleMapsCompatible_Level6/0/0/0.png'), t = r.headers.get('layer-time-actual'); if (!r.ok || !t) throw 0; WQ.ahi = { t, at: Date.now() }; });
    if (WQ.ahi) { const t = c.t ??= WQ.ahi.t; tilePaint(V, w, h, draw, { el: B, tiles: c.sat, max: 6, key: t, url: (z, x, y) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/${t}/GoogleMapsCompatible_Level6/${z}/${y}/${x}.png` }); note = `SATELLITE HIMAWARI INFRARED|${dz(Date.parse(t))}|COLOURED = COLD, HIGH CLOUD TOPS`; } else note = 'SATELLITE HIMAWARI INFRARED|' + (BP.jobs.ahi?.bad ? 'NOT AVAILABLE' : 'LOADING');
  } else {
    note = `ROUTE ${o.from.icao}-${o.to.icao}  ${n0(o.dist)} NM|${E && !etpOnly(f) && E.rule ? `ETOPS ${E.rule} MIN, 60 MIN AREA DASHED` : E ? 'WITH EQUAL TIME POINTS' : 'NON ETOPS'}|GREAT CIRCLE DASHED  ${n0(o.gc)} NM`; g += `<path class="gcl" d="${path(gcLine(o.from, o.to))}"/>`;
    if (E && !etpOnly(f)) for (const a of E.alts) { if (E.rule > 60) g += `<path class="ec" d="${path(ring(a.p, E.tas * E.rule / 60))}Z"/>`; g += `<path class="e6" d="${path(ring(a.p, E.tas))}"/>`; }
    for (const p of o.wps) if (!/^TO[CD]$/.test(p.id)) top += `<circle class="wd" cx="${X(p).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="2.2"/>`;
  }
  if (c.v && bpLate(f)) note += (h > 400 ? '|' : ' ') + 'FLIGHT IS LATER THAN THIS FORECAST'; g += k === 'route' ? `<path class="rr" d="${path(way)}"/>` : `<path class="rh" d="${path(way)}"/><path class="rr" d="${path(way)}"/>`;
  for (const [p, cl] of [[o.from, 'dep'], [o.to, 'arr']]) top += `<circle class="ap ${cl}" cx="${X(p).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="5"/>` + label(p, p.icao, cl, 1);
  if (k === 'route') { for (const a of E?.alts || []) if (![o.from.icao, o.to.icao].includes(a.icao)) top += `<circle class="ap" cx="${X(a.p).toFixed(1)}" cy="${Y(a.p).toFixed(1)}" r="5"/>` + label(a.p, a.icao, 'era'); for (const a of o.altns) if (![o.from.icao, o.to.icao].includes(a.icao) && !(E?.alts || []).some(q => q.icao === a.icao)) top += `<circle class="ap alt" cx="${X(a).toFixed(1)}" cy="${Y(a).toFixed(1)}" r="4"/>` + label(a, a.icao, 'alt'); (E?.etp || []).forEach((p, i) => { top += `<circle class="et" cx="${X(p).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="5"/>` + label(p, 'ETP' + (i + 1), 'et'); }); const fr = {}; o.wps.forEach((p, i) => { if (p.fir && i < o.wps.length - 1) (fr[p.fir] ??= []).push(p); }); for (const n in fr) top += label(fr[n][Math.floor(fr[n].length / 2)], n, 'fi'); }
  if (k === 'sig') for (const s of c.lb || []) for (const p of s.at) { const t = label(p, s.t, 'sx ' + s.c); if (t) { top += t; break; } }
  G.innerHTML = g + top; const nh = note.split('|').map((x, i) => i ? esc(x) : `<b>${esc(x)}</b>`).join('<br>'); if (K.innerHTML !== nh) K.innerHTML = nh; el.classList.toggle('sm', h < 400);
}
function bpPending() { const im = [...document.querySelectorAll('#bpk .bpm img')].filter(i => !i.complete).length, j = Object.values(BP.jobs).filter(x => x.on).length; return im + j; }
function bpPaintAll() {
  const f = F(), box = $('#bpk'); if (!f || !box || page !== 'briefing') return; if (BP.text) { BP.text = 0; if (BP.key) return bpMount(f); }
  for (const el of box.querySelectorAll('.bpm')) { const c = BP.maps[el.dataset.i]; if (c) bpPaint(f, c, el); } bpInfo();
}
let bpRaf = 0; const bpSoon = () => { if (!bpRaf) bpRaf = setTimeout(() => { bpRaf = 0; bpPaintAll(); }, 60); };
function bpInfo() { const n = bpPending(), e = $('#bpi'); if (e) e.textContent = BP.wait ? `Preparing the charts, ${n} to load…` : n ? `Charts are loading, ${n} to go…` : `${document.querySelectorAll('#bpk .paper').length} pages, ready to print`; if (n) { clearTimeout(bpInfo.t); bpInfo.t = setTimeout(bpInfo, 500); } }

// ---- ETOPS checklist ----
function bpEtops(f, st) {
  const E = etopsOf(f), o = f.o; if (!E || etpOnly(f) || !E.alts.length) return []; const off = bpOff(f), eta = bpEta(f), dx = crewOf(f).dx, u = planFuel(o), kg = v => z(v, 6).replace(/^0(?=\d{5})/, ''), by = i => st.find(s => s.p.icao === i), fo = ms => ms ? hm(ms) : '..:..', gm = ms => p2(new Date(ms).getUTCDate()) + p2(new Date(ms).getUTCHours());
  const row = (s, w) => { const t = w ? { ...s, a: w[0], b: w[1] } : s, T = bpTaf(s.taf, t.a), c = bpCond(T, t.a, t.b), m = bpApp(t), ok = !w ? '' : !c || !m ? 'CHECK' : c.part || bpNote(s.p.notams, w[0], w[1]).length ? 'CHECK' : (c.ceil == null || c.ceil >= m.e[0]) && c.vis != null && c.vis >= m.e[1] ? 'YES' : 'NO'; return `<td>${esc(s.p.icao)}</td><td></td><td>${esc(m?.t || '-')}</td><td>${m?.n[0] ?? ''}</td><td>${m?.n[1] ?? ''}</td>${w ? `<td>${m?.e[0] ?? ''}</td><td>${m?.e[1] ?? ''}</td>` : '<td class="br"></td><td class="br"></td>'}<td>${c ? c.ceil ?? 'NSC' : '-'}</td><td>${c?.vis ?? '-'}</td><td>${T ? gm(T.v[0]) : '-'}</td><td>${T ? gm(T.v[1]) : '-'}</td>${w ? `<td>${fo(w[0])}</td><td>${fo(w[1])}</td><td>${ok}</td>` : '<td class="br"></td><td class="br"></td><td></td>'}`; };
  const al = E.alts.map(a => { const s = by(a.icao); return s && [s, s.w || [s.a, s.b]]; }).filter(Boolean), rows = Array.from({ length: Math.max(8, al.length) }, (_, i) => `<tr>${i ? '' : `<td rowspan="${Math.max(8, al.length)}" class="vt">A<br>I<br>R<br>P<br>O<br>R<br>T</td>`}${al[i] ? row(...al[i]) : '<td>&nbsp;</td>' + '<td></td>'.repeat(13)}</tr>`).join('');
  const ci = E.crit ? E.etp.findIndex(p => Math.abs(p.lat - E.crit.lat) < .01 && Math.abs(p.lon - E.crit.lon) < .01) : -1, dv = new Map(); E.etp.forEach(p => { const C = etpCases(o, p, f.type).map(c => c[1]), t = Math.max(...C.map(c => c.time + c.dt)); p.apt.forEach(a => dv.set(a.icao, Math.max(dv.get(a.icao) || 0, t))); }); const D = [...dv].map(([i, t]) => [i, fo(off + t * 1000)]), dh = Array.from({ length: Math.max(1, Math.ceil(D.length / 2)) }, (_, i) => [D[i * 2], D[i * 2 + 1]].map(q => `<td>${q?.[0] || ''}</td><td>${q?.[1] || ''}</td>`).join(''));
  const mtow = Math.round(o.wt.mtow), pt = o.tlr?.rw?.find(r => r.id === o.tlr.rwy)?.mtow, perf = Math.round(pt ? Math.min(pt, mtow) : mtow), A = Math.round(o.wt.mzfw + u.tkof), B1 = Math.round(o.wt.mlw + u.trip), b = (t, v) => `<span class="q"><small>${t}</small>${v}</span>`, xt = Math.round(u.add || 0), dow = Math.round(o.wt.zfw - o.payload);
  return [bpSheet('ls bpe', 'ETOPS CHECKLIST', f, `<div class="eh"><div class="bpl">${LOGO()}<b>FLIGHT DISPATCH CENTER</b></div><table><tr><td><b>Flight Number / Aircraft Reg.:</b><br>${esc(f.callsign)}/${esc(f.reg)}</td><td><b>Stretch:</b><br>${esc(o.from.icao)}-${esc(o.to.icao)}</td><td><b>Date</b><br>${bpDay(f.std)}</td><td><b>ETD</b><br>${hm(f.std)}</td><td><b>Issued in:</b><br>vGIA OCC</td></tr><tr><td colspan="5" class="l"><b>Prepared By:</b> &nbsp; ${esc(dx.name.toUpperCase())} - ${esc(dx.id)}</td></tr></table></div>
<table class="e1"><colgroup><col style="width:4.5%"><col style="width:5%"><col style="width:6%"><col style="width:7.5%"></colgroup><tr><th rowspan="3" colspan="2">EN-ROUTE ALTERNATE</th><th rowspan="3">NOTAM Check.</th><th rowspan="3">RWY in Use</th><th colspan="4">LANDING MINIMA REQUIRED</th><th colspan="4">WEATHER FORECAST DOCUMENT AVAILABLE</th><th colspan="2">WINDOWS TIME</th><th rowspan="3">SUITABLE AIRPORT</th></tr><tr><th colspan="2">NORMAL (in flight)</th><th colspan="2">ETOPS (for dispatch)</th><th colspan="2">TAF</th><th colspan="2">VALIDITY PERIOD</th><th rowspan="2">START (UTC)</th><th rowspan="2">END (UTC)</th></tr><tr>${['CEILING (ft)', 'VISIBILITY (m)', 'CEILING (ft)', 'VISIBILITY (m)', 'CEILING (ft)', 'VISIBILITY (m)', 'START (UTC)', 'END (UTC)'].map(x => `<th>${x}</th>`).join('')}</tr>${rows}<tr><td>DEP</td>${row(st[0])}</tr><tr><td>DES</td>${row(st[1])}</tr></table>
<table class="e2"><tr><th rowspan="3">Selected Route</th><th rowspan="3">Route Distance</th><th rowspan="3">Avg. Wind Comp.</th><th rowspan="3">Great Circle Distance</th><th colspan="4">Fuel and Time</th><th colspan="7">Estimate Time Over</th><th rowspan="3">Critical point</th><th colspan="4">Diversion Airport Arrival Time (ETA) (UTC)</th></tr><tr><th colspan="2">Block</th><th colspan="2">Extra (ETOPS)</th>${[1, 2, 3, 4, 5, 6, 7].map(i => `<th rowspan="2">ETP${i}</th>`).join('')}<th rowspan="2">Airport</th><th rowspan="2">ETA</th><th rowspan="2">Airport</th><th rowspan="2">ETA</th></tr><tr><th>Fuel (kgs)</th><th>Time</th><th>Fuel (kgs)</th><th>Time</th></tr>${dh.map((h, i) => `<tr>${i ? '<td class="no" colspan="16"></td>' : `<td>001</td><td>${Math.round(o.dist)}</td><td>${o.wc >= 0 ? 'P' : 'M'}${z(Math.abs(o.wc), 3)}</td><td>${Math.round(o.gc)}</td><td>${Math.round(u.block)}</td><td>${dur(o.ft.end)}</td><td>${xt}</td><td>${dur(o.ft.add || 0)}</td>${Array.from({ length: 7 }, (_, k) => `<td>${E.etp[k] ? hm(off + E.etp[k].time * 1000) : ''}</td>`).join('')}<td>${ci >= 0 ? 'ETP' + (ci + 1) : '-'}</td>`}${h}</tr>`).join('')}</table>
<div class="e3"><div><p>${b('MZFW', Math.round(o.wt.mzfw))}+${b('TakeOff Fuel', Math.round(u.tkof))}=${b('A', A)}<i></i>${b('(C) MTOW', mtow)}</p><p>${b('MLW', Math.round(o.wt.mlw))}+${b('Trip Fuel', Math.round(u.trip))}=${b('B', B1)}<i></i>${b('(D) PERF. MTOW', perf)}=${b('LOWEST of A,B,C,D', Math.min(A, B1, mtow, perf))}</p><p>${b('DOW', dow)}+${b('TAKE OFF FUEL', Math.round(u.tkof))}=${b('OPERATING WEIGHT', Math.round(dow + u.tkof))}</p></div><div class="nb">Landing minima are standard planning values (ILS CAT I 200 ft / 800 m, other approaches 500 ft / 1600 m), not chart minima: check the approach chart. ETOPS adds 400 ft / 1600 m, or 200 ft / 800 m with ILS on two separate runways. CHECK = no TAF for the whole window, or a NOTAM about a runway or approach.${pt ? '' : ' (D) is the structural limit: no runway analysis in this plan.'}</div></div>`)];
}

// ---- last pages: released load sheet, take-off and landing data card (user, 2026-12-26) ----
// Only what is finished: the load sheet when it is signed, a card when its performance is computed. The rest is named above the pages (miss).
// The performance pages prepare their inputs on the flight and look at `page`, so they get a copy of the flight here.
function bpEnd(f) {
  const out = [], miss = [], warn = [], s = f.ls?.sign;
  if (s) { const t = lsText(f, lsCalc(f)), n = t.split('\n').length; out.push(bpSheet('bpl2', 'LOAD SHEET', f, `<div class="ll">${LOGO()}</div><pre style="font-size:${Math.min(15.5, 975 / n / 1.18).toFixed(2)}px">${esc(t)}</pre><p>RELEASED BY ${esc(s.name.toUpperCase())}, ${dmy(s.at)} ${hm(s.at)} UTC</p>`, s.at)); } else miss.push('load sheet (not released yet)');
  const g = JSON.parse(JSON.stringify(f)), was = page, cards = [];
  for (const [pg, name] of [['takeoff', 'take-off data card'], ['landing', 'landing data card']]) try {
    page = pg; const [prep, n] = isA330(g) ? pg === 'landing' ? [lkState, A3L] : [tkState, A3T] : isB777(g) ? pg === 'landing' ? [l7State, { data: l7Data, svg: c7Land, note: l7Note }] : [o7State, { data: c7Data, svg: c7Take, note: c7Note }] : pg === 'landing' ? [ldState, { data: ldCard, svg: ldSvg, note: ldNote }] : [opState, { data: cardData, svg: cardSvg, note: cardNote }];
    prep(g); const d = n.data(g); if (!d.R && !d.hand) { miss.push(`${name} (not computed yet)`); continue; }
    const w = n.note(d).replace(/<[^>]+>/g, ''); if (w) warn.push(w); cards.push([n.svg(d) + (w ? `<p>${w}</p>` : ''), d.R?.at]);
  } catch (e) { console.error(e); miss.push(name); } finally { page = was; }
  if (isA330(f) && cards.length) out.push(bpSheet('bpd', 'DATA CARD', f, `<div class="dd">${cards.map(c => c[0]).join('')}</div>`, Math.max(...cards.map(c => c[1] || 0)))); else for (const [h, at] of cards) out.push(bpSheet('bpd', 'DATA CARD', f, `<div class="dd">${h}</div>`, at));
  return { out, miss, warn };
}

// ---- the package ----
function bpBuild(f) {
  const st = bpStations(f), C = bpCharts(f); BP.maps = []; BP.way = bpRoute(f); const gone = Date.now(), run = sigRun(C.a.at(-1).v)?.r || gone;
  const chart = c => bpSheet('ls bpg', 'WEATHER GRAPHIC', f, bpMapHtml(c, BPW, BPH), c.v ? run : 0), g = [...['wind', 'temp', 'isa'].map(k => bpProfile(f, k)).filter(Boolean).map(h => bpSheet('ls bpg', 'WEATHER GRAPHIC', f, h)), ...C.a.map(chart), ...C.b.map(l => bpSheet('bpu', 'WEATHER GRAPHIC', f, l.map(c => bpMapHtml(c, 730, 240)).join(''), run)), ...C.c.map(chart)];
  const cut = g.findIndex(s => s.cls === 'bpu'), all = [...bpText(f, st), ...bpNotam(f, st), ...bpWx(f, st), ...g.slice(0, cut < 0 ? g.length : cut), ...bpEtops(f, st), ...(cut < 0 ? [] : g.slice(cut)), ...bpEnd(f).out], n = {}, i = {}, id = bpId(f); all.forEach(s => { n[s.title] = (n[s.title] || 0) + 1; });
  const ofp = all.findLastIndex(s => s.title === 'BRIEFING TEXT'); // the OFP follows the briefing text (user, 2026-12-26)
  return all.map((s, x) => `<section class="paper ${s.cls}" id="bp-${s.title.split(' ')[0].toLowerCase()}-${i[s.title] = (i[s.title] || 0) + 1}"><div class="ph">${s.title} ${esc(id)} PAGE ${i[s.title]} OF ${n[s.title]}</div>${s.body}<div class="pf l">FLIGHT SIMULATION ONLY</div><div class="pf">${bpUp(s.up)}</div></section>${x === ofp ? ofpSecs(f) : ''}`).join('');
}
const bpKey = f => [f.id, f.o.gen, f.reg, f.std, f.callsign, f.o.release, amlPages(f.reg, 'hil', 'review', 'shop').map(p => p.id + p.st + (p.act?.text || '').length).join(), bpTimes(f).map(v => WX.sig[v]?.run || 0).join(), bpEnd(f).out.map(s => s.body).join(), ofpPages(f).flat().join()].join('|');
function bpMount(f) {
  const box = $('#bpk'); if (!box) return; const key = bpKey(f); zmSet();
  if (BP.key === key && BP.node) { if (BP.node.parentNode !== box) box.replaceChildren(BP.node); } else { const d = document.createElement('div'); const old = BP.fid === f.id + f.o.gen ? BP.maps.map((c, i) => [c.k + c.lv + c.v + c.w, c, BP.node?.querySelector(`.bpm[data-i="${i}"]`)]) : []; d.innerHTML = bpBuild(f); d.querySelectorAll('.bpm').forEach((e, i) => { const c = BP.maps[i], q = old.find(x => x[2] && x[0] === c.k + c.lv + c.v + c.w); if (q) { BP.maps[i] = q[1]; q[2].dataset.i = i; e.replaceWith(q[2]); } }); BP.fid = f.id + f.o.gen; BP.node = d; BP.key = key; box.replaceChildren(d); }
  box.style.minHeight = ''; BP.h = box.offsetHeight; bpPaintAll();
}
act.bpGo = e => { const t = document.getElementById('bp-' + e.dataset.k + '-1'); if (t) $('#main').scrollTop += t.getBoundingClientRect().top - $('.frz').getBoundingClientRect().bottom - 10; else toast('Not in this package'); };
function pdfAs(f, k) { const t = document.title; document.title = `IJV-Simbrief-${bpId(f)}-${k}`; window.print(); document.title = t; } // the window title is the file name of the PDF (user, 2026-12-26)
act.bpPrint = async () => { if (BP.wait) return; BP.wait = true; bpInfo(); const end = Date.now() + 25e3; while (bpPending() && Date.now() < end) await new Promise(r => setTimeout(r, 250)); BP.wait = false; bpInfo(); if (!$('#bpk')) return; pdfAs(F(), 'BP'); };
act.ofpPrint = () => pdfAs(F(), 'OFP');
function bpPage(f) {
  queueMicrotask(() => bpMount(f)); const E = etopsOf(f), X = bpEnd(f), has = t => X.out.some(s => s.title === t), b = (k, t) => `<button class="btn s" data-a="bpGo" data-k="${k}">${t}</button>`;
  return `${zmBar()}<div class="wrap np bpb"><div class="row">${b('briefing', 'Briefing Text')}${b('ofp', 'Flight Plan')}${b('notam', 'NOTAM')}${b('weather', 'METAR / TAF')}${E && !etpOnly(f) && E.alts.length ? b('etops', 'ETOPS Checklist') : ''}${has('LOAD SHEET') ? b('load', 'Load Sheet') : ''}${has('DATA CARD') ? b('data', 'Data Cards') : ''}<button class="btn s p" data-a="bpPrint" title="Print or save as PDF">PDF</button></div><p class="mu sm" id="bpi" role="status"></p></div>${BARS}<div class="wrap np bpb">${X.miss.length ? `<div class="mu sm">Not in the package:<ol>${X.miss.map(m => `<li>${m[0].toUpperCase() + m.slice(1)}</li>`).join('')}</ol></div>` : ''}${X.warn.map(w => `<div class="note x">${w}</div>`).join('')}</div><div class="${zmCls()}" id="bpk" style="${zmVars()};min-height:${BP.key.startsWith(f.id + '|') ? BP.h : 0}px"></div>`;
}
