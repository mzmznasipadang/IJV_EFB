// Weather layers of the map: ground radar (RainViewer), satellite rain (NASA IMERG) and the WAFS high level SIGWX forecast (NOAA AWC).
// The SIGWX files cannot be read by a browser from another site, so wx.php on the own server passes them on.
// Used by map.js of vGIA and by occmap.js of the IJV home page. Each of them has: WXURL, near180, layerOn, sigOn, mapDraw, and the actions sigLayer and sigTime.
'use strict';
const WXLAYERS = [['rad', 'Radar'], ['sat', 'Satellite rain'], ['sig', 'SIGWX']];
const SIGK = [['CB', 'CB'], ['TURB', 'Turbulence'], ['ICING', 'Icing'], ['JET', 'Jet stream'], ['TROP', 'Tropopause']], SIGX = ['TC', 'VOLC', 'RAD'];
const WX = { rad: null, sat: null, sig: {}, v: 0, id: '', busy: {}, tried: {} };
const HR = 36e5, dz = ms => p2(new Date(ms).getUTCDate()) + '/' + hm(ms).replace(':', '') + 'Z';

const radUrl = (z, x, y) => `${WX.rad.host}${WX.rad.path}/256/${z}/${x}/${y}/2/1_1.png`;
const satUrl = (z, x, y, t = WX.sat.time) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate_30min/default/${t}/GoogleMapsCompatible_Level6/${z}/${y}/${x}.png`;

// A run is taken as available 5 h 45 min after its nominal time and covers +6 h to +48 h.
function sigRun(v) { const r = Math.floor(Math.min(Date.now() - 5.75 * HR, v - 6 * HR) / (6 * HR)) * 6 * HR, h = Math.round((v - r) / HR); return h <= 48 ? { r, h } : null; }

function wxOnce(k, wait, fn) { // one request at a time, and not again before the waiting time is over
  if (WX.busy[k] || Date.now() - (WX.tried[k] || 0) < wait) return; WX.busy[k] = 1; WX.tried[k] = Date.now();
  fn().catch(() => null).then(() => { WX.busy[k] = 0; mapDraw(); });
}
async function sigLoad(v) {
  const q = sigRun(v); if (!q) { WX.sig[v] = { err: 'more than 48 h ahead' }; return; }
  const d = new Date(q.r).toISOString().slice(0, 10).replace(/-/g, ''), c = p2(new Date(q.r).getUTCHours());
  const res = await Promise.all([...SIGK.map(k => k[0]), ...SIGX].map(async k => {
    const r = await fetch(`${WXURL}?d=${d}&r=${c}&f=${p2(q.h)}&k=${k}`).catch(() => null); if (!r) return [k, null, 'no connection'];
    const j = await r.json().catch(() => null); return Array.isArray(j?.features) ? [k, j.features] : [k, null, j?.error ? 'no forecast for this time' : 'not available on this server (wx.php)'];
  }));
  const bad = res.find(x => !x[1]), all = res.every(x => !x[1]);
  WX.sig[v] = all ? { err: bad[2] } : { run: q.r, f: Object.fromEntries(res.map(x => [x[0], x[1] || []])), part: bad ? res.filter(x => !x[1]).map(x => x[0]).join(', ') : '' };
}
const radGet = () => wxOnce('rad', WX.rad ? 3e5 : 6e4, async () => { const j = await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json(), l = j.radar.past.slice(-1)[0]; WX.rad = { host: j.host, path: l.path, time: l.time * 1000 }; });
const satGet = () => wxOnce('sat', WX.sat ? 9e5 : 6e4, async () => { const r = await fetch(satUrl(0, 0, 0, 'default')), t = r.headers.get('layer-time-actual'); if (r.ok && t) WX.sat = { time: t }; });
function wxLoad(id, v) { // called on every redraw of the map; a new id sets the forecast time to v
  if (WX.id !== id) { WX.id = id; WX.v = v; }
  if (layerOn('rad')) radGet();
  if (layerOn('sat')) satGet();
  if (layerOn('sig')) { const v = WX.v, s = WX.sig[v]; if (!s || s.err || s.part) wxOnce('sig' + v, 6e4, () => sigLoad(v)); }
}
function wxNote() { // time of each layer that is switched on
  const l = [], wait = k => WX.busy[k] ? 'loading…' : 'not available', age = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 90 ? m + ' min old' : Math.round(m / 60) + ' h old'; };
  if (layerOn('rad')) l.push('Radar ' + (WX.rad ? `${dz(WX.rad.time)}, ${age(WX.rad.time)}` : wait('rad')));
  if (layerOn('sat')) l.push('Satellite rain ' + (WX.sat ? `${dz(Date.parse(WX.sat.time))}, ${age(Date.parse(WX.sat.time))}` : wait('sat')));
  if (layerOn('sig')) { const s = WX.sig[WX.v]; l.push('SIGWX FL250-630 ' + (!s ? wait('sig' + WX.v) : s.err ? s.err : `run ${dz(s.run)}, valid ${dz(WX.v)}${s.part ? ', missing: ' + s.part : ''}`)); }
  return l;
}
const wxCredit = () => (layerOn('rad') ? ' · Radar <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>' : '') + (layerOn('sat') ? ' · Rain NASA GIBS / IMERG' : '') + (layerOn('sig') ? ' · SIGWX NOAA AWC' : '');
const sigBar = mid => SIGK.map(([k, t]) => `<button data-a="sigLayer" data-k="${k}" aria-pressed="${sigOn(k)}">${t}</button>`).join('') + `<button data-a="sigTime" data-d="-3" aria-label="SIGWX 3 hours earlier">−3 h</button><button data-a="sigTime" data-d="0" class="sv" aria-label="SIGWX ${mid}"></button><button data-a="sigTime" data-d="3" aria-label="SIGWX 3 hours later">+3 h</button>`;
// Line with half circles on the outside, the usual sign of a CB area. p = closed list of screen points.
function scallop(p) {
  let a = 0; for (let i = 1; i < p.length; i++) a += p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1];
  let q = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`, from = p[0], need = 14; const arc = (x, y) => { const r = Math.max(1, Math.hypot(x - from[0], y - from[1]) / 2).toFixed(1); q += `A${r} ${r} 0 0 ${a > 0 ? 1 : 0} ${x.toFixed(1)} ${y.toFixed(1)}`; from = [x, y]; };
  for (let i = 1; i < p.length; i++) { let [x, y] = p[i - 1]; const [X1, Y1] = p[i]; let d = Math.hypot(X1 - x, Y1 - y); while (d >= need) { x += (X1 - x) * need / d; y += (Y1 - y) * need / d; arc(x, y); d -= need; need = 14; } need -= d; }
  arc(...p[0]); return q + 'Z';
}
// All areas at a point of the screen, for a tap
const sigAt = (ar, x, y) => ar.filter(a => a.P.reduce((s, p) => { for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) s = !s; return s; }, false));
// Shapes and label positions of the SIGWX forecast for the area on screen
function sigShapes(ref, px, w, h, Y0 = 105, cut = G => [G.map(px)]) { // no labels above Y0 (under the buttons of the map); cut = parts in view on the 3D globe (globe.js)
  const d = WX.sig[WX.v]?.f, out = { g: '', lb: [], ar: [] };
  if (!d) return out; const open = c => { let l = ref; return c.map(q => { l = near180(q[0], l); return { lon: l, lat: q[1] }; }); }, fl = v => /^\d+$/.test(v) ? 'FL' + v : v === 'XXX' ? 'below FL250' : v || '–', lv = p => `${p.top}/${p.base}`;
  const seen = p => p.some(q => q[0] > 0 && q[0] < w) && p.some(q => q[1] > 0 && q[1] < h) || Math.min(...p.map(q => q[0])) < w && Math.max(...p.map(q => q[0])) > 0 && Math.min(...p.map(q => q[1])) < h && Math.max(...p.map(q => q[1])) > 0;
  const str = p => 'M' + p.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L');
  const spots = (G, p) => { const v = G.filter((_, i) => p[i][0] > 30 && p[i][0] < w - 30 && p[i][1] > Y0 && p[i][1] < h - 40); if (!v.length) return []; const m = { lat: v.reduce((s, q) => s + q.lat, 0) / v.length, lon: v.reduce((s, q) => s + q.lon, 0) / v.length }; return [m, ...[0, .25, .5, .75].map(k => v[Math.floor(k * v.length)])]; };
  const area = (k, c, name, short) => (d[k] || []).forEach(f => {
    const rings = f.geometry?.type === 'Polygon' ? f.geometry.coordinates : f.geometry?.type === 'LineString' ? [f.geometry.coordinates] : []; if (!rings.length) return;
    const G = rings.map(open), P = G.flatMap(r => cut(r, 1)), q = f.properties || {}, sev = q.severity === 'severe'; if (!P.length || !seen(P[0])) return;
    out.g += `<path class="sg ${c}${sev ? ' sv1' : ''}" d="${k === 'CB' ? scallop(P[0]) : P.map(r => str(r) + 'Z').join('')}"/>`;
    out.ar.push({ P, t: short(q), v: `FL${q.top} / ${q.base === 'XXX' ? 'below FL250' : 'FL' + q.base}` });
    out.lb.push({ at: spots(G[0], G[0].map(px)), t: `${short(q)} ${lv(q)}`, c, i: { h: name, s: k === 'CB' ? ({ OCNL: 'Occasional', FRQ: 'Frequent', ISOL: 'Isolated' }[q.extent] || q.extent || '') : sev ? 'Severe' : 'Moderate', r: [['Top', fl(q.top)], ['Base', fl(q.base)]] } });
  });
  if (sigOn('ICING')) area('ICING', 'ic', 'Icing', q => q.severity === 'severe' ? 'SEV ICE' : 'MOD ICE');
  if (sigOn('TURB')) area('TURB', 'tu', 'Turbulence', q => q.severity === 'severe' ? 'SEV TURB' : 'MOD TURB');
  if (sigOn('CB')) area('CB', 'cb', 'Cumulonimbus', q => `${q.extent || ''} CB`.trim());
  const lines = f => f.geometry?.type === 'LineString' ? [f.geometry.coordinates] : f.geometry?.type === 'MultiLineString' ? f.geometry.coordinates : [];
  if (sigOn('TROP')) (d.TROP || []).forEach(f => lines(f).forEach(c => { const G = open(c), P = cut(G).filter(seen); if (!P.length) return; const v = f.properties?.height; out.g += `<path class="sg tr" d="${P.map(str).join('')}"/>`; out.lb.push({ at: spots(G, G.map(px)).slice(1), t: 'TROP ' + v, c: 'tr', i: { h: 'Tropopause', s: 'Height', r: [['Level', fl(v)]] } }); }));
  if (sigOn('JET')) (d.JET || []).forEach(f => {
    lines(f).forEach(c => cut(open(c)).forEach((P, i, all) => { const n = P.length; if (n < 2 || !seen(P)) return; const [a, b] = [P[n - 2], P[n - 1]], u = Math.atan2(b[1] - a[1], b[0] - a[0]), t = (r, o) => `${(b[0] + r * Math.cos(u + o)).toFixed(1)} ${(b[1] + r * Math.sin(u + o)).toFixed(1)}`; out.g += `<path class="sg jt" d="${str(P)}"/>${i === all.length - 1 && !(b[2] <= 0) ? `<path class="sg ja" d="M${t(9, 0)}L${t(9, 2.4)}L${t(9, -2.4)}Z"/>` : ''}`; }));
    (f.properties?.fleche || []).forEach(q => { const G = { lat: q.lat, lon: near180(q.lon, ref) }, p = px(G); if (p[0] > 0 && p[0] < w && p[1] > Y0 && p[1] < h) out.lb.push({ at: [G], t: `${q.speed}KT ${q.height}`, c: 'jt', i: { h: 'Jet stream', s: 'Core of the jet', r: [['Speed', q.speed + ' kt'], ['Level', fl(String(q.height))]] } }); });
  });
  [['TC', 'Tropical cyclone', '§'], ['VOLC', 'Volcanic eruption', '▲'], ['RAD', 'Radioactive release', '☢']].forEach(([k, n, s]) => (d[k] || []).forEach(f => { const c = f.geometry?.coordinates; if (f.geometry?.type !== 'Point') return; const G = { lat: c[1], lon: near180(c[0], ref) }, p = px(G); if (p[0] < 0 || p[1] < 0 || p[0] > w || p[1] > h) return; out.g += `<circle class="sg vo" cx="${p[0]}" cy="${p[1]}" r="5"/>`; out.lb.push({ at: [G], t: `${s} ${f.properties?.name || n}`, c: 'vo', i: { h: f.properties?.name || n, s: n, r: [] } }); }));
  return out;
}
