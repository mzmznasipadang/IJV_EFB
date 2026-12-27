// ETOPS by type and route (user, 2026-12-27). SimBrief takes ETOPS from the aircraft, vAMSYS has no setting per route, so the EFB decides:
// A330 and B777 international = 180 minutes, except to and from KUL, SIN and BKK. Domestic = no ETOPS. The 737 never flies ETOPS; to and from HKG and CAN it gets the equal time points only.
// Enroute alternates come from the company routes of OCC (/api/enroute); points, times and fuel are then worked out here. Without a set for the route the points of SimBrief stay.
'use strict';
const ETWIDE = /^(A33|A35|B77)/, ETFREE = ['WMKK', 'WSSS', 'VTBS'], ETNARROW = ['VHHH', 'ZGGG'], etHome = i => /^W[AIR]/.test(i);
function etopsOn(f) { // is this an ETOPS flight?
  const o = f.o; if (etpOnly(f)) return false; if (!ETWIDE.test(f.type) || o.src === 'OFP PDF') return !!(o.etops || fplEtops(o.fpl)); // a company OFP is taken as printed
  return !(etHome(o.from.icao) && etHome(o.to.icao)) && !ETFREE.includes(o.from.icao) && !ETFREE.includes(o.to.icao);
}
const etopsWant = f => f.o.src !== 'OFP PDF' && f.o.wps.length > 1 && (etpOnly(f) ? ETNARROW.some(i => i === f.o.from.icao || i === f.o.to.icao) : etopsOn(f));
// Positions of enroute alternates that are not in airports.js (NOAA)
const ETPOS = Object.fromEntries('DAAG 36.693 3.214|EBBR 50.901 4.487|EDDF 50.038 8.567|EDDL 51.283 6.761|EDDM 48.354 11.788|EGBB 52.452 -1.746|EGCC 53.354 -2.275|EGKK 51.148 -0.19|EGSS 51.886 0.241|EHAM 52.308 4.757|EPWA 52.168 20.965|FAOR -26.138 28.245|GMME 34.05 -6.753|GMMN 33.368 -7.587|GMMX 31.606 -8.033|HECA 30.116 31.407|HEGN 27.174 33.799|HESH 27.976 34.394|LBSF 42.694 23.414|LCLK 34.871 33.621|LCPH 34.717 32.489|LDPL 44.894 13.919|LFLL 45.719 5.09|LFMT 43.58 3.961|LFPG 49.004 2.562|LFPO 48.726 2.377|LGAV 37.936 23.934|LHBP 47.434 19.259|LIRF 41.8 12.246|LKPR 50.106 14.257|LOWW 48.109 16.578|LSGG 46.236 6.108|LSZH 47.457 8.554|LTAC 40.122 32.99|LTAF 36.984 35.284|LTBA 40.973 28.821|LTCI 38.471 43.334|LTFM 41.263 28.743|NZAA -37.011 174.786|OBBI 26.27 50.633|OIFM 32.751 51.861|OIIE 35.414 51.152|OIII 35.689 51.313|OISS 29.538 52.593|OITT 38.132 46.236|OIZH 29.473 60.907|OJAI 31.724 35.995|OKBK 29.227 47.969|OLBA 33.816 35.49|OMAA 24.444 54.651|OMAL 24.261 55.61|OMDW 24.896 55.16|OMRK 25.615 55.938|OPIS 33.551 72.824|OPKC 24.907 67.166|OPRN 33.617 73.098|OTBD 25.257 51.567|OTHH 25.271 51.609|RCKH 22.577 120.35|RCTP 25.078 121.233|RJFF 33.586 130.451|RJGG 34.857 136.806|RJTT 35.55 139.786|RKPC 33.511 126.491|RKPK 35.176 128.939|ROAH 26.193 127.646|RPVM 10.307 123.978|UBBB 40.468 50.052|UGTB 41.666 44.956|UTAA 37.985 58.364|UTAV 39.083 63.612|UTTT 41.257 69.275|VAAH 23.075 72.631|VANP 21.094 79.046|VECC 22.651 88.446|VGHS 23.843 90.402|VIDP 28.559 77.093|VMMC 22.15 113.591|VOBL 13.199 77.712|VOHS 17.231 78.434|VOTV 8.482 76.921|VTBU 12.679 101.004|VTCC 18.767 98.963|VVDN 16.043 108.2|VVNB 21.22 105.799|VYMD 21.702 95.976|VYNT 19.621 96.203|VYYY 16.907 96.133|WAEE 0.831 127.381|WAFF -0.919 119.91|WAMG 0.637 122.85|WASS -0.894 131.287|WATO -8.487 119.889|WAYY -4.53 136.888|WMKL 6.33 99.729|YBAS -23.806 133.903|YBCG -28.168 153.508|YBCS -16.879 145.75|YBHM -20.357 148.952|YBMA -20.669 139.489|YBRK -23.38 150.475|YBRM -17.949 122.23|YBTL -19.251 146.768|YPAD -34.948 138.532|YPGV -12.272 136.821|YPKG -30.789 121.461|YPLM -22.235 114.09|YPPD -20.383 118.631|YPTN -14.521 132.377|YSCB -35.307 149.193|ZBAA 40.074 116.606|ZBTJ 39.126 117.358|ZGGG 23.392 113.298|ZHHH 30.776 114.216|ZLXY 34.439 108.757|ZPPP 25.107 102.934|ZSAM 24.544 118.128|ZSFZ 25.936 119.664|ZSHC 30.228 120.433|ZSNJ 31.733 118.866|ZUCK 29.721 106.654|ZUGY 26.538 106.802|ZUUU 30.578 103.948|ZYTL 38.965 121.539'.split('|').map(x => { const [i, a, b] = x.split(' '); return [i, { lat: +a, lon: +b }]; }));
// Diversion with one engine out and no pressure at FL100, fitted to the company OFPs: still-air speed in kt, fuel in kg = a + b x minutes (the weight hardly matters), radius of the 60 minute circle in NM
const ETPERF = { A: { v: 366, a: 1485, b: 131, r: 418 }, B7: { v: 363, a: 1087, b: 163.7, r: 443 }, B: { v: 288, a: 1200, b: 52, r: 380 } }, etPerf = t => ETPERF[/^B77/.test(t) ? 'B7' : t[0]] || ETPERF.B;
const ETMADE = new WeakMap(); // plan -> points worked out
function etopsPick(f) { // the set of the route in OCC that fits the track best; aerodromes outside the approved list count against it
  const o = f.o, at = i => [o.from, o.to].find(a => a.icao === i) || AP[i] || ETPOS[i], l = o.enr.map(s => ({ ...s, A: s.altn.map(i => ({ icao: i, ...(({ lat, lon }) => ({ lat, lon }))(at(i) || {}) })) })).filter(s => s.A.length > 1 && s.A.every(a => a.lat != null));
  const pts = Array.from({ length: 25 }, (_, i) => routeAt(o, o.wps.at(-1).dt * i / 24)), far = s => pts.reduce((m, p) => m + Math.min(...s.A.map(a => gc(p, a).d)), 0) / 25 + 100 * (s.notRom?.length || 0);
  return l.map(s => [far(s), s]).sort((a, b) => a[0] - b[0] || (a[1].last < b[1].last ? 1 : -1))[0]?.[1] || null;
}
function etopsMake(f) {
  const o = f.o, s = o.enr?.length ? etopsPick(f) : null; if (!s) return null;
  const P = etPerf(f.type), D = o.wps.at(-1).dt, wind = (p, w, a) => { const l = [...w.wl || []].sort((x, y) => Math.abs(x[0] - 100) - Math.abs(y[0] - 100))[0]; return l ? -l[2] * Math.cos(rad(l[1] - gc(p, a).t)) : 0; }; // wind near FL100 when the plan has it
  const near = d => o.wps.reduce((b, w) => Math.abs(w.dt - d) < Math.abs(b.dt - d) ? w : b), leg = (d, a) => { const p = routeAt(o, d), n = gc(p, a).d, wc = Math.round(wind(p, near(d), a)); return { icao: a.icao, dist: n, wc, h: n / (P.v + wc) }; };
  const zero = (fn, a, b) => { for (let i = 0, up = fn(b) > 0; i < 25; i++) { const m = (a + b) / 2; fn(m) > 0 === up ? b = m : a = m; } return (a + b) / 2; }, N = Math.max(20, Math.ceil(D / 20)), etp = [], pts = []; let d0 = 0;
  for (let i = 1; i < s.A.length; i++) {
    const g = d => leg(d, s.A[i - 1]).h - leg(d, s.A[i]).h; let hit = null; for (let k = 0; k < N && hit == null; k++) { const a = D * k / N, b = D * (k + 1) / N; if (b > d0 && g(a) <= 0 && g(b) > 0) hit = zero(g, a, b); }
    if (hit == null) continue; d0 = hit; const p = routeAt(o, hit), q = [leg(hit, s.A[i - 1]), leg(hit, s.A[i])], dt = q[0].h * 3600, need = P.a + P.b * dt / 60;
    etp.push({ lat: p.lat, lon: p.lon, time: p.ttot, fob: p.rem, need, dt, db: need, fl: 100, apt: q.map(({ icao, dist, wc }) => ({ icao, dist: Math.round(dist), wc })) });
  }
  const best = d => { const p = routeAt(o, d); return s.A.reduce((b, a) => { const n = gc(p, a).d; return !b || n < b.n ? { n, a, p } : b; }, null); }, out = d => best(d).n - P.r;
  for (let k = 0; k < N; k++) { const a = D * k / N, b = D * (k + 1) / N; if (out(a) > 0 === out(b) > 0) continue; const { a: x, p } = best(zero(out, a, b)); pts.push([out(b) > 0 ? '-E.ENT' : '-E.EXT', { lat: p.lat, lon: p.lon, time: p.ttot, icao: x.icao, alat: x.lat, alon: x.lon }]); }
  const c = etp.reduce((b, p) => !b || p.fob - p.need < b.fob - b.need ? p : b, null);
  return { own: s.last, rule: '180', pts, entry: pts[0]?.[1] || null, exit: pts.at(-1)?.[1] || null, etp, alts: s.A.map(a => ({ ...a, from: '..:..', to: '..:..' })), crit: c && { lat: c.lat, lon: c.lon, type: 'etp', fob: c.fob, need: c.need } };
}
function etopsOf(f) { // ETOPS data for all pages, or null
  const o = f.o, e = o.etops && typeof o.etops === 'object' ? o.etops : null; let m = null;
  if (o.enr?.length && etopsWant(f)) { m = ETMADE.get(o.enr); if (m === undefined) ETMADE.set(o.enr, m = etopsMake(f)); }
  const x = m || e; if (!x) return null;
  if (etpOnly(f)) return x.etp.length ? { ...x, rule: '', alts: [], entry: null, exit: null, pts: [] } : null;
  return !etopsOn(f) ? null : { ...x, ...(ETWIDE.test(f.type) && !x.given ? { rule: '180' } : {}), alts: etopsWindows(f, x) };
}
// Route without SID, STAR and DCT, to compare it with the company routes
const rteBare = r => noProc(r).split(/\s+/).filter(x => x && x !== 'DCT').join(' ');
// Track number of the company route that the plan follows, otherwise an optimised route
const trackOf = f => { const r = rteBare(f.o.route), l = (f.o.trk || []).filter(t => rteBare(t.route) === r); return (l.find(t => t.type === f.type) || l[0])?.nbr || '-OPT'; };
// Sets and tracks of the route from OCC, asked once for each plan. A signed OFP is not changed any more.
async function enrLoad(f) {
  const o = f.o; if (o.trk || f.sign || f.closed || f.t.out || !HOME || typeof VA === 'undefined' || !VA.linked() || enrLoad.busy === o) return; enrLoad.busy = o;
  try {
    const r = await fetch(`${HOME}api/enroute?from=${o.from.icao}&to=${o.to.icao}`, { cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key() } }); if (!r.ok) return;
    const j = await r.json(), l = o.enr || !etopsWant(f) ? [] : j.sets.filter(s => etpOnly({ type: s.type }) === etpOnly(f)), had = JSON.stringify(o.pk?.era || []); if (f.sign) return; o.trk = j.tracks || []; if (!o.enr && etopsWant(f)) o.enr = l;
    if (o.pk && l.length && !etpOnly(f) && Math.abs(f.std - Date.now()) < 1296e5) await Promise.all((etopsOf(f)?.alts || []).filter(a => ![o.from, o.to, ...o.altns, ...o.pk.era].some(p => p.icao === a.icao && p.taf)).map(async a => { // reports for alternates that SimBrief did not have
      const q = await wqMetar(a.icao).catch(() => null), [, iata = '', name = ''] = (RWYDB.match(new RegExp('^' + a.icao + '\\|.*', 'm'))?.[0] || '').split('|'); if (q && !o.pk.era.some(p => p.icao === a.icao)) o.pk.era.push({ icao: a.icao, iata, name, metar: (q.metar || '').replace(/^METAR /, ''), taf: q.taf || '', notams: null, live: q.src });
    }));
    save(); if (l.length || o.trk.length || had !== JSON.stringify(o.pk?.era || [])) { while (SYNC.busy()) await new Promise(z => setTimeout(z, 1500)); render(); }
  } catch (e) { /* asked again with the next drawing */ } finally { enrLoad.busy = null; }
}
