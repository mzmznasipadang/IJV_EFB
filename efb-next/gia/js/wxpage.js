// Weather page of the briefing (user, 2026-12-26): METAR and TAF with a search at the left, enroute charts at the right.
// Charts: SIGWX (wx.js), wind and temperature, turbulence and icing (NOAA WAFS pictures, wind and temperature values from the GFS model), volcanic ash (advisories of all VAACs through NOAA),
// satellite (BMKG picture of Indonesia, Himawari tiles of NASA GIBS). METAR and TAF: BMKG for Indonesia, NOAA for the rest. What a browser may not read itself comes through wxdata of the own server.
'use strict';
const WQ = { k: 'sig', id: '', v: 0, lv: {}, sat: 'id', va: 0, x: 0, y: 0, z: 4, fit: '', pick: null, bad: {}, wind: {}, vaac: null, vaacAt: 0, met: {}, find: [], busy: {}, err: {} };
const WQTABS = [['sig', 'SIGWX'], ['wind', 'Wind & Temp'], ['turb', 'Turbulence'], ['ice', 'Icing'], ['vaac', 'VAAC'], ['sat', 'Satellite'], ['rain', 'Satellite Rain']];
const WQLV = { 100: [697, 700], 140: [595, 600], 180: [506, 500], 240: [393, 400], 270: [344, 350], 300: [301, 300], 340: [250, 250], 390: [197, 200], 450: [148, 150], 60: [812, 0] }; // flight level: name in the NOAA pictures, pressure of the GFS model
const WQSET = { wind: [100, 140, 180, 240, 270, 300, 340, 390, 450], turb: [140, 180, 240, 270, 300, 340, 390, 450], ice: [60, 100, 140, 180, 240, 300] };
const WQNAME = { wind: 'wind', turb: 'edr', ice: 'icsev' };
const WQKEY = { wind: ['Wind speed (kt)', [['#00ffff', '60'], ['#00e5cc', '80'], ['#00cc7f', '100'], ['#00b200', '120'], ['#7fcc00', '140+']]], turb: ['Turbulence', [['#ccff99', 'Light'], ['#e0ea00', ''], ['#ffcc00', ''], ['#ff8400', ''], ['#ff2800', ''], ['#c10000', 'Severe']]], ice: ['Icing', [['#ccffff', 'Trace'], ['#99ccff', 'Light'], ['#6699ff', 'Moderate'], ['#3333ff', 'Severe']]] };
const WQBOX = [89.9, 20.12, 150.05, -20.06]; // corners of the BMKG picture: west, north, east, south; its projection is equidistant
const wqFl = v => 'FL' + String(v).padStart(3, '0'), wqDay = ms => new Date(ms).toISOString().slice(0, 10).replace(/-/g, ''), wqLast = () => Math.floor((Math.floor((Date.now() - 5.75 * HR) / (6 * HR)) * 6 * HR + 48 * HR) / (3 * HR)) * 3 * HR;
const wqLevel = f => WQ.lv[WQ.k] ??= WQ.k === 'ice' ? 180 : WQSET[WQ.k].reduce((a, b) => Math.abs(b - f.o.fl) < Math.abs(a - f.o.fl) ? b : a);
const wqMid = f => Math.min(sigMid(f), wqLast());

// ---- METAR and TAF ----
async function wqMetar(id) { // latest reports of one aerodrome, asked again after 3 min at the earliest
  const o = WQ.met[id]; if (o && Date.now() - o.at < 18e4) return o; const r = await fetch('wxdata?k=metar&id=' + id).catch(() => null), j = r?.ok ? await r.json().catch(() => null) : null;
  if (!j) throw new Error(!r ? 'No connection.' : r.status === 502 ? 'The weather service does not answer. Try again in a few minutes.' : 'Not available on this server.'); return WQ.met[id] = { ...j, at: Date.now() };
}
const wqDraw = () => { if (page !== 'briefing' || U.mtab.briefing !== 'wx') return; const f = F(), e = $('#wqm'); if (f && e) e.innerHTML = wqMet(f, sub('wx')); };
function wqFind(q) { // ICAO or IATA code, or the name of the city or aerodrome
  q = String(q || '').trim(); const u = q.toUpperCase(), a = apFind(u === 'BALI' ? 'DPS' : q) || q.length > 3 && !AP[u] && AIRPORTS.find(x => (x.city || '').toUpperCase() === u) || q.length > 3 && AIRPORTS.find(x => (x.name + ' ' + (x.city || '')).toUpperCase().includes(u)); return a ? a.icao : /^[A-Z]{4}$/.test(u) ? u : '';
}
act.wxFind = async () => {
  const i = $('#wqq'), q = i.value, id = wqFind(q); U.wxq = ''; if (!q.trim()) return; if (!id) { WQ.err.find = `No aerodrome found for “${q.trim()}”. Type the ICAO or IATA code.`; return wqDraw(); }
  if (WQ.busy.find) return; WQ.busy.find = 1; WQ.err.find = ''; i.value = ''; wqDraw();
  try { await wqMetar(id); WQ.find = [id, ...WQ.find.filter(x => x !== id)].slice(0, 6); } catch (e) { WQ.err.find = `${id}: ${e.message}`; } WQ.busy.find = 0; wqDraw();
};
act.wxDrop = e => { WQ.find = WQ.find.filter(x => x !== e.dataset.k); wqDraw(); };
act.wxNew = async () => {
  const f = F(); if (WQ.busy.all) return; WQ.busy.all = 1; WQ.err.all = ''; wqDraw(); const l = [...new Set([...phases(f, sub('wx')).map(x => x[1].icao), ...WQ.find])]; let bad = '';
  for (const id of l) try { await wqMetar(id); } catch (e) { bad = e.message; }
  WQ.err.all = bad; WQ.busy.all = 0; wqDraw();
};
const wqTaf = t => esc(t).replace(/\s+(?=(?:FM\d{6}|BECMG|TEMPO|INTER|PROB\d\d)\b)/g, '\n').replace(/(PROB\d\d)\n(TEMPO|INTER)/g, '$1 $2');
function wqMet(f, g) {
  const rep = (h, t) => `<h3>${h}${t ? ` <i class="wqd ${wxState(t)}"></i>` : ''}</h3><p class="wqt">${t ? h === 'TAF' ? wqTaf(t) : esc(t) : '<span class="mu">No report</span>'}</p>`;
  const card = (icao, name, tag, m, t, src, x = '') => `<div class="card wqc"><h2>${esc(icao)} <span class="mu">${esc(name)}${tag ? ' · ' + tag : ''}</span>${x}</h2>${rep('METAR', m)}${rep('TAF', t)}<p class="mu sm">${src}</p></div>`;
  const got = o => `${o.src || 'No source'} · received ${hm(o.at)} UTC`;
  return `${WQ.err.find || WQ.busy.find ? `<p class="${WQ.err.find ? 'bad' : 'mu'}" role="status">${esc(WQ.err.find || 'Searching…')}</p>` : ''}${WQ.find.map(id => { const o = WQ.met[id]; return o ? card(id, AP[id]?.name || '', 'Search', o.metar, o.taf, got(o), `<button class="btn s" data-a="wxDrop" data-k="${id}" aria-label="Remove ${id}">×</button>`) : ''; }).join('')}
<div class="wqn"><b>Flight plan</b><button class="btn s" data-a="wxNew"${WQ.busy.all ? ' disabled' : ''}>${WQ.busy.all ? 'Loading…' : 'Get latest METAR / TAF'}</button></div>${WQ.err.all ? `<p class="bad" role="status">${esc(WQ.err.all)}</p>` : ''}
${phases(f, g).map(([k, p]) => { const o = WQ.met[p.icao], n = o && (o.metar || o.taf); return card(p.icao, p.name, k, n && o.metar || p.metar, n && o.taf || p.taf, n ? got(o) : p.live ? `Missing in the OFP, latest report of ${p.live} at the import` : `From the flight plan of ${dmy(f.o.gen)} ${hm(f.o.gen)} UTC`); }).join('') || '<div class="card empty">No aerodrome in this group</div>'}`;
}

