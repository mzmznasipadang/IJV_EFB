// Map: pan and zoom, route, ETOPS and alternates from the flight plan. Background tiles from OpenStreetMap, loaded only for the area on screen.
'use strict';
const TILE = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const LAYERS = [['etops', 'ETOPS'], ['wpt', 'Waypoints'], ['altn', 'Alternate'], ['apt', 'Airports'], ['dir', 'Direct'], ...WXLAYERS];
const layerOn = k => S.set.map?.[k] ?? !['apt', 'rad', 'sat', 'sig'].includes(k);
const WXURL = 'wx.php', sigOn = k => S.set.map?.['s' + k] ?? ['CB', 'TURB', 'JET'].includes(k);
const sigMid = f => Math.round((f.std + ((f.o.taxi || 0) + f.o.ete / 2) * 1000) / (3 * HR)) * 3 * HR; // SIGWX time: planned mid flight, to the nearest 3 h
const MV = { id: null, x: 0, y: 0, z: 4, pick: null }; // view: centre in world units 0..1, zoom, selected point
const mx = lon => (lon + 180) / 360, my = lat => { const s = Math.sin(rad(Math.max(-85, Math.min(85, lat)))); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const unmy = y => deg(Math.atan(Math.sinh(Math.PI * (1 - 2 * y))));
const near180 = (lon, ref) => { while (lon - ref > 180) lon -= 360; while (lon - ref < -180) lon += 360; return lon; };
function gcLine(a, b) { // great circle as points about 60 NM apart
  const d = gc(a, b).d, n = Math.min(120, Math.ceil(d / 60)); if (n < 2) return [a, b];
  const v = p => [Math.cos(rad(p.lat)) * Math.cos(rad(p.lon)), Math.cos(rad(p.lat)) * Math.sin(rad(p.lon)), Math.sin(rad(p.lat))], A = v(a), B = v(b), w = d / 3440.065, r = [];
  for (let i = 0; i <= n; i++) { const t = i / n, p = Math.sin((1 - t) * w) / Math.sin(w), q = Math.sin(t * w) / Math.sin(w), [x, y, z] = A.map((c, k) => c * p + B[k] * q); r.push({ lat: deg(Math.atan2(z, Math.hypot(x, y))), lon: deg(Math.atan2(y, x)) }); }
  return r;
}
function ring(c, nm) { const d = nm / 3440.065, la = rad(c.lat), r = []; for (let i = 0; i <= 72; i++) { const t = rad(i * 5), y = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(t)); r.push({ lat: deg(y), lon: c.lon + deg(Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(y))) }); } return r; }
function mapData(f) {
  const o = f.o, e = etopsOf(f), known = [o.from, o.to, ...o.altns], ok = p => p && isFinite(p.lat) && isFinite(p.lon) && (p.lat || p.lon);
  const at = a => ok(a) ? a : known.find(k => k.icao === a.icao && ok(k)) || AP[a.icao];
  const pts = [{ ...o.from, ttot: 0 }, ...o.wps], D = { o, pts, e: null };
  if (e) {
    // still-air speed after an engine failure, taken from the diversions in the plan
    const sp = (e.etp || []).flatMap(p => p.dt > 0 ? p.apt.map(a => a.dist / (p.dt / 3600) - (a.wc || 0)) : []).filter(v => v > 250 && v < 520), tas = sp.length ? sp.reduce((a, b) => a + b, 0) / sp.length : 400, rule = num(e.rule);
    D.e = { etp: (e.etp || []).filter(ok), entry: ok(e.entry) ? e.entry : null, exit: ok(e.exit) ? e.exit : null, alts: (e.alts || []).map(a => ({ ...a, p: at(a) })).filter(a => a.p), tas, rule };
    const { entry: a, exit: b } = D.e; if (a && b && b.time > a.time) D.e.seg = [a, ...pts.filter(p => p.ttot > a.time && p.ttot < b.time), b];
  }
  return D;
}
function mapFit(f, w, h) {
  const o = f.o, ref = o.from.lon, P = [o.from, ...o.wps, o.to, ...o.altns], xs = P.map(p => mx(near180(p.lon, ref))), ys = P.map(p => my(p.lat)), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys);
  const L = 95, R = 55, U0 = Math.min(100, h / 5), D = 60; // room for the buttons and labels
  MV.z = Math.max(2, Math.min(9, Math.log2(Math.min((w - L - R) / Math.max(b - a, 1e-4), (h - U0 - D) / Math.max(d - c, 1e-4)) / 256)));
  const s = 256 * 2 ** MV.z; MV.x = (a + b) / 2 - (L - R) / 2 / s; MV.y = (c + d) / 2 - (U0 - D) / 2 / s;
}
const wq3 = () => !!S.set.map?.globe; // 3D globe instead of the flat map, on the Map and on the Weather page, see globe.js
const viewBtn = a => `<div class="m3" role="group" aria-label="Map view"><button data-a="${a}" data-k="" aria-pressed="${!wq3()}">2D</button><button data-a="${a}" data-k="1" aria-pressed="${wq3()}">3D</button></div>`;
function mapPage(f) {
  setTimeout(() => mapMount(f));
  return `<div class="mp${wq3() ? ' gl' : ''}${S.set.map?.light ? ' mpl' : ''}" id="mp" tabindex="0" role="application" aria-label="Route map ${esc(f.o.from.icao)} to ${esc(f.o.to.icao)}. Arrow keys move, plus and minus zoom."><div class="mt"></div><div class="ms"></div><div class="mr"></div><svg></svg>
<div class="ml">${viewBtn('mapView')}${LAYERS.filter(l => l[0] !== 'etops' || etopsOf(f)).map(([k, t]) => [k, k === 'etops' && etpOnly(f) ? 'ETP' : t]).map(([k, t]) => `<button data-a="mapLayer" data-k="${k}" aria-pressed="${layerOn(k)}">${t}</button>`).join('')}<button data-a="mapLayer" data-k="light" aria-pressed="${!!S.set.map?.light}">Light</button><div class="sb2" hidden>${sigBar('at mid flight')}</div></div>
<div class="mz"><button data-a="mapZoom" data-d="1" aria-label="Zoom in">+</button><button data-a="mapZoom" data-d="-1" aria-label="Zoom out">−</button><button data-a="mapZoom" data-d="0" aria-label="Show the whole route">⤢</button></div><div class="mi" hidden></div><div class="mx" hidden></div><div class="mw" hidden>No background map. The route is still shown.</div>
<div class="mc">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors<span class="ma"></span> · Not for real world navigation</div></div>`;
}
let mapDraw = () => { };
function tilePaint(V, w, h, draw, { el: box, tiles, max, url, key, ok, bad }) { // V = view (centre x, y and zoom z); shared with wxpage.js
  if (!url) { for (const i of tiles.values()) { i.onload = i.onerror = null; i.remove(); } tiles.clear(); return; }
  const z = Math.max(0, Math.min(max, Math.round(V.z))), N = 2 ** z, s = 256 * 2 ** (V.z - z), x0 = V.x * N * s - w / 2, y0 = V.y * N * s - h / 2, want = new Set();
  for (let y = Math.max(0, Math.floor(y0 / s)); y <= Math.min(N - 1, Math.floor((y0 + h) / s)); y++) for (let x = Math.floor(x0 / s); x <= Math.floor((x0 + w) / s); x++) {
    const k = key + '|' + z + '/' + x + '/' + y; want.add(k); if (tiles.has(k)) continue;
    const i = new Image(); i.alt = ''; i.draggable = false; i.onload = () => { i.ok = 1; ok?.(); draw(); }; i.onerror = () => { i.ok = 1; i.style.visibility = 'hidden'; bad?.(); draw(); };
    Object.assign(i, { tz: z, tx: x, ty: y, src: url(z, ((x % N) + N) % N, y) }); tiles.set(k, i); box.append(i);
  }
  const ready = [...want].every(k => tiles.get(k).ok); // old zoom level stays below until the new one is complete
  for (const [k, i] of tiles) {
    if (!want.has(k) && (ready || i.tz === z || !i.ok)) { i.onload = i.onerror = null; i.remove(); tiles.delete(k); continue; }
    const M = 2 ** i.tz, q = 256 * 2 ** (V.z - i.tz), l = Math.round(i.tx * q - V.x * M * q + w / 2), t = Math.round(i.ty * q - V.y * M * q + h / 2), r = Math.round((i.tx + 1) * q - V.x * M * q + w / 2), b = Math.round((i.ty + 1) * q - V.y * M * q + h / 2);
    i.style.cssText += `;left:${l}px;top:${t}px;width:${r - l}px;height:${b - t}px;z-index:${i.tz === z ? 1 : 0}`;
  }
}
function mapGest(el, pan, zoom, tap) { // mouse, touch and keyboard; shared with wxpage.js
  const P = new Map(); let moved = 0, gap = 0; const local = ev => { const r = el.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }, ui = ev => ev.target.closest('button,a,.mi');
  el.addEventListener('pointerdown', ev => { if (ui(ev) || ev.button > 0) return; P.set(ev.pointerId, local(ev)); try { el.setPointerCapture(ev.pointerId); } catch (x) { /* pointer already gone */ } if (P.size === 1) moved = 0; else { const [a, b] = [...P.values()]; gap = Math.hypot(a[0] - b[0], a[1] - b[1]); moved = 99; } });
  el.addEventListener('pointermove', ev => {
    const o = P.get(ev.pointerId); if (!o) return; const c = local(ev), k = P.size; P.set(ev.pointerId, c); moved += Math.abs(c[0] - o[0]) + Math.abs(c[1] - o[1]);
    pan((c[0] - o[0]) / k, (c[1] - o[1]) / k);
    if (k === 2) { const [a, b] = [...P.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap > 10 && g > 10) zoom(Math.log2(g / gap), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = g; }
  });
  const up = ev => { if (!P.delete(ev.pointerId)) return; if (ev.type === 'pointerup' && moved < 8 && !P.size) { tap(...local(ev)); } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', ev => { ev.preventDefault(); const [x, y] = local(ev); zoom(Math.max(-1, Math.min(1, -ev.deltaY * (ev.deltaMode ? .05 : .0025))), x, y); }, { passive: false });
  el.addEventListener('dblclick', ev => { if (!ui(ev)) zoom(1, ...local(ev)); });
  el.addEventListener('keydown', ev => { if (ev.target !== el) return; const k = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[ev.key]; if (k) { ev.preventDefault(); pan(...k); } else if (ev.key === '+' || ev.key === '=') zoom(1); else if (ev.key === '-') zoom(-1); });
}
// Route layers of the flight plan: ETOPS, alternates, direct, route, aerodromes and waypoints. The same on the Map and on the Weather page, flat and on the globe.
// c: X, Y and path of the view, label and free (places not taken yet), box, hit (points for a tap), w, h, on(layer)
function routeArt(f, D, n, { X, Y, path, label, free, box, hit, w, h, on, pick }) {
  const { o, pts, e } = D, line = (ps, c) => `<path class="${c}" d="${path(ps.slice(1).flatMap((p, i) => { const g = gcLine(ps[i], p); return i ? g.slice(1) : g; }))}"/>`; let g = '', top = '';
  const ets = e && on('etops');
  if (ets) for (const a of e.alts) { if (e.rule > 60) g += `<path class="rg b" d="${path(ring(a.p, e.tas * e.rule / 60))}"/>`; g += `<path class="rg" d="${path(ring(a.p, e.tas))}"/>`; }
  if (on('dir')) g += line([o.from, o.to], 'dr');
  if (on('altn')) for (const p of o.altns) g += line([o.to, p], 'al');
  g += line(pts, 'rh') + line(pts, 'rt0'); if (ets && e.seg) g += line(e.seg, 'es');
  const spot = (p, d) => { const x = X(p), y = Y(p); hit.push([x, y, d]); return [x, y]; };
  for (const p of [o.from, o.to, ...(on('altn') ? o.altns : []), ...(ets ? [...e.alts.map(a => a.p), ...e.etp] : [])]) box.push([X(p) - 7, Y(p) - 7, 14, 14]);
  const apt = (p, c, d) => { const [x, y] = spot(p, d); top += `<circle class="ap ${c}" cx="${x}" cy="${y}" r="7"/>` + label(p, p.icao, c, 1); };
  apt(o.from, 'dep', ['a', o.from, 'Departure']); apt(o.to, 'arr', ['a', o.to, 'Destination']);
  if (on('altn')) o.altns.forEach(p => apt(p, 'alt', ['a', p, 'Alternate']));
  if (ets) {
    e.alts.filter(a => ![o.from, o.to, ...(on('altn') ? o.altns : [])].some(q => q.icao === a.icao)).forEach(a => apt({ ...a.p, icao: a.icao }, 'era', ['a', { ...a.p, icao: a.icao }, `ETOPS alternate, suitable ${a.from}–${a.to} UTC`]));
    e.etp.forEach((p, i) => { const [x, y] = spot(p, ['e', p, 'ETP' + (i + 1)]); top += `<circle class="et" cx="${x}" cy="${y}" r="6"/>` + label(p, 'ETP' + (i + 1), 'et', 1); });
    [[e.entry, 'ENTRY'], [e.exit, 'EXIT']].forEach(([p, t]) => { if (!p) return; const [x, y] = spot(p, ['n', p, 'ETOPS ' + t.toLowerCase()]); top += `<rect class="en" x="${x - 5}" y="${y - 5}" width="10" height="10"/>` + label(p, t, 'en', 0); });
  }
  if (on('wpt')) { let lx = -99, ly = -99; const shown = []; o.wps.slice(0, -1).forEach((p, i) => { const x = X(p), y = Y(p); if (x < -20 || y < -20 || x > w + 20 || y > h + 20 || Math.hypot(x - lx, y - ly) < 9 && pick !== p) return; lx = x; ly = y; hit.push([x, y, ['w', p, i]]); shown.push([p, x, y]); g += `<g class="wp1${i <= n.last ? ' done' : ''}"><circle cx="${x}" cy="${y}" r="7"/><path d="M${x} ${y - 4}l3.6 6.4h-7.2z"/></g>`; }); for (const [, x, y] of shown) box.push([x - 7, y - 7, 14, 14]); for (const [p, x, y] of shown) { const W = p.id.length * 7 + 4; for (const [a, b] of [[10, -8], [-W - 10, -8], [-W / 2, 9], [-W / 2, -24]]) if (free(x + a, y + b, W, 14)) { g += `<text class="wt" x="${x + a + 2}" y="${y + b + 11}">${esc(p.id)}</text>`; break; } } }
  if (on('apt')) for (const p of AIRPORTS) { if ([o.from, o.to, ...o.altns].some(q => q.icao === p.icao)) continue; const x = X(p), y = Y(p); if (x < 0 || y < 0 || x > w || y > h) continue; hit.push([x, y, ['a', p, 'Aerodrome']]); g += `<circle class="oa" cx="${x}" cy="${y}" r="4"/>`; if (free(x + 6, y - 7, 34, 14)) g += `<text class="ot" x="${x + 7}" y="${y + 4}">${p.icao}</text>`; }
  return { g, top };
}
// Text of the box for a point of the route: [kind, point, more]
function mapTip([k, p, x], n) {
  const r = k === 'w' ? n.rows[x] : null, row = (a, v) => `<div><span>${a}</span><b>${v}</b></div>`;
  return `<h3>${esc(k === 'w' ? p.id : k === 'a' ? p.icao : x)}</h3><p>${esc(k === 'w' ? p.name && p.name !== p.id ? p.name : p.awy || 'DCT' : k === 'a' ? (p.name ? p.name + ' · ' : '') + x : k === 'e' ? p.apt.map(a => a.icao).join(' / ') : 'Limit of the ETOPS segment')}</p>` +
      (k === 'w' ? row('Airway', esc(p.awy || 'DCT')) + row('Level', 'FL' + z(p.fl, 3)) + row('ETA', hm(r.eta) + ' UTC') + row('Expected fuel', n0(r.efob) + ' kg') + (p.ws ? row('Wind', z(p.wd, 3) + '° / ' + Math.round(p.ws) + ' kt') : '') : k === 'e' ? row('After take-off', dur(p.time)) + row('Fuel on board', n0(p.fob) + ' kg') + row('Fuel required', n0(p.need) + ' kg') + p.apt.map(a => row('To ' + esc(a.icao), n0(a.dist) + ' NM')).join('') : k === 'n' ? row('After take-off', dur(p.time)) : '') + `<div class="num mu">${pos(p.lat, p.lon)}</div>`;
}
function mapMount(f) {
  const el = $('#mp'); if (!el) return; const D = mapData(f), T = el.querySelector('.mt'), G = el.querySelector('svg'), tiles = new Map(), ref = f.o.from.lon, n = nav(f); let w = 0, h = 0, raf = 0, hit = [], areas = [], good = 0; MV.pick = null; const gl = wq3() ? MV.gl ??= globeNew(12) : null, cvs = gl && ['.mt', '.ms', '.mr'].map(c => el.querySelector(c).appendChild(document.createElement('canvas')));
  const X = p => gl ? gl.px(p)[0] : (mx(near180(p.lon, ref)) - MV.x) * 256 * 2 ** MV.z + w / 2, Y = p => gl ? gl.px(p)[1] : (my(p.lat) - MV.y) * 256 * 2 ** MV.z + h / 2;
  const path = ps => { if (gl) return gl.str(gl.cut(ps)); let q = ''; ps.forEach((p, i) => { q += (i ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(p).toFixed(1); }); return q; };
  const base = { el: T, tiles, max: 12, url: TILE, key: '', ok: () => { good++; el.querySelector('.mw').hidden = true; }, bad: () => { if (!good) el.querySelector('.mw').hidden = false; } };
  const radar = { el: el.querySelector('.mr'), tiles: new Map(), max: 7 }, rain = { el: el.querySelector('.ms'), tiles: new Map(), max: 6 };
  function background() {
    if (gl) { gl.tiles(cvs[0], tiles, { url: TILE, key: '', max: 12, base: 1, draw, ok: base.ok, bad: base.bad }); for (const [cv, l, key, url] of [[cvs[1], rain, WX.sat?.time, layerOn('sat') && WX.sat && satUrl], [cvs[2], radar, WX.rad?.path, layerOn('rad') && WX.rad && radUrl]]) if (url) gl.tiles(cv, l.tiles, { url, key, max: l.max, draw }); else gl.pic(cv); return; }
    tilePaint(MV, w, h, draw, base);
    tilePaint(MV, w, h, draw, { ...radar, key: WX.rad?.path || '', url: layerOn('rad') && WX.rad ? radUrl : null });
    tilePaint(MV, w, h, draw, { ...rain, key: WX.sat?.time || '', url: layerOn('sat') && WX.sat ? satUrl : null });
  }
  function weather() { // times, credits and the second row of buttons
    wxLoad(f.id + '|' + f.o.gen, sigMid(f)); const l = wxNote(), b = el.querySelector('.mx'), s = layerOn('sig'), row = el.querySelector('.sb2'); b.hidden = !l.length; b.innerHTML = l.map(x => `<div>${esc(x)}</div>`).join('');
    el.querySelector('.ma').innerHTML = wxCredit(); row.hidden = !s; if (s) row.querySelector('.sv').textContent = dz(WX.v);
  }
  function overlay() {
    const box = []; let g = '', top = ''; hit = [];
    const free = (x, y, W, H) => { if (box.some(b => x < b[0] + b[2] && x + W > b[0] && y < b[1] + b[3] && y + H > b[1])) return false; box.push([x, y, W, H]); return true; };
    const label = (p, t, c, force) => { // try four sides, keep the first free one
      const W = t.length * 7.6 + 10, x = X(p), y = Y(p); if (x < -80 || y < -40 || x > w + 80 || y > h + 40) return '';
      for (const [a, b] of [[-W / 2, -29], [-W / 2, 11], [11, -9], [-W - 11, -9]]) if (free(x + a, y + b, W, 18)) return `<g class="lb ${c}"><rect x="${x + a}" y="${y + b}" width="${W}" height="18" rx="3"/><text x="${x + a + W / 2}" y="${y + b + 13.5}">${esc(t)}</text></g>`;
      return force ? `<g class="lb ${c}"><rect x="${x - W / 2}" y="${y - 29}" width="${W}" height="18" rx="3"/><text x="${x}" y="${y - 15.5}">${esc(t)}</text></g>` : '';
    };
    const st = [30, 20, 10, 5, 2, 1, .5].find(s => s / 360 * 256 * 2 ** MV.z < 150) || .5, S0 = 256 * 2 ** MV.z, L0 = (MV.x - w / 2 / S0) * 360 - 180, L1 = (MV.x + w / 2 / S0) * 360 - 180, B0 = unmy(MV.y + h / 2 / S0), B1 = unmy(MV.y - h / 2 / S0), nm = (v, a, b) => { v = Math.round(v * 10) / 10; return Math.abs(v) + '°' + (v < 0 ? b : v > 0 ? a : ''); };
    if (gl) g += gl.ball() + gl.grid([30, 20, 10, 5, 2, 1, .5].find(s => rad(s) * gl.V.R < 170) || .5);
    else for (let v = Math.ceil(L0 / st) * st; v <= L1; v += st) { const x = (mx(v) - MV.x) * S0 + w / 2; g += `<path class="gr" d="M${x} 0V${h}"/><text class="gt" x="${x + 3}" y="${h - 24}">${nm(((v + 540) % 360) - 180, 'E', 'W')}</text>`; }
    if (!gl) for (let v = Math.ceil(B0 / st) * st; v <= B1; v += st) { const y = (my(v) - MV.y) * S0 + h / 2; g += `<path class="gr" d="M0 ${y}H${w}"/><text class="gt" x="${w - 5}" y="${y - 4}" text-anchor="end">${nm(v, 'N', 'S')}</text>`; }
    const sx = layerOn('sig') ? sigShapes(ref, gl ? gl.px : p => [(mx(p.lon) - MV.x) * S0 + w / 2, (my(p.lat) - MV.y) * S0 + h / 2], w, h, 105, gl?.cut) : null; areas = sx?.ar || []; if (sx) g += sx.g;
    { const a = routeArt(f, D, n, { X, Y, path, label, free, box, hit, w, h, on: layerOn, pick: MV.pick }); g += a.g; top += a.top; }
    if (sx) { let q = ''; for (const s of sx.lb) for (const p of s.at) { if (gl && gl.px(p)[2] < .5) continue; const t = label(p, s.t, 'sx ' + s.c, 0); if (t) { q += t; hit.push([X(p), Y(p), ['s', p, s.i]]); const m = t.match(/x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)/); hit.push([+m[1] + m[3] / 2, +m[2] + 9, ['s', p, s.i]]); break; } } g += q; }
    if (MV.pick) top += `<circle class="pk" cx="${X(MV.pick)}" cy="${Y(MV.pick)}" r="12"/>`;
    G.setAttribute('viewBox', `0 0 ${w} ${h}`); G.innerHTML = g + top;
  }
  function draw() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (!el.isConnected) return; const a = el.clientWidth, b = el.clientHeight; if (!a || !b) return; w = a; h = b; if (MV.id !== f.id + '|' + f.o.gen) { MV.id = f.id + '|' + f.o.gen; MV.pick = null; mapFit(f, w, h); if (gl) gl.fit0 = ''; } if (gl) { gl.size(w, h); if (gl.fit0 !== MV.id || Math.abs(w - gl.fw) > 60) { gl.fit0 = MV.id; gl.fw = w; fitGl(1); } } weather(); background(); overlay(); }); }
  const fitGl = wide => gl.fit([f.o.from, ...f.o.wps, f.o.to, ...f.o.altns], w, h, wide);
  function zoom(d, x = w / 2, y = h / 2) { if (gl) { gl.zoom(d, x, y); return draw(); } const s = 256 * 2 ** MV.z, z = Math.max(2, Math.min(12, MV.z + d)), t = 256 * 2 ** z; MV.x += (x - w / 2) * (1 / s - 1 / t); MV.y += (y - h / 2) * (1 / s - 1 / t); MV.z = z; draw(); }
  function pan(dx, dy) { if (gl) { gl.pan(dx, dy); return draw(); } const s = 256 * 2 ** MV.z; MV.x -= dx / s; MV.y = Math.max(0, Math.min(1, MV.y - dy / s)); draw(); }
  function info(d) {
    const b = el.querySelector('.mi'); b.hidden = !d; MV.pick = d ? d[1] : null; MV.sx = d?.[0] === 's'; draw(); if (!d) return; const [k, p, x] = d, row = (a, v) => `<div><span>${a}</span><b>${v}</b></div>`;
    if (k === 's') { b.innerHTML = `<h3>${esc(x.h)}</h3><p>${esc(x.s)}</p>${x.r.map(q => row(q[0], esc(q[1]))).join('')}<div class="num mu">${pos(p.lat, ((p.lon + 540) % 360) - 180)}</div>`; return; }
    b.innerHTML = mapTip(d, n);
  }
  mapGest(el, pan, zoom, (x, y) => { const q = hit.map(t => [Math.hypot(t[0] - x, t[1] - y), t[2]]).sort((a, b) => a[0] - b[0])[0]; if (q && q[0] < 22) return info(q[1]); const s = sigAt(areas, x, y), k = 256 * 2 ** MV.z; info(s.length ? ['s', gl ? gl.inv(x, y) : { lat: unmy(MV.y + (y - h / 2) / k), lon: (MV.x + (x - w / 2) / k) * 360 - 180 }, { h: 'SIGWX', s: 'Valid ' + dz(WX.v), r: s.map(a => [a.t, a.v]) }] : null); });
  mapDraw = d => { if (d === 0) { if (gl) fitGl(); else mapFit(f, w, h); draw(); } else if (d) zoom(d); else draw(); };
  new ResizeObserver(draw).observe(el); draw();
}
const sigClose = () => { if (!MV.sx) return; MV.sx = false; MV.pick = null; const b = $('#mp .mi'); if (b) b.hidden = true; }; // the box would show the forecast before the change
act.sigLayer = e => { sigClose(); const k = e.dataset.k, m = S.set.map ??= {}; m['s' + k] = !sigOn(k); e.setAttribute('aria-pressed', m['s' + k]); save(); mapDraw(); };
act.sigTime = e => { if ($('#wm')) return act.wqTime(e); sigClose(); const d = +e.dataset.d, f = F(); WX.v = d ? WX.v + d * HR : sigMid(f); mapDraw(); };
act.mapView = e => { (S.set.map ??= {}).globe = !!e.dataset.k; save(); render(); $(`#mp .m3 [data-k="${e.dataset.k}"]`)?.focus(); };
act.mapZoom = e => mapDraw(+e.dataset.d);
act.mapLayer = e => { if (e.dataset.k === 'sig') sigClose(); const k = e.dataset.k, m = S.set.map ??= {}; m[k] = k === 'light' ? !m.light : !layerOn(k); e.setAttribute('aria-pressed', m[k]); $('#mp').classList.toggle('mpl', !!m.light); save(); mapDraw(); };
TABS.map = () => [['route', 'Map'], ['charts', 'Terminal charts']]; TABS.map.free = true;
PAGES.map = (f, t) => t === 'charts' ? chartsPage(f) : f ? mapPage(f) : needFlight();
