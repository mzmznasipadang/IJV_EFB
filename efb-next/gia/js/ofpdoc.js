// OFP document in the Garuda company layout. 75 columns, Courier 11.05 pt, line pitch 12.05 pt,
// left margin 30 pt, first line 30 pt from the top (measured on a company OFP). A4 holds 66 lines.
'use strict';
const W = 75, LINES = 66, L = (s, n) => String(s).slice(0, n).padEnd(n), z = (v, n) => String(Math.max(0, Math.round(v || 0))).padStart(n, '0'), zE = v => v < 0 ? '-' + z(-v, 4) : z(v, 5), RULE = '-'.repeat(W);
const KEEP = '\u0001'; // line stays on the same page as the line before
const ctr = s => ' '.repeat(Math.max(0, Math.floor((W - s.length) / 2))) + s;
const hh = s => dur(s), hhmm = s => dur(s).replace(':', '');
const pos = (la, lo) => { const f = (v, d, a, b) => { const x = Math.abs(v); let D = Math.floor(x), m = (x - D) * 60; if (m >= 59.95) { D++; m = 0; } return (v < 0 ? b : a) + String(D).padStart(d, '0') + m.toFixed(1).padStart(4, '0'); }; return f(la, 2, 'N', 'S') + f(lo, 3, 'E', 'W'); };
const zt = ms => hm(ms).replace(':', '') + 'Z';
function wrapT(s, w = W, ind = '', first = ind) { // ind: indent of continuation lines
  const out = []; let c = null, max = 0;
  String(s).split(/\r?\n/).forEach(l => {
    c = first; let used = false;
    l.trim().split(/\s+/).forEach(x => { if (used && c.length + 1 + x.length > w) { out.push(c); c = ind; used = false; } while (c.length + x.length > w) { max = w - c.length; out.push(c + x.slice(0, max)); x = x.slice(max); c = ind; } c += (used ? ' ' : '') + x; used = true; });
    if (c.trim()) out.push(c);
  }); return out;
}
const NAVHEAD = ['ETO TIM   AWY     WPT/FRQ      TTK   DIS  TAS  FLV   TD /TP   FBO    PFRM', 'ATO TIM      COORD             MTK   TTL  G/S  GMA   WIND     ABO    AFRM'].map((l, i) => (i ? KEEP : '') + l);
// What the pilot has entered in the EFB, written on the OFP in blue as by hand (user, 2026-12-26, after a photo of a paper OFP). The entries stand behind PEN at the end of
// a line as column~text; S~n and E~n are the first and the last line of a direct to waypoint n. ofpSecs draws them
const PEN = '\u0002', pen = (l, ...m) => { m = m.filter(x => x[1] !== '' && x[1] != null); return m.length ? l + PEN + m.map(x => x.join('~')).join(';') : l; };
const penFill = (l, ...v) => { const m = []; l = l.replace(/\.\. \.\./g, (d, i) => { const x = v.shift(); if (!x) return d; m.push([i, String(x).padStart(5)]); return '     '; }); return pen(l, ...m); }; // on the dotted lines
function penLog(f) { // estimate = airborne or the last ATA before it plus the leg times; fuel used = fuel off blocks minus AFOB
  const out = num(f.fuel.out) || fuelOf(f).block; let t0 = f.t.off || 0;
  return f.o.wps.map((w, i) => { const l = f.log[i] || {}, eto = t0 ? t0 + w.ttot * 1000 : 0, fob = (l.afob ?? '') === '' ? null : num(l.afob); if (l.ata) t0 = l.ata - w.ttot * 1000; const t = ms => ms ? hm(ms).replace(':', '') : '';
    return { eto: t(eto), ato: t(l.ata), used: fob == null ? '' : String(Math.round(out - fob)).padStart(5), fob: fob == null ? '' : String(Math.round(fob)).padStart(6), dif: (d => fob == null || !d ? '' : (d > 0 ? '+' : '-') + Math.abs(d))(Math.round(num(fob) - w.rem)), to: f.o.wps.flatMap((_, k) => dctOf(f, k) === i ? [['S', k]] : []), end: dctOf(f, i) == null ? [] : [['E', i]] }; });
}
const dctOf = (f, i) => { const j = f.log[i]?.dct; return j == null || j === '' || +j > i - 2 ? null : +j; }; // direct to waypoint i from waypoint j
function penArrows(p, open) { // arrows of directs on one page; a direct can go over several pages
  const y = n => (n * 12.05).toFixed(1), s = new Map(open), out = []; for (const k of open.keys()) s.set(k, -.6);
  const add = (k, a, b, end) => out.push(`<svg class="pena" style="top:${y(a)}pt;height:${y(b - a)}pt" viewBox="0 0 20 ${y(b - a)}" aria-hidden="true"><path d="M10 0V${y(b - a)}${end ? `M3 ${y(b - a - .8)}L10 ${y(b - a)}L17 ${y(b - a - .8)}` : ''}"/></svg>`);
  p.forEach((l, n) => { for (const m of (l.split(PEN)[1] || '').split(';')) { const [k, v] = m.split('~'); if (k === 'S') s.set(v, n + .2); else if (k === 'E' && s.has(v)) { add(v, s.get(v), Math.max(s.get(v) + 1, n - .4), true); s.delete(v); } } });
  open.clear(); for (const [k, a] of s) { add(k, a, p.length); open.set(k, 0); } return out.join('');
}
function navRows(wps, base, marks = [], log = []) {
  const toc = wps.findIndex(w => w.id === 'TOC'), tod = wps.findIndex(w => w.id === 'TOD');
  return wps.flatMap((w, i) => {
    const st = /^(CLB|CRZ|DSC)$/.test(w.stage) ? w.stage : toc >= 0 && i <= toc ? 'CLB' : tod >= 0 && i > tod ? 'DSC' : 'CRZ', top = w.id === 'TOC' || w.id === 'TOD' || st === 'CRZ';
    const dev = Math.round(w.dev ?? w.oat - Math.max(-56.5, 15 - 1.98 * w.fl / 10)), td = st === 'CRZ' ? `${dev < 0 ? 'M' : 'P'}${z(Math.abs(dev), 2)}/${w.trop ? z(w.trop / 1000, 2) : '..'}` : `${st}/${st}`;
    const lv = top ? z(w.fl, 3) : st, gma = w.mora ? z(w.mora / 100, 3) : '   ', wd = w.wd || w.ws ? z(w.wd, 3) + z(w.ws, 3) : '......', t0 = w.ttot - w.tleg; let k0 = 0;
    // points inside the leg: FIR boundaries and ETOPS points (entry, equal time point, exit), in order along the track
    const p = i ? wps[i - 1] : null, u0 = p ? p.used : 0, r0 = p ? p.rem : w.rem + w.used, at = (la, lo) => p && w.dist ? Math.min(1, gc(p, { lat: la, lon: lo }).d / w.dist) : 1; let s0 = 0;
    const inside = [...(w.fx || []).map(q => { const k = at(q[1], q[2]); return { n: 'FIR/' + q[0], lat: q[1], lon: q[2], k, s: k }; }),
      ...marks.filter(m => m.time > t0 && m.time <= w.ttot).map(m => ({ ...m, k: at(m.lat, m.lon), s: (m.time - t0) / w.tleg }))].sort((a, b) => a.k - b.k || a.s - b.s);
    const cross = inside.flatMap(q => { const k = Math.max(k0, q.k), s = Math.max(s0, q.s), dk = k - k0, ds = s - s0, rem = q.fob || r0 - (r0 - w.rem) * s; k0 = k; s0 = s;
      return ['', `    ${hhmm(w.tleg * ds)}  ${L(w.awy || 'DCT', 6)} ${L(q.n, 13)} ${z(w.tt, 3)}T  ${z(w.dist * dk, 3)}  ${z(w.tas, 3)}  ${lv}   ${L(td, 7)} ${z(base + u0 + r0 - rem, 5)}  ${z(rem, 6)}`, KEEP + `    ${hhmm(t0 + w.tleg * s)}    ${pos(q.lat, q.lon)}    ${z(w.mt, 3)}M  ${z(w.dt - w.dist * (1 - k), 4)} ${z(w.gs, 3)}  ${gma}   ${wd}`]; });
    const h = log[i] || { to: [], end: [], dif: '' };
    return [...cross, '', pen(`    ${hhmm(w.tleg * (1 - s0))}  ${L(w.awy || 'DCT', 6)} ${L(wptId(w.id) + (w.frq ? ' ' + w.frq : ''), 13)} ${z(w.tt, 3)}T  ${z(w.dist * (1 - k0), 3)}  ${z(w.tas, 3)}  ${top ? z(w.fl, 3) : st}   ${L(td, 7)} ${z(base + w.used, 5)}  ${z(w.rem, 6)}`, [-1, h.eto], ...h.end, ...h.to),
      pen(KEEP + `    ${hhmm(w.ttot)}    ${pos(w.lat, w.lon)}    ${z(w.mt, 3)}M  ${z(w.dt, 4)} ${z(w.gs, 3)}  ${w.mora ? z(w.mora / 100, 3) : '   '}   ${w.wd || w.ws ? z(w.wd, 3) + z(w.ws, 3) : '......'}`, [-1, h.ato], [61, h.used], [68, h.fob], [75, h.dif, h.dif[0] === '-' ? 'dn' : 'up'])];
  });
}
function windAt(wl, fl) { // forecast between two levels of the plan: [direction, speed, temperature]
  const l = [...wl].sort((a, b) => a[0] - b[0]), lo = l.filter(x => x[0] <= fl).pop(), hi = l.find(x => x[0] >= fl); if (!lo || !hi) { const e = lo || hi; return e && Math.abs(e[0] - fl) <= 30 ? e.slice(1) : null; } if (lo[0] === hi[0]) return lo.slice(1);
  const k = (fl - lo[0]) / (hi[0] - lo[0]), R = Math.PI / 180, c = q => lo[2] * q(lo[1] * R) * (1 - k) + hi[2] * q(hi[1] * R) * k, e = c(Math.sin), n = c(Math.cos), s = Math.hypot(e, n);
  return [s < 0.5 ? 0 : Math.round(Math.atan2(e, n) / R + 360) % 360 || 360, Math.round(s), Math.round(lo[3] * (1 - k) + hi[3] * k)];
}
function windTable(wps, dep) { // forecast winds per flight phase at the levels of the company OFP; the departure takes the wind of the first waypoint
  const toc = wps.findIndex(w => w.id === 'TOC'), tod = wps.findIndex(w => w.id === 'TOD'), out = [];
  const phase = i => tod >= 0 && i > tod ? 2 : i > toc ? 1 : 0;
  ['CLIMB', 'CRUISE', 'DESCENT'].forEach((name, k) => {
    const l = wps.filter((w, i) => phase(i) === k && w.wl?.length && !/^TO[CD]$/.test(w.id)); if (!l.length) return; if (!k) l.unshift({ id: dep, wl: l[0].wl });
    const lv = k === 1 ? [120, 180, 240, 300, 340, 390, 450] : [50, 100, 150, 200, 250, 300, 350];
    out.push(name, KEEP + '         ' + lv.map(x => 'FL' + z(x, 3)).join('     '), ...l.map(w => L(wptId(w.id), 7) + ' ' + lv.map(x => {
      const v = windAt(w.wl, x); return v ? `${z(v[0], 3)}${z(v[1], 3)}${v[2] < 0 ? 'M' : 'P'}${z(Math.abs(v[2]), 2)}` : '.........';
    }).join(' ')), '');
  }); return out;
}
function progs(std, gen, end) { // prognosis times from departure to arrival as day + model run + forecast hour, e.g. 231812 = 18Z run of the 23rd, +12 h
  const H = 36e5, lag = 5 * H; // a run is taken as available 5 h after its nominal time (fits two company OFPs)
  const run = Math.floor((Math.min(gen || std, std) - lag) / (6 * H)) * 6 * H, first = Math.round(std / (3 * H)) * 3 * H, d = new Date(run), n = Math.max(2, Math.min(6, Math.ceil((end - first) / (3 * H)) + 1));
  return Array.from({ length: n }, (_, i) => p2(d.getUTCDate()) + p2(d.getUTCHours()) + p2((first - run) / H + i * 3)).join(' ') + 'NWS';
}
const mach2 = s => /^\d\d$/.test(s) ? 'M' + s : s; // 78 -> M78 in a speed schedule
const wptId = s => String(s).replace(/^(\d\d)\d\d([NS])(\d{3})\d\d([EW])$/, '$1$2$3$4'); // 0600N09305E -> 06N093E
const wcT = (v, n = 3) => v == null ? '....' : (v < 0 ? 'M' : 'P') + z(Math.abs(v), n);
const pos5 = (la, lo, sp = '') => pos(la, lo).replace(/\./g, '').replace(/([EW])/, sp + '$1');
function distAt(wps, pt) { let p = null; for (const w of wps) { if (w.ttot >= pt.time) return p ? Math.min(w.dt, p.dt + gc(p, pt).d) : w.dt * (w.ttot ? pt.time / w.ttot : 0); p = w; } return p ? p.dt : 0; } // distance flown: last waypoint before the point plus the direct distance to it
// ETOPS segments. SimBrief gives the first entry and the last exit only. The points between them are where the route
// leaves or enters the circle around the nearest enroute alternate; its radius is taken from the two given points.
function etopsPoints(o) {
  if (o.etops.pts) return o.etops.pts; // printed in the company OFP
  const e = o.etops, given = [e.entry && ['-E.ENT', e.entry], e.exit && ['-E.EXT', e.exit]].filter(Boolean); if (!e.entry || !e.exit) return given;
  const R = [e.entry, e.exit].reduce((s, p) => s + gc(p, { lat: p.alat, lon: p.alon }).d / 2, 0), apt = {};
  const add = (icao, lat, lon) => { if (icao && !apt[icao]) { const q = lat || lon ? { lat, lon } : [o.from, o.to, ...o.altns].find(a => a.icao === icao) || AP[icao]; if (q) apt[icao] = { icao, lat: q.lat, lon: q.lon }; else apt[icao] = null; } };
  [e.entry, e.exit].forEach(p => add(p.icao, p.alat, p.alon)); e.alts.forEach(a => add(a.icao, a.lat, a.lon)); e.etp.forEach(p => p.apt.forEach(a => add(a.icao)));
  const A = Object.values(apt); if (A.includes(null)) return given;
  const near = p => A.reduce((b, a) => { const d = gc(p, a).d; return !b || d < b.d ? { d, a } : b; }, null), pts = []; let a = { ...o.from, ttot: 0 }, was = near(a).d > R;
  for (const w of o.wps) {
    const n = Math.max(1, Math.ceil(gc(a, w).d / 5)); let f0 = 0;
    for (let i = 1; i <= n; i++) {
      const f1 = i / n, now = near(mid(a, w, f1)).d > R;
      if (now !== was) { let x = f0, y = f1; for (let k = 0; k < 20; k++) { const m = (x + y) / 2; near(mid(a, w, m)).d > R === was ? x = m : y = m; } const p = mid(a, w, y), q = near(p).a; pts.push([now ? '-E.ENT' : '-E.EXT', { ...p, time: a.ttot + (w.ttot - a.ttot) * y, icao: q.icao, alat: q.lat, alon: q.lon }]); was = now; }
      f0 = f1;
    }
    a = w;
  }
  const l = pts.length, ok = l > 2 && l % 2 === 0 && gc(pts[0][1], e.entry).d < 15 && gc(pts[l - 1][1], e.exit).d < 15; // must agree with SimBrief at both ends
  return ok ? [given[0], ...pts.slice(1, -1), given[1]] : given;
}
const etopsMarks = o => [...etopsPoints(o).map(([n, p]) => ({ n: n + ' ------', lat: p.lat, lon: p.lon, time: p.time })), ...o.etops.etp.map((p, k) => ({ n: `-ETP${k + 1} -------`, lat: p.lat, lon: p.lon, time: p.time, fob: p.fob }))]; // rows for the navigation log
function etopsPart(o) { // validity windows, entry, exit and equal time points
  const e = o.etops, i = e.crit ? e.etp.findIndex(p => Math.abs(p.lat - e.crit.lat) < 0.01 && Math.abs(p.lon - e.crit.lon) < 0.01) : -1, pt = (n, p) => p ? [`${n} ${pos5(p.lat, p.lon)}  ${z(distAt(o.wps, p), 4)} NM ${hh(p.time)}    ${p.icao}  ${pos5(p.alat, p.alon)}`] : [];
  return [...(e.alts.length ? ['ENRT ALTN SUITABLE', ...e.alts.map(a => `${a.icao} VALIDITY WINDOW ${a.from}Z TO ${a.to}Z`), ''] : []), ...(e.entry || e.exit ? [...etopsPoints(o).flatMap(([n, p]) => pt(n, p)), ''] : []),
    ...(e.crit ? [`MOST CRITICAL FUEL SCENARIO AT : ${i >= 0 ? 'ETP' + (i + 1) : e.crit.type.toUpperCase()} FUEL DEFICIT OF ${Math.round(Math.max(0, e.crit.need - e.crit.fob))} KGS`, ''] : []),
    ...(e.etp.length ? [' '.repeat(57) + 'TIME TO', KEEP + '                   DIST        W/C    CFR   FOB    EXC   ETP/ALT', ...e.etp.flatMap((p, k) => [`ETP${k + 1}  ${p.apt.map(a => a.icao).join('/')}  ${p.apt.map(a => z(a.dist, 4)).join('/')}  ${p.apt.map(a => wcT(a.wc)).join('/')} ${z(p.need, 5)} ${z(p.fob, 6)} ${z(p.fob - p.need, 5)} ${hhmm(p.time)}/${hhmm(p.dt)}`, KEEP + `      ${pos(p.lat, p.lon).replace(/([EW])/, ' $1')}`]), ''] : [])];
}
// ETP summary with three cases side by side: engine out (1EO), engine out and depressurised (1ED), depressurised (2D).
// SimBrief gives one case per point, printed as 1ED. 1EO and 2D are estimates: the equal time point is solved again with
// another diversion speed, fuel follows the diversion time. v and ff are ratios to 1ED, taken from a company OFP.
const ETPCASE = { '1EO': { v: 0.93, ff: 0.75 }, '2D': { v: 0.9, ff: 0.88 } }, ETPCASE7 = { '1EO': { v: 1.09, ff: 1.01 }, '2D': { v: 0.99, ff: 1 } }, FAMILY = { B738: 'B737', B38M: 'B737', A339: 'A330', A333: 'A330', A332: 'A330', A320: 'A320', B77W: 'B777' };
function routeAt(o, d) { // position, time and fuel remaining at a distance along the route
  let a = { ...o.from, dt: 0, ttot: 0, rem: o.f.tkof };
  for (const w of o.wps) { if (w.dt >= d && w.dt > a.dt) { const f = Math.max(0, (d - a.dt) / (w.dt - a.dt)); return { ...mid(a, w, f), ttot: a.ttot + (w.ttot - a.ttot) * f, rem: a.rem + (w.rem - a.rem) * f }; } a = w; }
  return a;
}
function etpCases(o, p, type) {
  if (p.cs) return p.cs; // printed in the company OFP
  const d0 = distAt(o.wps, p), base = { lat: p.lat, lon: p.lon, burn: o.f.tkof - p.fob, time: p.time, dist: d0, dt: p.dt, need: p.need || p.db, fl: p.fl, apt: p.apt }, [a, b] = p.apt, h = p.dt / 3600;
  const V = a && b && h ? ((a.dist / h - a.wc) + (b.dist / h - b.wc)) / 2 : 0;
  const C = type === 'B77W' ? ETPCASE7 : ETPCASE, wt = (o.wt.zfw + p.fob) / 1000; // 777: engine-out level falls with the weight at the point
  const eoFl = type === 'B738' || type === 'B38M' ? 200 : type === 'B77W' ? Math.round(Math.max(130, Math.min(220, wt > 276 ? 150 - (wt - 276) / 3 : 150 + (276 - wt) * 2.27)) / 10) * 10 : 160;
  const est = (c, fl) => {
    if (V < 150 || V > 700) return { ...base, fl };
    const va = V * c.v + a.wc, vb = V * c.v + b.wc, da = (a.dist + b.dist) * va / (va + vb), dt = da / va * 3600, s = da - a.dist, x = routeAt(o, d0), y = routeAt(o, d0 + s);
    return { lat: p.lat + y.lat - x.lat, lon: p.lon + y.lon - x.lon, burn: base.burn + x.rem - y.rem, time: p.time + y.ttot - x.ttot, dist: d0 + s, dt, need: base.need * dt / p.dt * c.ff, fl, apt: [{ ...a, dist: da }, { ...b, dist: b.dist - s }] };
  };
  return [['1EO', est(C['1EO'], eoFl)], [type === 'B738' || type === 'B38M' ? '1ED' : '1ED ' + (FAMILY[type] || type), base], ['2D', est(C['2D'], p.fl)]];
}
// Validity windows as in the company OFP (rule checked on an A330 and a 777 OFP): from 1 h before the earliest to 1 h after
// the latest arrival over the three diversion cases, for every equal time point that uses the aerodrome. Times run from the
// planned take-off. The departure aerodrome is valid from the ETD, another first alternate from the ETOPS entry point.
function etopsWindows(f, e) {
  if (e.given) return e.alts; // printed in the company OFP
  const o = f.o, off = f.std + (o.taxi || 0) * 1000, H = 36e5, P = e.etp.filter(p => p.dt > 0 && p.apt.length > 1); if (!P.length) return e.alts;
  const C = P.map(p => etpCases(o, p, f.type).map(c => c[1]));
  return e.alts.map(a => {
    const k = P.map((p, i) => p.apt.some(q => q.icao === a.icao) ? i : -1).filter(i => i >= 0); if (!k.length) return a;
    const t = k.flatMap(i => C[i].map(c => c.time + c.dt)); let from = off + Math.min(...t) * 1000 - H;
    if (a.icao === o.from.icao) from = f.std;
    else if (k[0] === 0 && P[0].apt[0].icao === a.icao && e.entry && a.lat) from = Math.max(f.std, off - H + (e.entry.time + Math.min(...C[0].map(c => gc(e.entry, a).d / (c.apt[0].dist / c.dt)))) * 1000);
    return { ...a, from: hm(from), to: hm(off + Math.max(...t) * 1000 + H) };
  });
}
function etpDetail(o, type) {
  const ends = '- '.repeat(24) + '  ' + '- '.repeat(13).trim(), line = '- '.repeat(33).trim(), dot = s => hh(s).replace(':', '.'), n = o.etops.etp.length;
  const col = ([name, c]) => { const two = f => c.apt.map(a => String(f(a)).padEnd(8)).join(''); return [name, `ETP ${pos5(c.lat, c.lon, ' ')}`, `TO ETP BURN ${z(c.burn, 6)}`, `       TIME  ${dot(c.time)}`, `       DIST   ${z(c.dist, 4)}`, '', '       ETP AIRPORTS', '       ' + two(a => a.icao), 'TIME   ' + two(() => dot(c.dt)), 'RQFUEL ' + two(() => z(c.need, 6)), 'FL     ' + two(() => z(c.fl, 3)), 'DIST   ' + two(a => z(a.dist, 4)), 'WIND   ' + two(a => wcT(Math.round(a.wc), 2))]; };
  return n ? [ends, ...o.etops.etp.flatMap((p, k) => { const c = etpCases(o, p, type).map(col), rows = c[0].map((_, r) => c.map(x => x[r].slice(0, 22).padEnd(23)).join('').trimEnd()); return [...(k ? ['', ...rows] : rows).map((x, r) => k && r === 1 ? x : KEEP + x), KEEP, KEEP + (k === n - 1 ? ends : line)]; }), '', '', '', ''] : [];
}
// Endurance: fuel required, with discretionary fuel at the end
const planEnd = f => { const t = f.o.ft, req = f.o.ete + t.cont + t.res + t.altn + t.hold + t.add, dt = t.disc === undefined ? planFuel(f.o).dsc / typeOf(f).ff * 3600 : t.disc; return { req, dt, tk: req + (t.tank || 0) + dt }; };
// ICAO flight plan of the import with the call sign, time, date and aircraft that the pilot has changed in the EFB
// Route without SID and STAR: only they stand first or last with a number in the name (EGUKO1A)
const noProc = r => { const l = String(r || '').trim().split(/\s+/), p = x => /^[A-Z]{2,6}\d[A-Z]?(\.\w+)?$/.test(x || ''); if (l[0] === 'DCT') l.shift(); if (p(l[0])) l.shift(); if (l.at(-1) === 'DCT') l.pop(); if (p(l.at(-1))) l.pop(); return l.join(' ') || 'DCT'; };
function fplSrc(f) {
  let s = f.o.fpl.replace(/\bPBN\/\s*PBN\/?/, 'PBN/'); const min = Math.round((f.std - f.o.std) / 6e4), reg = f.reg.replace(/[^A-Z0-9]/g, ''), d = new Date(f.std), old = s.match(/\bREG\/(\w+)/)?.[1];
  const E = etopsOf(f); if (E?.own && E.alts.length) { // our enroute alternates in item 18, before the remarks
    const r = 'RALT/' + E.alts.map(a => a.icao).filter(i => i !== f.o.from.icao && i !== f.o.to.icao).join(' '), old = /\bRALT\/(?:\s*\b[A-Z]{4}\b(?!\/))+/; if (r.length > 5) s = old.test(s) ? s.replace(old, r) : /\bRMK\//.test(s) ? s.replace(/\bRMK\//, r + ' RMK/') : s.replace(/\s*\)\s*$/, ' ' + r + ')');
  }
  if (!etopsOn(f) && f.o.src !== 'OFP PDF') s = s.replace(/\s+RALT\/(?:\s*\b[A-Z]{4}\b(?!\/))+/g, '').replace(/\b(?:ETOPS|EDTO)[\s\/-]*\d{2,3}\b\s*/g, '');
  if (/^[A-Z0-9]{2,7}$/.test(f.callsign)) s = s.replace(/^(\s*\(FPL-)\w+/, '$1' + f.callsign);
  if (min) s = s.replace(/(-[A-Z]{4})(\d\d)(\d\d)(?=\s*-[NKM]\d)/, (_, a, h, m) => a + hhmm((((+h * 60 + +m + min) % 1440 + 1440) % 1440) * 60)).replace(/\bDOF\/\d{6}/, 'DOF/' + iso(d).slice(2).replace(/-/g, ''));
  s = s.replace(/(-[NKM]\d{3,4}(?:[FASM]\d{3,4}|VFR)\s+)([^-]+?)(\s*-[A-Z]{4}\d{4})/, (_, a, r, b) => a + noProc(r) + b); // no SID and STAR in the ATC flight plan (user, 2026-12-27)
  const gov = govOf(f.reg, f.callsign), leg = f.o.from.icao + f.o.to.icao, way = ' ' + f.o.route + ' '; // PK-GRD (user, 2026-12-27)
  if (gov === '1' && !/\bSTS\/[^/]*\bHEAD\b/.test(s)) s = /\bSTS\//.test(s) ? s.replace(/\bSTS\//, 'STS/HEAD ') : s.replace(/-(?=(?:PBN|NAV|COM|DAT|SUR|DEP|DEST|DOF|REG)\/)/, '-STS/HEAD ');
  const own = gov === '3791' && (leg === 'WIIIWIHH' && / RUNOV .*DKI .*BIBUM /.test(way) ? 'N0352F070 RUNOV DCT DKI DCT BIBUM' : leg === 'WIHHWIII' && / DKI W26 BUNIK /.test(way) ? 'N0352F060 DCT DKI W26 BUNIK' : ''); if (own) s = s.replace(/-[NKM]\d{3,4}(?:[FASM]\d{3,4}|VFR)\s+[^-]+?(\s*-[A-Z]{4}\d{4})/, (_, b) => '-' + own + b);
  if (old && reg && old !== reg) { const a = acFind(f.reg), code = x => String(x || '').replace(/[^A-Z0-9]/g, ''); s = s.replace(/\bREG\/\w+/, 'REG/' + reg); for (const [k, v] of [['SEL', code(a?.selcal)], ['CODE', code(a?.hex)]]) s = s.replace(new RegExp(`\\s*\\b${k}/\\w+`), v ? ` ${k}/${v}` : ''); }
  return s;
}
// ATC flight plan as filed by the company: without RVR/, RMK/TCAS and the names of SID and STAR, with item 19, lines wrapped again
const FPL19 = { A320: 'J/L D/4 220 GREY A/WHITE RED GREEN AND BLUE', A345: 'J/LF A/RED WHITE', B738: 'J/LFU D/4 224 YELLOW A/BLUE WHITE', B38M: 'J/LFU A/BLUE WHITE', A339: 'J/LF D/8 470 GREY A/WHITE', A333: 'J/LF D/8 470 GREY A/WHITE', A332: 'J/LF D/6 370 GREY A/BLUE WHITE', B77W: 'J/LF D/8 502 GREY A/BLUE WHITE' };
function fplLines(s, type, endur, cap) {
  if (FPL19[type] && !/\bE\/\d{4}/.test(s) && endur) s = s.replace(/\s*\)\s*$/, ` E/${hhmm(endur)} P/TBN R/UVE S/M ${FPL19[type]}${cap ? ' C/' + cap : ''})`);
  if (!/\bORGN\//.test(s)) s = s.replace(/(\bOPR\/GIA)\b/, '$1 ORGN/WIIIGIAX');
  const items = []; s.trim().split(/\r?\n/).forEach(l => { l = l.trim(); if (!l) return; if (!items.length || /^[-(]/.test(l)) items.push(l); else items[items.length - 1] += ' ' + l; });
  const proc = '[A-Z]{2,5}\\d[A-Z]', cut = x => /^-[NKM]\d{3,4}[FASM]\d{3,4} /.test(x) ? x.replace(new RegExp(`^(\\S+) ${proc} (?=\\S)`), '$1 ').replace(new RegExp(` ${proc}$`), '') : x;
  const parts = x => /^-(PBN|NAV|DOF|REG|STS|COM|SUR)\//.test(x) ? x.split(/ (?=(?:EET|SEL|E)\/)/) : [x];
  return items.flatMap(x => parts(cut(x)).flatMap((q, i) => wrapT(q.replace(/\s*\bRVR\/\d+/g, '').replace(/\bRMK\/TCAS(\s+EQUIPPED)?(?=[\s)]|$)\s*/g, 'RMK/').replace(/\s*\bRMK\/(?=\s*(?:[A-Z]{1,4}\/|\)|$))/g, ' ').replace(/ +(?=\)|$)/g, '').replace(/ {2,}/g, ' ').trim(), 68, ' ', i ? ' ' : '')));
}