// ---- data of the charts ----
function gribRead(buf) { // GRIB2 messages with simple packing on a regular grid, as the NOAA filter sends them
  const d = new DataView(buf), m = {}; let i = 0; const s16 = p => { const v = d.getUint16(p); return v & 0x8000 ? -(v & 0x7fff) : v; }, s32 = p => { const v = d.getUint32(p); return v > 0x7fffffff ? -(v - 0x80000000) : v; };
  while (i + 20 < buf.byteLength) {
    if (d.getUint32(i) !== 0x47524942) throw new Error('grib'); const end = i + d.getUint32(i + 12); let j = i + 16, g, k = '', p;
    while (j < end - 4) {
      const l = d.getUint32(j), s = d.getUint8(j + 4); if (l < 5) throw new Error('grib');
      if (s === 3) g = { ni: d.getUint32(j + 30), nj: d.getUint32(j + 34), la: s32(j + 46) / 1e6, lo: s32(j + 50) / 1e6, di: d.getUint32(j + 63) / 1e6, dj: d.getUint32(j + 67) / 1e6 * (d.getUint8(j + 71) & 64 ? 1 : -1) };
      if (s === 4) k = { '0.0': 't', '2.2': 'u', '2.3': 'v' }[d.getUint8(j + 9) + '.' + d.getUint8(j + 10)];
      if (s === 5) { if (d.getUint16(j + 9)) throw new Error('grib'); p = { n: d.getUint32(j + 5), r: d.getFloat32(j + 11), e: 2 ** s16(j + 15), c: 10 ** s16(j + 17), b: d.getUint8(j + 19) }; }
      if (s === 7 && k) { const a = new Float32Array(p.n); let q = j + 5, acc = 0, have = 0; for (let x = 0; x < p.n; x++) { while (have < p.b) { acc = acc * 256 + d.getUint8(q++); have += 8; } const w = 2 ** (have - p.b), v = Math.floor(acc / w); acc -= v * w; have -= p.b; a[x] = (p.r + v * p.e) / p.c; } m[k] = a; m.g = g; }
      j += l;
    }
    i = end;
  }
  if (!m.t || !m.u || !m.v) throw new Error('grib'); return m;
}
function wqAt(m, lat, lon) { // wind (from, kt) and temperature (°C) at a point
  const g = m.g, y = (lat - g.la) / g.dj, x = ((lon - g.lo) % 360 + 360) % 360 / g.di; if (y < 0 || y > g.nj - 1) return null; const j = Math.min(g.nj - 2, Math.floor(y)), i = Math.floor(x) % g.ni, i2 = (i + 1) % g.ni, a = x - Math.floor(x), b = y - j;
  const [u, v, t] = ['u', 'v', 't'].map(k => { const q = m[k]; return (q[j * g.ni + i] * (1 - a) + q[j * g.ni + i2] * a) * (1 - b) + (q[(j + 1) * g.ni + i] * (1 - a) + q[(j + 1) * g.ni + i2] * a) * b; });
  return { d: (deg(Math.atan2(-u, -v)) + 360) % 360, s: Math.hypot(u, v) * 1.943844, t: t - 273.15 };
}
function wqBarb(x, y, o, south) { // wind barb: triangle 50 kt, long line 10 kt, short line 5 kt; on the other side south of the equator
  let n = Math.round(o.s / 5) * 5; if (n < 5) return `<circle cx="${x}" cy="${y}" r="4"/>`; let p = 30, q = 'M0 0V-30', f = ''; const s = south ? -1 : 1;
  while (n >= 50) { f += `M0 ${-p}L${s * 11} ${-p + 1}L0 ${-p + 7}Z`; p -= 8; n -= 50; } if (f) p -= 1; else if (n === 5) p -= 5;
  while (n >= 10) { q += `M0 ${-p}l${s * 11} -5`; p -= 5; n -= 10; } if (n) q += `M0 ${-p}l${s * 6} -3`;
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${o.d.toFixed(0)})"><path d="${q}"/>${f ? `<path class="fl" d="${f}"/>` : ''}</g>`;
}
async function wqWind(key, r, h, lv) { const a = await fetch(`wxdata?k=wind&d=${wqDay(r)}&r=${p2(new Date(r).getUTCHours())}&f=${String(h).padStart(3, '0')}&lv=${WQLV[lv][1]}`); if (!a.ok) throw new Error('data'); WQ.wind[key] = gribRead(await a.arrayBuffer()); }
function wqAsh(raw) { // one volcanic ash advisory: volcano, times and ash areas
  const t = raw.replace(/\r/g, ''), one = k => (t.match(new RegExp('^\\s*' + k + ':\\s*(.*(?:\\n[ \\t]+\\S.*)*)', 'm'))?.[1] || '').replace(/\s+/g, ' ').trim(), ll = s => [...s.matchAll(/([NS])\s?(\d{2})(\d{2})?\s*([EW])\s?(\d{3})(\d{2})?/g)].map(m => ({ lat: (+m[2] + (m[3] || 0) / 60) * (m[1] === 'S' ? -1 : 1), lon: (+m[5] + (m[6] || 0) / 60) * (m[4] === 'W' ? -1 : 1) }));
  const d = one('DTG').match(/(\d{4})(\d\d)(\d\d)\/(\d\d)(\d\d)Z/); if (!/VA ADVISORY/.test(t) || /STATUS:\s*(TEST|EXER)/.test(t) || !d) return null;
  const part = k => (t.match(new RegExp(k + ':([\\s\\S]*?)(?=\\n\\s*(?:(?:OBS|EST|FCST) VA|RMK|NXT ADVISORY|WIND)|$)'))?.[1] || '').replace(/\s+/g, ' ').trim();
  const cl = [part('(?:OBS|EST) VA CLD'), ...['6', '12', '18'].map(h => part(`FCST VA CLD \\+\\s*${h}\\s*HR`))].map(s => ({ s, a: [...s.matchAll(/\b(SFC|(?:FL)?\d{3})\/(?:FL)?(\d{3})((?:(?!\b(?:SFC|(?:FL)?\d{3})\/).)*)/g)].map(m => ({ b: /^\d/.test(m[1]) ? 'FL' + m[1] : m[1], top: +m[2], p: ll(m[3]) })).filter(a => a.p.length > 2) }));
  return { raw: t.trim(), vaac: one('VAAC'), name: one('VOLCANO').replace(/\s+\d{6}$/, '') || 'Unknown', p: ll(one('PSN'))[0], nr: one('ADVISORY NR'), at: Date.UTC(+d[1], d[2] - 1, +d[3], +d[4], +d[5]), er: one('ERUPTION DETAILS'), nx: one('NXT ADVISORY').replace(/=$/, ''), cl };
}
async function wqVaac() { const r = await fetch('wxdata?k=vaac'); if (!r.ok) throw new Error('data'); const m = new Map(); for (const a of (await r.json()).map(wqAsh)) if (a && Date.now() - a.at < 864e5 && !(m.get(a.name)?.at >= a.at)) m.set(a.name, a); WQ.vaac = [...m.values()]; WQ.vaacAt = Date.now(); }
function wqNear(f, a) { // distance of the ash (or the volcano) to the route, NM
  const id = f.id + f.o.gen; if (WQ.rid !== id) { WQ.rid = id; const l = [f.o.from, ...f.o.wps]; WQ.rp = l.slice(1).flatMap((p, i) => gcLine(l[i], p)); }
  const ps = [...a.cl.flatMap(c => c.a), ...(a.p ? [{ p: [a.p] }] : [])], ins = (q, P) => { let s = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const xi = near180(P[i].lon, q.lon), xj = near180(P[j].lon, q.lon); if (P[i].lat > q.lat !== P[j].lat > q.lat && q.lon < (xj - xi) * (q.lat - P[i].lat) / (P[j].lat - P[i].lat) + xi) s = !s; } return s; };
  return Math.min(...ps.flatMap(x => WQ.rp.map(q => x.p.length > 2 && ins(q, x.p) ? 0 : Math.min(...x.p.map(c => gc(q, c).d)))), 99999);
}

// ---- chart ----
const WQL = ['rad', 'sat', 'sig'], wqOn = k => WQL.includes(k) ? !!S.set.map?.['w' + k] : layerOn(k); // the layers of the Map page (user, 2026-12-29); the weather layers have their own switches here, so that a chart can be seen alone
function wqLayers(f, k) {
  const own = { rad: '', sat: 'rain', sig: 'sig' }, flat = k === 'sat' && WQ.sat === 'id' && !wq3(), light = S.set.map?.light ?? themeOf() === 'light';
  return `<div class="wqh wqy" role="group" aria-label="Map layers">${LAYERS.filter(l => l[0] !== 'etops' || etopsOf(f)).map(([i, t]) => { const me = own[i] === k, no = me || flat && (i === 'rad' || i === 'sat'); return `<button class="btn s" data-a="wqLay" data-k="${i}" aria-pressed="${me || !no && wqOn(i)}"${no ? ' disabled' : ''}>${i === 'etops' && etpOnly(f) ? 'ETP' : t}</button>`; }).join('')}<button class="btn s" data-a="wqLay" data-k="light" aria-pressed="${light}">Light</button></div>${wqOn('sig') && k !== 'sig' ? `<div class="wqh wqy">${SIGK.map(([i, t]) => `<button class="btn s" data-a="sigLayer" data-k="${i}" aria-pressed="${sigOn(i)}">${t}</button>`).join('')}${WQNAME[k] ? '' : '<button class="btn s" data-a="wqTime" data-d="-3" aria-label="3 hours earlier">−3 h</button><button class="btn s wqv" data-a="wqTime" data-d="0" title="Mid flight"></button><button class="btn s" data-a="wqTime" data-d="3" aria-label="3 hours later">+3 h</button>'}</div>` : ''}`;
}
function wqCard(f) {
  const k = WQ.k, seg = (l, a, v) => l.map(([i, t]) => `<button class="btn s${i === v ? ' p' : ''}" data-a="${a}" data-k="${i}" aria-pressed="${i === v}">${t}</button>`).join(''), L = WQSET[k], K = WQKEY[k];
  const bar = k === 'rain' ? '' : k === 'sat' ? seg([['id', 'Indonesia · BMKG'], ['ahi', 'Himawari · Asia Pacific']], 'wqSat', WQ.sat) : k === 'vaac' ? seg([[0, 'Now'], [1, '+6 h'], [2, '+12 h'], [3, '+18 h']], 'wqAshT', WQ.va)
    : `${L ? `<label>Level <select data-c="wqLv">${options(L.map(v => [v, wqFl(v)]), wqLevel(f))}</select></label>` : ''}<button class="btn s" data-a="wqTime" data-d="-3" aria-label="3 hours earlier">−3 h</button><button class="btn s wqv" data-a="wqTime" data-d="0" title="Mid flight"></button><button class="btn s" data-a="wqTime" data-d="3" aria-label="3 hours later">+3 h</button>${k === 'sig' ? '<span class="wqs">' + SIGK.map(([i, t]) => `<button class="btn s" data-a="sigLayer" data-k="${i}" aria-pressed="${sigOn(i)}">${t}</button>`).join('') + '</span>' : ''}`;
  return `<div class="card wqb" id="wq"><div class="wqh" role="group" aria-label="Enroute charts">${WQTABS.map(([i, t]) => `<button class="btn${i === k ? ' p' : ''}" data-a="wqTab" data-k="${i}" aria-pressed="${i === k}">${t}</button>`).join('')}</div>${bar && `<div class="wqh">${bar}</div>`}${wqLayers(f, k)}
<div class="mp${wq3() ? ' gl' : k === 'sat' && WQ.sat === 'id' ? ' flat' : ''}${S.set.map?.light ?? themeOf() === 'light' ? ' mpl' : ''}" id="wm" tabindex="0" role="application" aria-label="${WQTABS.find(t => t[0] === k)[1]} chart with the route. Arrow keys move, plus and minus zoom."><div class="mt"></div><div class="wi ${k}${k === 'rain' || k === 'sat' && WQ.sat === 'ahi' ? ' ahi' : ''}"></div><div class="ms"></div><div class="mr"></div><svg></svg>${viewBtn('wqView')}<div class="mz"><button data-a="wqZoom" data-d="1" aria-label="Zoom in">+</button><button data-a="wqZoom" data-d="-1" aria-label="Zoom out">−</button><button data-a="wqZoom" data-d="0" aria-label="Show the whole route">⤢</button></div><div class="mi" hidden></div><div class="mc">${k === 'sat' && WQ.sat === 'id' ? 'Picture © BMKG' + (wq3() ? ' · ' : '') : ''}${k === 'sat' && WQ.sat === 'id' && !wq3() ? '' : '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'}${wqOn('rad') && (wq3() || k !== 'sat' || WQ.sat !== 'id') ? ' · Radar RainViewer' : ''}${{ sig: ' · NOAA AWC', wind: ' · NOAA AWC, GFS', turb: ' · NOAA AWC', ice: ' · NOAA AWC', vaac: ' · VAAC, NOAA', sat: WQ.sat === 'id' ? '' : ' · NASA GIBS, JMA', rain: ' · Rain NASA GIBS / IMERG' }[k]} · Not for real world navigation</div></div>
<div class="wqf"><span class="wqi" role="status"></span>${K ? `<span class="wqk">${K[0]} ${K[1].map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</span>` : ''}</div><div class="wql"></div></div>`;
}
let wqPaint = () => { };
const wqShow = () => { const e = $('#wq'), f = F(); if (!e || !f) return; WQ.pick = null; e.outerHTML = wqCard(f); wqMount(f); };
function wqMount(f) {
  const el = $('#wm'); if (!el) return; const T = el.querySelector('.mt'), G = el.querySelector('svg'), B = el.querySelector('.wi'), note = $('#wq .wqi'), list = $('#wq .wql'), k = WQ.k, bmkg = k === 'sat' && WQ.sat === 'id', gl = wq3() ? WQ.gl ??= globeNew() : null, flat = bmkg && !gl, o = f.o, ref = o.from.lon, id = f.id + '|' + o.gen, base = { el: T, tiles: new Map(), max: 9, url: TILE, key: '' }, ahi = { el: B, tiles: new Map(), max: 6, key: '' };
  if (WQ.id !== id) { WQ.id = id; WQ.v = wqMid(f); WQ.fit = ''; delete WQ.lv.wind; delete WQ.lv.turb; }
  const wy = flat ? lat => .5 - lat / 360 : my, uy = flat ? y => (.5 - y) * 360 : unmy; let w = 0, h = 0, raf = 0, areas = [], hit = [], img = null, pic = null; const MS = el.querySelector('.ms'), MR = el.querySelector('.mr'), rain = { el: MS, tiles: new Map(), max: 6 }, radar = { el: MR, tiles: new Map(), max: 7 }, D = mapData(f), n = nav(f), cvs = gl && [T, B, MS, MR].map(e => e.appendChild(document.createElement('canvas')));
  const X = p => gl ? gl.px(p)[0] : (mx(near180(p.lon, ref)) - WQ.x) * 256 * 2 ** WQ.z + w / 2, Y = p => gl ? gl.px(p)[1] : (wy(p.lat) - WQ.y) * 256 * 2 ** WQ.z + h / 2;
  const path = ps => gl ? gl.str(gl.cut(ps)) : ps.map((p, i) => (i ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(p).toFixed(1)).join(''), pts = [o.from, ...o.wps], way = pts.slice(1).flatMap((p, i) => { const g = gcLine(pts[i], p); return i ? g.slice(1) : g; });
  function fit(wide) { // whole route; the picture of Indonesia as a whole
    if (gl) return gl.fit(bmkg ? [[WQBOX[1], WQBOX[0]], [WQBOX[1], WQBOX[2]], [WQBOX[3], WQBOX[0]], [WQBOX[3], WQBOX[2]]].map(p => ({ lat: p[0], lon: p[1] })) : [...way, ...o.altns], w, h, wide && !bmkg);
    const P = flat ? [{ lat: WQBOX[1], lon: WQBOX[0] }, { lat: WQBOX[3], lon: WQBOX[2] }] : [...way, ...(k === 'sat' && WQ.sat === 'ahi' ? [] : o.altns)], xs = P.map(p => mx(flat ? p.lon : near180(p.lon, ref))), ys = P.map(p => wy(p.lat)), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys), m = flat ? 0 : 60;
    WQ.z = Math.max(1, Math.min(7, Math.log2(Math.min((w - 2 * m) / Math.max(b - a, .02), (h - 2 * m) / Math.max(d - c, .02)) / 256))); WQ.x = (a + b) / 2; WQ.y = (c + d) / 2;
  }
  const drape = (src, rect, bad) => { // the same for the globe: rect = piece of the picture for a piece of the world
    if (img !== src) { img = src; pic = new Image(); const i = pic; if (bmkg) i.referrerPolicy = 'no-referrer'; B.classList.add('ld'); i.onload = () => { if (pic === i) { WQ.bad[src] = 0; B.classList.remove('ld'); draw(); } }; i.onerror = () => { if (pic === i) { bad(); draw(); } }; i.src = src; }
    gl.pic(cvs[1], pic, rect);
  };
  const world = src => { // one picture of the whole world, repeated at the date line
    const s = 256 * 2 ** WQ.z, a = 179.983902 / 180, y0 = (my(75.940536) - WQ.y) * s + h / 2, y1 = (my(-75.940536) - WQ.y) * s + h / 2;
    if (gl) { const v0 = my(75.940536), dv = my(-75.940536) - v0; return drape(src, (u, v, u2, v2) => { const W = pic.naturalWidth, H = pic.naturalHeight, l = Math.max(0, .5 + (u - .5) / a), r = Math.min(1, .5 + (u2 - .5) / a), t = (v - v0) / dv, b = (v2 - v0) / dv; return t < -1e-3 || b > 1.001 ? null : [l * W, Math.max(0, t) * H, (r - l) * W, (Math.min(1, b) - Math.max(0, t)) * H]; }, () => { WQ.bad[src] = Date.now(); }); }
    if (img !== src) { img = src; B.innerHTML = [-1, 0, 1].map(() => '<img alt="" draggable="false">').join(''); [...B.children].forEach((i, n) => { if (!n) { i.onerror = () => { WQ.bad[src] = Date.now(); draw(); }; i.onload = () => { WQ.bad[src] = 0; i.parentNode && B.classList.remove('ld'); draw(); }; } i.src = src; }); B.classList.add('ld'); }
    [...B.children].forEach((i, n) => i.style.cssText = `left:${(n - 1 + .5 - a / 2 - WQ.x) * s + w / 2}px;top:${y0}px;width:${a * s}px;height:${y1 - y0}px`);
  };
  const again = (key, wait, fn) => { if (WQ.busy[key] || Date.now() - (WQ.err[key] || 0) < wait) return; WQ.busy[key] = 1; fn().then(() => { WQ.err[key] = 0; }, () => { WQ.err[key] = Date.now(); }).then(() => { WQ.busy[key] = 0; wqPaint(); }); };
  function fcst() { // run and picture of the forecast for the time chosen
    let q = sigRun(WQ.v); if (!q) return null; const lv = wqLevel(f), src = q => `https://aviationweather.gov/data/products/wafs/${wqDay(q.r)}/${p2(new Date(q.r).getUTCHours())}/${wqDay(q.r)}_${p2(new Date(q.r).getUTCHours())}_F${p2(q.h)}_wafs_${WQLV[lv][0]}_${WQNAME[k]}_m.png`;
    if (Date.now() - (WQ.bad[src(q)] || 0) < 6e5 && q.h + 6 <= 48) q = { r: q.r - 6 * HR, h: q.h + 6 }; return { ...q, lv, src: src(q), key: `${q.r}|${q.h}|${lv}` }; // newest run not there yet: the run before
  }
  const layer = (key, url) => gl ? gl.tiles(cvs[1], ahi.tiles, { url, key, max: 6, draw }) : tilePaint(WQ, w, h, draw, { ...ahi, key, url });
  function paint() {
    const box = []; let g = '', top = '', txt = ''; areas = [];
    const free = (x, y, W, H) => { if (box.some(b => x < b[0] + b[2] && x + W > b[0] && y < b[1] + b[3] && y + H > b[1])) return false; box.push([x, y, W, H]); return true; };
    const label = (p, t, c, force) => { const W = t.length * 7.6 + 10, x = X(p), y = Y(p); if (x < -20 || y < -10 || x > w + 20 || y > h + 10) return ''; for (const [a, b] of [[-W / 2, -29], [-W / 2, 11], [11, -9], [-W - 11, -9]]) if (free(x + a, y + b, W, 18) || force && b === -9 && a < 0) return `<g class="lb ${c}"><rect x="${x + a}" y="${y + b}" width="${W}" height="18" rx="3"/><text x="${x + a + W / 2}" y="${y + b + 13.5}">${esc(t)}</text></g>`; return ''; };
    const S0 = 256 * 2 ** WQ.z, lon0 = (WQ.x - w / 2 / S0) * 360 - 180, lon1 = (WQ.x + w / 2 / S0) * 360 - 180, la0 = Math.max(-75, uy(WQ.y + h / 2 / S0)), la1 = Math.min(75, uy(WQ.y - h / 2 / S0));
    box.push([0, 0, 62, 150], [w - 104, 0, 104, 52]);
    if (gl) { gl.tiles(cvs[0], base.tiles, { url: TILE, key: '', max: 9, base: 1, draw }); g += gl.ball() + gl.grid([30, 20, 10, 5].find(s => rad(s) * gl.V.R < 170) || 5); }
    else if (!flat) { tilePaint(WQ, w, h, draw, base); const st = [30, 20, 10, 5].find(s => s / 360 * S0 < 170) || 5; for (let v = Math.ceil(lon0 / st) * st; v <= lon1; v += st) g += `<path class="gr" d="M${(mx(v) - WQ.x) * S0 + w / 2} 0V${h}"/>`; for (let v = Math.ceil(la0 / st) * st; v <= la1; v += st) g += `<path class="gr" d="M0 ${(my(v) - WQ.y) * S0 + h / 2}H${w}"/>`; }
    for (const [i, c, l, key, url, get] of [[ 'sat', 2, rain, WX.sat?.time, satUrl, satGet], ['rad', 3, radar, WX.rad?.path, radUrl, radGet]]) { const on = wqOn(i) && !flat && !(i === 'sat' && k === 'rain'), go = on && key ? url : null; if (on) get(); if (!gl) tilePaint(WQ, w, h, draw, { ...l, key: key || '', url: go }); else if (go) gl.tiles(cvs[c], l.tiles, { url, key, max: l.max, draw }); else gl.pic(cvs[c]); }
    const sg = k === 'sig' || wqOn('sig'); let st1 = ''; if (sg) {
      WX.id = id; WX.v = WQ.v; const s = WX.sig[WQ.v]; if (!s || s.err || s.part) again('sig' + WQ.v, 6e4, async () => { await sigLoad(WQ.v); if (WX.sig[WQ.v].err) throw 0; });
      const sx = sigShapes(ref, gl ? gl.px : p => [(mx(p.lon) - WQ.x) * S0 + w / 2, Y(p)], w, h, 20, gl?.cut); areas = sx.ar.map(a => ({ P: a.P, h: 'SIGWX', r: [[a.t, a.v]] })); g += sx.g; WQ.sx = sx.lb; st1 = !s ? 'SIGWX loading…' : s.err ? 'SIGWX: ' + s.err : `SIGWX FL250-630, run ${dz(s.run)}${s.part ? ', missing: ' + s.part : ''}`;
    }
    if (k === 'sig') { txt = st1; st1 = ''; } else if (WQNAME[k]) {
      const q = fcst(); if (!q) { img = null; if (gl) gl.pic(cvs[1]); else B.innerHTML = ''; txt = 'No forecast more than 48 h ahead'; } else {
        world(q.src); const bad = Date.now() - (WQ.bad[q.src] || 0) < 6e5; txt = `${{ wind: 'Wind and temperature', turb: 'Turbulence', ice: 'Icing' }[k]} ${wqFl(q.lv)}, run ${dz(q.r)}, +${q.h} h${bad ? ' · picture not available' : B.classList.contains('ld') ? ' · loading…' : ''}`;
        if (k === 'wind') {
          const m = WQ.wind[q.key]; if (!m) { again(q.key, 6e4, () => { if (Object.keys(WQ.wind).length > 12) WQ.wind = {}; return wqWind(q.key, q.r, q.h, q.lv); }); txt += WQ.err[q.key] ? ' · values not available' : ' · values loading…'; } else {
            const st = [1, 2, 2.5, 5, 10, 15, 20, 30].find(s => s / 360 * S0 >= 58) || 30; let b = '', c = '';
            if (gl) { const q = [1, 2, 2.5, 5, 10, 15, 20, 30].find(s => rad(s) * gl.V.R >= 58) || 30; for (let la = -75; la <= 75; la += q) { const e = q * ([1, 2, 3, 6].find(n => n * Math.cos(rad(la)) > .7) || 6); for (let lo = -180; lo < 180; lo += e) { const [x, y, d] = gl.pr(la, lo); if (d < .2 || x < -30 || y < -30 || x > w + 30 || y > h + 30) continue; const p = wqAt(m, la, lo); if (!p) continue; b += wqBarb(x, y, { ...p, d: p.d + gl.north(la, lo) }, la < 0); c += `<text x="${x + 4}" y="${y + 13}">${Math.round(p.t) > 0 ? '+' : ''}${String(Math.round(p.t)).replace('-', '−')}</text>`; } } }
            else for (let la = Math.ceil(la0 / st) * st; la <= la1; la += st) for (let lo = Math.ceil(lon0 / st) * st; lo <= lon1; lo += st) { const p = wqAt(m, la, lo); if (!p) continue; const x = (mx(lo) - WQ.x) * S0 + w / 2, y = (my(la) - WQ.y) * S0 + h / 2; b += wqBarb(x, y, p, la < 0); c += `<text x="${x + 4}" y="${y + 13}">${Math.round(p.t) > 0 ? '+' : ''}${String(Math.round(p.t)).replace('-', '−')}</text>`; }
            g += `<g class="wb">${b}</g><g class="wt">${c}</g>`;
          }
        }
      }
    } else if (k === 'vaac') {
      if (Date.now() - WQ.vaacAt > 6e5) again('vaac', 6e4, wqVaac); const l = WQ.vaac; txt = l ? `${l.length} advisor${l.length === 1 ? 'y' : 'ies'} of the last 24 h, worldwide · checked ${hm(WQ.vaacAt)} UTC` : WQ.err.vaac ? 'Volcanic ash advisories not available' : 'Volcanic ash advisories loading…';
      for (const a of l || []) { for (const c of a.cl[WQ.va].a) { let n = ref; const P = gl ? gl.cut([...c.p, c.p[0]], 1)[0] : c.p.map(p => { n = near180(p.lon, n); return [(mx(n) - WQ.x) * S0 + w / 2, Y(p)]; }); if (!P) continue; g += `<path class="ash" d="M${P.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}Z"/>`; areas.push({ P: [P], h: a.name, r: [[['Now', '+6 h', '+12 h', '+18 h'][WQ.va], `${c.b} – FL${String(c.top).padStart(3, '0')}`], ['Advisory', a.nr]] }); } if (a.p) { const x = X(a.p), y = Y(a.p); g += `<path class="vol" d="M${x} ${y - 8}l8 14h-16z"/>`; } }
    } else if (bmkg) {
      const src = 'https://inderaja.bmkg.go.id/IMAGE/HIMA/H08_EH_Indonesia.png?t=' + Math.floor(Date.now() / 6e5); if (gl) { if (img !== src) WQ.err.bmkg = 0; drape(src, (u, v, u2, v2) => { const X0 = l => (l - WQBOX[0]) / (WQBOX[2] - WQBOX[0]) * pic.naturalWidth, Y0 = l => (WQBOX[1] - l) / (WQBOX[1] - WQBOX[3]) * pic.naturalHeight, a = X0(u * 360 - 180), b = X0(u2 * 360 - 180), c = Y0(unmy(v)), d = Y0(unmy(v2)); return b <= 0 || d <= 0 || a >= pic.naturalWidth || c >= pic.naturalHeight ? null : [a, c, b - a, d - c]; }, () => { WQ.err.bmkg = 1; }); } else if (img !== src) { img = src; B.innerHTML = '<img alt="Himawari-9 picture of Indonesia by BMKG, cloud top temperature" draggable="false" referrerpolicy="no-referrer">'; B.classList.add('ld'); const i = B.firstChild; i.onload = () => { B.classList.remove('ld'); draw(); }; i.onerror = () => { WQ.err.bmkg = 1; B.innerHTML = ''; draw(); }; WQ.err.bmkg = 0; i.src = src; }
      const x = (mx(WQBOX[0]) - WQ.x) * S0 + w / 2, y = (wy(WQBOX[1]) - WQ.y) * S0 + h / 2; if (!gl && B.firstChild) B.firstChild.style.cssText = `left:${x}px;top:${y}px;width:${(WQBOX[2] - WQBOX[0]) / 360 * S0}px;height:${(WQBOX[1] - WQBOX[3]) / 360 * S0}px`; txt = WQ.err.bmkg ? 'The picture of BMKG is not available' : 'Himawari-9, cloud top temperature, every 10 min. The time is in the picture.';
    } else if (k === 'rain') { // the same layer as Satellite rain on the map
      again('rain', WQ.rainAt && Date.now() - WQ.rainAt < 9e5 ? 1e15 : 6e4, async () => { const r = await fetch(satUrl(0, 0, 0, 'default')), t = r.headers.get('layer-time-actual'); if (!r.ok || !t) throw 0; WX.sat = { time: t }; WQ.rainAt = Date.now(); });
      if (WX.sat) layer(WX.sat.time, satUrl); txt = WX.sat ? `Satellite rain ${dz(Date.parse(WX.sat.time))}, ${Math.round((Date.now() - Date.parse(WX.sat.time)) / HR)} h old. No colour = no rain measured.` : WQ.err.rain ? 'Satellite rain not available' : 'Satellite rain loading…';
    } else {
      again('ahi', WQ.ahi && Date.now() - WQ.ahi.at < 6e5 ? 1e15 : 6e4, async () => { const r = await fetch('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/default/GoogleMapsCompatible_Level6/0/0/0.png'), t = r.headers.get('layer-time-actual'); if (!r.ok || !t) throw 0; WQ.ahi = { t, at: Date.now() }; });
      if (WQ.ahi) layer(WQ.ahi.t, (z, x, y) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Himawari_AHI_Band13_Clean_Infrared/default/${WQ.ahi.t}/GoogleMapsCompatible_Level6/${z}/${y}/${x}.png`); txt = WQ.ahi ? `Himawari infrared ${dz(Date.parse(WQ.ahi.t))}, ${Math.round((Date.now() - Date.parse(WQ.ahi.t)) / 6e4)} min old. Coloured = cold, high cloud tops.` : WQ.err.ahi ? 'Satellite picture not available' : 'Satellite picture loading…';
    }
    const age = (t, a) => a + (t ? ` ${dz(t)}` : ' loading…'); txt = [txt, st1, wqOn('rad') && !flat && age(WX.rad?.time, 'Radar'), wqOn('sat') && !flat && k !== 'rain' && age(WX.sat && Date.parse(WX.sat.time), 'Satellite rain')].filter(Boolean).join(' · ');
    hit = []; { const a = routeArt(f, D, n, { X, Y, path, label, free, box, hit, w, h, on: wqOn, pick: WQ.pick }); g += a.g; top += a.top; }
    if (sg) for (const s of WQ.sx || []) for (const p of s.at) { if (gl && gl.px(p)[2] < .5) continue; const t = label(p, s.t, 'sx ' + s.c); if (t) { g += t; break; } }
    if (k === 'vaac') for (const a of WQ.vaac || []) if (a.p) g += label(a.p, a.name, 'sx vo');
    if (WQ.pick) top += `<circle class="pk" cx="${X(WQ.pick)}" cy="${Y(WQ.pick)}" r="10"/>`;
    G.setAttribute('viewBox', `0 0 ${w} ${h}`); G.innerHTML = g + top; if (note.textContent !== txt) note.textContent = txt;
    const v = $('#wq .wqv'); if (v) v.textContent = 'Valid ' + dz(WQ.v) + (WQ.v === sigMid(f) ? ' · mid flight' : WQ.v === wqLast() && sigMid(f) > WQ.v ? ' · latest, flight is later' : '');
    if (k === 'vaac' && WQ.vaac && list.dataset.at !== String(WQ.vaacAt)) { list.dataset.at = WQ.vaacAt; const l = WQ.vaac.map(a => [wqNear(f, a), a]).sort((a, b) => a[0] - b[0]), n = l.filter(x => x[0] <= 200); list.innerHTML = `<p class="${n.length ? 'warn' : 'ok'}"><b>${n.length ? `${n.length} within 200 NM of the route` : 'No volcanic ash advisory within 200 NM of the route'}</b></p>` + l.map(([d, a]) => `<details${d <= 200 ? ' open' : ''}><summary><b>${esc(a.name)}</b> · ${esc(a.vaac)} · ${dz(a.at)} · ${d > 9999 ? '–' : d < 1 ? 'on the route' : n0(d) + ' NM from the route'}</summary><pre>${esc(a.raw)}</pre></details>`).join(''); }
  }
  function draw() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (!el.isConnected) return; w = el.clientWidth; h = el.clientHeight; if (!w || !h) return; if (gl) { const m = id + (bmkg ? 'f' : ''); gl.size(w, h); if (gl.fit0 !== m || Math.abs(w - gl.fw) > 60) { gl.fit0 = m; gl.fw = w; fit(1); } return paint(); } const m = id + (flat ? 'f' : ''); if (WQ.fit !== m || Math.abs(w - WQ.fw) > 60) { WQ.fit = m; WQ.fw = w; fit(); } paint(); }); }
  function zoom(d, x = w / 2, y = h / 2) { if (gl) { gl.zoom(d, x, y); return draw(); } const s = 256 * 2 ** WQ.z, z = Math.max(1, Math.min(9, WQ.z + d)), t = 256 * 2 ** z; WQ.x += (x - w / 2) * (1 / s - 1 / t); WQ.y += (y - h / 2) * (1 / s - 1 / t); WQ.z = z; draw(); }
  function pan(dx, dy) { if (gl) { gl.pan(dx, dy); return draw(); } const s = 256 * 2 ** WQ.z; WQ.x -= dx / s; WQ.y = Math.max(0, Math.min(1, WQ.y - dy / s)); draw(); }
  mapGest(el, pan, zoom, (x, y) => { // tap: values or areas at this point
    const s = 256 * 2 ** WQ.z, p = gl ? gl.inv(x, y) || { lat: 99, lon: 0 } : { lat: uy(WQ.y + (y - h / 2) / s), lon: ((WQ.x + (x - w / 2) / s) * 360 + 360) % 360 - 180 }, b = el.querySelector('.mi'), near = hit.map(q => [Math.hypot(q[0] - x, q[1] - y), q[2]]).sort((a, b) => a[0] - b[0])[0], a = sigAt(areas, x, y), r = a.flatMap(q => q.r); let t = a[0]?.h || '';
    if (near && near[0] < 18) { b.hidden = false; WQ.pick = near[1][1]; b.innerHTML = mapTip(near[1], n); return draw(); }
    if (k === 'wind') { const q = fcst(), m = q && WQ.wind[q.key], v = m && wqAt(m, p.lat, p.lon); if (v) { t = wqFl(q.lv); r.push(['Wind', z(Math.round(v.d / 5) * 5 % 360 || 360, 3) + '° / ' + Math.round(v.s) + ' kt'], ['Temperature', Math.round(v.t) + ' °C']); } }
    b.hidden = !r.length; WQ.pick = r.length ? p : null; if (r.length) b.innerHTML = `<h3>${esc(t)}</h3>${r.map(q => `<div><span>${esc(q[0])}</span><b>${esc(q[1])}</b></div>`).join('')}<div class="num mu">${pos(p.lat, p.lon)}</div>`; draw();
  });
  mapDraw = draw; wqPaint = d => { if (d === 0) { fit(); draw(); } else if (d) zoom(d); else draw(); }; new ResizeObserver(draw).observe(el); draw();
}
act.wqTab = e => { WQ.k = e.dataset.k; wqShow(); $(`#wq [data-k=${WQ.k}]`)?.focus(); };
act.wqView = e => { (S.set.map ??= {}).globe = !!e.dataset.k; save(); wqShow(); $(`#wm .m3 [data-k="${e.dataset.k}"]`)?.focus(); };
act.wqLay = e => { const k = e.dataset.k, m = S.set.map ??= {}; if (k === 'light') m.light = !(m.light ?? themeOf() === 'light'); else m[WQL.includes(k) ? 'w' + k : k] = !wqOn(k); save(); wqShow(); $(`#wq [data-a=wqLay][data-k=${k}]`)?.focus(); };
act.wqSat = e => { WQ.sat = e.dataset.k; wqShow(); };
act.wqAshT = e => { WQ.va = +e.dataset.k; wqShow(); };
act.wqLv = e => { WQ.lv[WQ.k] = +e.value; $('#wm .mi').hidden = true; WQ.pick = null; wqPaint(); };
act.wqTime = e => { const d = +e.dataset.d; WQ.v = d ? Math.min(wqLast(), WQ.v + d * HR) : wqMid(F()); $('#wm .mi').hidden = true; WQ.pick = null; wqPaint(); };
act.wqZoom = e => wqPaint(+e.dataset.d);
function wxPage(f, g) {
  setTimeout(() => { wqMount(f); const i = $('#wqq'); if (i) { i.oninput = () => { U.wxq = i.value; }; i.onkeydown = ev => { if (ev.key === 'Enter') act.wxFind(); }; } });
  return `<div class="wrap wide wq2"><div><div class="card wqs1"><label class="f" for="wqq">Search METAR / TAF</label><div><input id="wqq" type="search" value="${esc(U.wxq || '')}" placeholder="ICAO, IATA or city" autocomplete="off" spellcheck="false"><button class="btn p" data-a="wxFind">Search</button></div></div><div id="wqm">${wqMet(f, g)}</div></div>${wqCard(f)}</div>`;
}