function ofpSections(f) {
  if (isPas(f)) return pasOfp(f); // pas.js
  const o = f.o, u = planFuel(o), t = o.ft, a = o.altns, T = typeOf(f), sg = f.sign, fuelReq = picExtra(f) || num(f.fuel.req) ? num(f.fuel.req) : 0, sb = o.src !== 'Estimate';
  const E = etopsOf(f), oe = E ? { ...o, etops: E } : o, plan = o.rid ? o.rid.slice(-5) : o.src.toUpperCase(), end = o.eta ? o.eta + f.std - o.std : f.std + (o.taxi + o.ete) * 1000, dd = new Date(f.std), d6 = `${p2(dd.getUTCDate())}/${p2(dd.getUTCMonth() + 1)}/${String(dd.getUTCFullYear()).slice(2)}`;
  const id = p => `${p.iata || '...'}/${p.icao}`, wx = p => p.metar || p.taf ? 'CHECKED' : '.......', cap = (sg?.name || cptOf(f) || '').toUpperCase(), dx = crewOf(f).dx, dots = '......................';
  const signed = sg ? `SIGNED IN EFB ${dmy(sg.at)} ${zt(sg.at)}` : dots, foo = `FOO.  ${dx.name.toUpperCase()} - ${dx.id}`, ciP = (o.prof?.[1] || '').match(/^CI\s*(\d*)/i), crz = ciP ? 'CI' + z(num(ciP[1] || o.ci), 3) : o.mach ? 'M' + String(o.mach).replace(/^0?\./, '') : o.ci ? 'CI' + o.ci : '...';
  const etops = etopsOn(f) ? 'YES' : 'NO', emin = E?.rule || fplEtops(o.fpl) || (T.etops > 60 ? T.etops : '...'), why = (f.fuel.why || '....................').toUpperCase(), pax = ['adl', 'chd', 'inf'].map(k => num(f.ls[k]));
  const wt = (n, v, tm, m, w, x) => `    ${n}   ${z(v, 6)}   KGS ${hh(tm)}` + (m ? `          ${m}   ${z(w, 6)}   MAX ${z(x, 6)}` : '');
  const release = [RULE, ' '.repeat(29) + 'DISPATCH RELEASE', RULE, `VALID U/I ${zt(f.std + 216e5)}`, `REF PLAN ${plan} / REV NBR ${o.release}`, `${f.callsign}   ${dmy(f.std)} ETD ${zt(f.std)}  ETA ${zt(end)} / FT ${hhmm(o.blk || (end - f.std) / 1000)} IFR ${f.reg}`, '',
    `1.  POD/POA : ${o.from.icao}/${o.to.icao}`, '', '2.  INITIAL DESTINATION (FOR PLANNED RE-DISPATCH AS APPLICABLE):', '',
    '3.  WX', `    ORG ${id(o.from)}  ${L(wx(o.from), 20)}${a[0] ? `AL1 ${id(a[0])}  ${wx(a[0])}` : ''}`, `    DES ${id(o.to)}  ${L(wx(o.to), 20)}${a[1] ? `AL2 ${id(a[1])}  ${wx(a[1])}` : ''}`, '',
    '4.  NOTAM AND/OR AERONAUTICAL INFORMATION', `    ${sb ? 'ALL NOTAMS SIGNIFICANT TO FLIGHT ARE CONSIDERED' : 'NO NOTAMS IN THIS PLAN - PILOT TO CHECK'}`, '',
    '5.  LOAD', ...(govOf(f.reg, f.callsign) ? ['    EST PAX', '    EST CGO', `    EST PLD ${Math.round(o.payload)} KGS`] : [`    EST PAX ADL${z(pax[0], 3)}/CHD${z(pax[1], 3)}/INF${z(pax[2], 3)}          TOTAL : ${pax[0] + pax[1] + pax[2]}`, `    EST CGO${o.cargo ? ` ${Math.round(o.cargo)} KGS` : ''}`, `    EST PLD ${z(o.payload, 5)} KGS`]), '',
    '6.  FLIGHT PLAN DATA', wt('TRP', u.trip, o.ete, 'EZF', o.wt.zfw, o.wt.mzfw), wt('RES', u.cont, t.cont, 'ELW', o.wt.zfw + u.land, o.wt.mlw), wt('ALT', u.altn, t.altn, 'ETW', o.wt.zfw + u.tkof, o.wt.mtow), wt('BLK', u.block, t.end), '',
    etops === 'NO' ? '7.  ETOPS FLIGHT:  NO' : `7.  ETOPS FLIGHT:  ${etops}     ETOPS DIVERSION TIME: ${emin} MIN`, '', `8.  ENROUTE / ETOPS ALTERNATE: ${(E?.alts?.length ? E.alts.map(a => a.icao) : etopsOf(f)?.own ? [...new Set(E.etp.flatMap(p => p.apt.map(a => a.icao)))] : o.etops?.alts?.length ? o.etops.alts.map(a => a.icao) : o.era || []).join(' ') || '......'}`.slice(0, W), '', '9.  TAKE OFF ALTERNATE (IF REQUIRED) : ......', '', `10. DESTINATION ALTERNATE: 1. ${a[0]?.icao || '....'}   2. ${a[1]?.icao || '....'}`, '',
    `11. FUEL REQ AFTER BRIEF: ${fuelReq ? z(fuelReq, 6) : '.............'}  KGS`, '', `    REASON FOR DISCRETIONARY FUEL :${why}`.slice(0, W), '', '12. NOTOC  / (DGR):', '', ...wrapT('13. REMARKS: ' + (o.rmk || '').toUpperCase(), W, '    ', ''), '', '',
    'I HEREBY RELEASE THIS FLIGHT IN FULL COMPLIANCE WITH CIVIL AVIATION SAFETY', 'REGULATIONS AND OPERATION MANUAL PART A (OM-A)', `    DISPATCHED BY               :  ${foo}`, '',
    'I HEREBY PREPARE AND ARRANGE THIS FLIGHT DISPATCH RELEASE ACCORDING TO THE', 'INSTRUCTION AND DATA PROVIDED BY PT. GARUDA INDONESIA (PERSERO) TBK.', '', '    NAME / ID                   : .................. / ........', '', `${' '.repeat(35)}SIGN ${dots}`, '', '',
    'I HEREBY ACCEPT THIS FLIGHT DISPATCH RELEASE WITH FULL ACKNOWLEDGEMENT.', `    PILOT IN COMMAND            :  ${cap ? 'CAPT. ' + cap : dots}`, '', `${' '.repeat(35)}SIGN ${signed}`];

  // The company OFP gives the highest level of the profile in the summary and the mean cruise TAS over the route
  const top = Math.max(o.fl, ...o.wps.map(w => w.fl)), cr = o.wps.filter(w => w.tas && w.fl >= 250 && (w.stage ? w.stage === 'CRZ' : 1) && w.id !== 'TOC').reduce((s, w) => { const h = w.dist / (w.gs || w.tas); return [s[0] + h, s[1] + h * w.tas]; }, [0, 0]), atas = cr[0] ? cr[1] / cr[0] : o.tas;
  const ut = ms => ms ? hm(ms).replace(':', '') : '', fl = (v, s, n) => `${z(v, 6)}       .. ..     ${s == null ? '     ' : hh(s)}    ${n}`, { req, dt, tk } = planEnd(f), est = z(u.trip / Math.max(1, o.wt.tow) * 950, 4), corr = [0, 1].map(i => o.corr?.[i] == null ? est : z(o.corr[i], 4));
  const sumRow = (c, burn, tm, level) => `${L(c, 12)}${z(o.wt.zfw + u.tkof, 6)}   ${z(burn, 6)}      ${hh(tm)}     ${z(level, 3)}`, eet = o.fpl?.match(/EET\/((?:[A-Z]{4}\d{4}\s*)+)/);
  const firs = eet ? eet[1].trim().split(/\s+/).map(x => x.slice(0, 4) + '/' + x.slice(4)) : []; if (!eet) o.wps.forEach((w, i) => { if (w.fir && i && w.fir !== o.wps[i - 1].fir) firs.push(`${w.fir}/${hhmm(w.ttot)}`); });
  const wc = `${o.wc >= 0 ? 'P' : 'M'}${z(Math.abs(o.wc), 3)}`, cont = o.fpl ? fplLines(fplSrc(f), f.type, tk, cap) : ['ICAO FLIGHT PLAN NOT AVAILABLE IN THIS PLAN'];
  const cfp = [RULE, ' '.repeat(24) + 'COMPUTERIZED FLIGHT PLAN', RULE, `${L(`PLAN ${plan} / REV NUM ${o.release}`, 29)}${o.from.icao} TO ${o.to.icao}  ${f.type}  ${crz}${sb ? '/F' : ''}  IFR  ${d6}`, ...(sb ? [`NONSTOP COMPUTED ${hm(o.gen).replace(':', '')} ETD ${zt(f.std)} PROGS ${progs(f.std, o.gen, end)} ${f.reg}    KGS`] : [`NONSTOP COMPUTED ${hm(o.gen).replace(':', '')} ETD ${zt(f.std)} ${f.reg}    KGS`]), '', 'GARUDA INDONESIA CFP', '',
    ...(o.prof ? [`SPD SKD   CLB-${o.prof[0].split('/').map(mach2).join('/')}  CRZ-${crz}   DSC-${o.prof[2].split('/').map(mach2).join('/')}`, ''] : []), ...(etops === 'YES' ? [`ETOPS FLTPLN ${emin} MINUTES`, ''] : []),
    'FUEL         CORR      ENDUR', '', fl(u.trip, o.ete, o.perf ? `TRIPF INCL ${o.perf > 0 ? '+' : ''}${o.perf.toFixed(1)}PCT ${o.perf > 0 ? 'HIGH' : 'LOW'} CONS` : 'TRIPF'), fl(u.cont, t.cont, 'CONTINGENCY/RR'), fl(u.res, t.res, 'FINAL RESERVE FUEL'), fl(u.altn, t.altn, `ALTN ${a[0]?.icao || 'NONE'}`), fl(u.hold, t.hold, 'EXTRA HOLDING FUEL'), fl(u.add, t.add, 'ADDITIONAL FUEL'), fl(u.req, req, 'REQ'), fl(u.tank || 0, t.tank || 0, 'TANKERING'), fl(u.dsc, dt, 'DISCRETIONARY FUEL'), fl(u.tkof, tk, 'TKOF'), fl(u.taxi, null, 'TAXI'), penFill(fl(u.block, tk, 'BLOCK  FUEL REM .. ..'), '', num(f.fuel.in) || ''), '',
    penFill('                ARR  .. ..     TDN   .. ..', ut(f.t.in), ut(f.t.on)), penFill('                DEP  .. ..     A/B   .. ..', ut(f.t.out), ut(f.t.off)), penFill('                FLT  .. ..     AIR   .. ..', f.t.in > f.t.out && f.t.out ? hhmm((f.t.in - f.t.out) / 1000) : '', f.t.on > f.t.off && f.t.off ? hhmm((f.t.on - f.t.off) / 1000) : ''), '', '',
    `FBURN ADJUSTMENT FOR 1000KGS INCR/DECR IN TOW ${corr[0]}KGS/${corr[1]}KGS`, '', 'FL SUMMARIES', 'CRZ          TOW      TRF         TIM      FL', sumRow(crz, u.trip, o.ete, top), ...[1, 2].filter(i => o.lvls?.[i]).map(i => sumRow(crz, o.lvls[i].burn, o.lvls[i].time, top + o.lvls[i].fl - o.fl)), '',
    `FLT NBR ${f.callsign}   DTE ${d6}`, '', ' EZF       PLD        ELW       ETW     CRZ', `${z(o.wt.zfw, 6)}    ${z(o.payload, 6)}     ${z(o.wt.zfw + u.land, 6)}    ${z(o.wt.zfw + u.tkof, 6)}   ${crz}`, '', ...(sb ? [] : ['ESTIMATE WITHOUT WIND - NOT A SIMBRIEF OFP', '']),
    ...(E ? etopsPart(oe) : []),
    ...NAVHEAD, KEEP, KEEP + `${L('        ' + o.from.icao, 61)}${z(u.taxi, 5)}  ${z(u.tkof, 6)}`, KEEP + `        ELEV ${zE(o.from.elev)} FT`, KEEP + `        ${pos(o.from.lat, o.from.lon)}`, ...navRows(o.wps, u.taxi, E ? etopsMarks(oe) : [], penLog(f)), KEEP + `        ELEV ${zE(o.to.elev)} FT`, '', '',
    ...(firs.length ? [...Array.from({ length: Math.ceil(firs.length / 5) }, (_, i) => 'FIRS  ' + firs.slice(i * 5, i * 5 + 5).join('  ')), ''] : []), ...(sb ? ['TRACK USED = ' + trackOf(f), ''] : []), `G/C DIST ${o.from.icao}/${o.to.icao}  ${z(o.gc, 4)} NM`, '', `ROUTE DIST ${z(o.dist, 4)}NM`, '', `MAX FL / AVG.TAS  ${z(top, 3)} / ${z(atas, 3)}`, '', `AVG COMP ${wc}`, '',
    ...(a.length ? ['         GMA  DIST  TTK  W/C   FL   TIME   FUEL BOF', ...a.flatMap(x => [`${L(x.icao, 9)}     ${z(x.dist, 4)}  ${z(x.ttk ?? gc(o.to, x).t, 3)}  ${wcT(x.wc)}  ${x.fl ? z(x.fl, 3) : '...'}  ${hh(x.time).replace(':', '.')}  ${z(x.burn, 6)}`, ...wrapT(`${o.to.icao} ${x.route || 'DCT'} ${x.icao}`, W, '         ').map(l => KEEP + l)]), '', ''] : []),
    ...(a[0]?.wps.length ? [' '.repeat(29) + 'ALTERNATE DATA', KEEP, KEEP + NAVHEAD[0], NAVHEAD[1], KEEP, ...navRows(a[0].wps, 0).map((x, i) => i < 2 ? KEEP + x : x), KEEP + `        ELEV ${zE(a[0].elev)} FT`, ''] : []),
    ...windTable(o.wps, o.from.icao),
    'I CERTIFY THAT HAVE SATISFIED MYSELF THAT ALL FACTORS WHICH FORM THE BASIS OF', KEEP + 'FLIGHT PREPARATION ARE IN ACCORDANCE WITH THE PERTINENT REGULATIONS LAID DOWN', KEEP + `BY THE INDONESIAN CIVIL AVIATION${cap ? ', CAPTAIN ' + cap : ''}`, '', `PIC            : ${cap ? 'CAPTAIN ' + cap : dots}`, '', `SIGN           : ${sg ? signed : '.. .. .. .. .. ..'}`, '', `PREPARED BY    : ${foo}`, '', 'CAPTAINS SIGNATURE FOR COMPLETION OF JOURNAL AFTER FLIGHT', '', ' '.repeat(39) + '.. .. .. .. ..', '', ...cont, '', ...(E ? etpDetail(oe, f.type) : []), 'END OF NAVTECH DATAPLAN', KEEP + `REQUEST NO. ${plan} / REV NBR ${o.release}`];
  return [release, cfp]; // weather and NOTAMs have their own pages in the EFB
}
function ofpPages(f) {
  const pages = [];
  for (const sec of ofpSections(f)) {
    let l = [...sec]; while (l.length && !l[l.length - 1].trim()) l.pop();
    while (l.length) {
      let n = Math.min(LINES, l.length); while (n > 1 && n < l.length && l[n].startsWith(KEEP)) n--;
      const p = l.slice(0, n).map(x => x.replace(KEEP, '').trimEnd()); l = l.slice(n); while (l.length && !l[0].trim()) l.shift();
      while (p.length && !p[p.length - 1]) p.pop(); pages.push(p);
    }
  }
  return pages;
}
// Zoom of the A4 pages, the same for the OFP and the briefing package. 100 % = fitted to the screen; not stored, not used for printing.
const ZMS = [.5, .67, .8, 1, 1.25, 1.5, 2, 2.5, 3];
const zmNow = () => U.zoom || 1, zmFit = (w, min) => (Math.max(min, Math.min(1, ($('#main').clientWidth - 24) / w)) * zmNow()).toFixed(3), zmVars = () => `--zm:${zmFit(794, .6)};--zl:${zmFit(1123, .55)}`, zmCls = () => 'sheets' + (zmNow() > 1 ? ' zo' : '');
const pdfBtn = a => pdfMine() ? `<button class="btn s p pdb" data-a="${a}" title="Print or save as PDF">PDF</button>` : ''; // right of the zoom, at the same place on every tab (user, 2026-12-27)
const zmBar = () => `<div class="zmb np"><div role="group" aria-label="Zoom"><button class="btn s" data-a="zmGo" data-d="-1" aria-label="Zoom out" title="Zoom out"${zmNow() <= ZMS[0] ? ' disabled' : ''}>−</button><button class="btn s" data-a="zmGo" data-d="0" title="Fit to the screen">${Math.round(zmNow() * 100)}%</button><button class="btn s" data-a="zmGo" data-d="1" aria-label="Zoom in" title="Zoom in"${zmNow() >= ZMS[ZMS.length - 1] ? ' disabled' : ''}>+</button></div></div>`;
function zmSet() { const e = $('#main .sheets'); if (!e) return; e.style.setProperty('--zm', zmFit(794, .6)); e.style.setProperty('--zl', zmFit(1123, .55)); e.className = zmCls(); }
act.zmGo = b => { // the middle of the screen stays where it is
  const m = $('#main'), e = $('#main .sheets'), d = +b.dataset.d; if (!e) return; const pos = () => { const r = e.getBoundingClientRect(), q = m.getBoundingClientRect(); return [r.top - q.top, e.scrollHeight, m.clientHeight / 2]; }, [t, h, c] = pos(), k = t < 0 ? (c - t) / h : -1, x = m.scrollWidth > m.clientWidth ? (m.scrollLeft + m.clientWidth / 2) / m.scrollWidth : .5;
  U.zoom = d ? ZMS[Math.max(0, Math.min(ZMS.length - 1, ZMS.indexOf(zmNow()) + d))] : 1; zmSet(); if (k >= 0) { const [t2, h2] = pos(); m.scrollTop += t2 + k * h2 - c; } m.scrollLeft = x * m.scrollWidth - m.clientWidth / 2;
  const old = $('#main .zmb'); if (old) { old.outerHTML = zmBar(); const n = $(`#main .zmb [data-d="${d}"]`); (n?.disabled ? $('#main .zmb [data-d="0"]') : n)?.focus({ preventScroll: true }); } if (e.id === 'bpk') BP.h = e.offsetHeight;
};
window.addEventListener('resize', zmSet);
function ofpSecs(f) { // also part of the briefing package
  const p = ofpPages(f), open = new Map(), row = (l, n) => { const [t, m] = l.split(PEN); return m ? esc(t) + m.split(';').map(x => x.split('~')).filter(x => !/^[SE]$/.test(x[0])).map(([c, x, k]) => `<span class="pen${k ? ' ' + k : ''}" style="left:${(c * 6.63).toFixed(1)}pt;width:${(x.length * 6.63).toFixed(1)}pt;top:${(n * 12.05).toFixed(1)}pt">${esc(x.trim())}</span>`).join('') : esc(l); };
  return p.map((l, i) => `<section class="paper"${i ? '' : ' id="bp-ofp-1"'}><div class="ph">${isPas(f) ? 'PELITA AIR SERVICE' : 'GARUDA INDONESIA'} BRIEF PAGE ${i + 1} OF ${p.length}</div><pre>${l.map(row).join('\n')}${penArrows(l, open)}</pre><div class="pf l">FLIGHT SIMULATION ONLY</div><div class="pf">PAGE ${i + 1} OF ${p.length}</div></section>`).join('');
}
function ofpHTML(f) {
  return `<div class="${zmCls()}" style="${zmVars()}">${ofpSecs(f)}</div>`;
}
