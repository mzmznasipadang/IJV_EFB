// OCC: map of all active IJV flights, flight list and telex through Hoppie's ACARS. Loaded after occ.js, before home.js.
// Live data: api/live on the own server (deploy/worker.js), which reads the flight map of the vAMSYS Operations API. The key of that API stays on the server.
// Squawk: vAMSYS does not give it. It comes from the public flight lists of VATSIM and IVAO, for flights with the same call sign near the same position.
// Weather layers: js/wx.js and the aerodromes of js/airports.js of vGIA (/gia/), so that both maps are the same.
// Telex: api/telex on the own server talks to Hoppie with the codes of the airline, so that any number of staff can be on duty and all see the same messages.
'use strict';
const TXKEY = 'ijv-telex-1';
const OM = { x: .82, y: .5, z: 4, fit: false, l: [], at: 0, sample: false, err: '', sel: 0, hov: 0, telex: false, to: '', text: '', on: '', busy: false, poll: 0, polled: 0, perr: '', hid: 0, timer: 0, wt: false, sqs: {}, sqe: '', em: '' }; // centre in world units 0..1, zoom, flights
const TX = (() => { const l = read0(TXKEY); return Array.isArray(l) ? l.filter(m => Date.now() - m.at < 864e5) : []; })(); // messages of the last 24 hours: { id, at, out, cs, text, net, st, by, seen }
function read0(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }

// ---- flights ----
const omPack = (f, names) => { // one flight of the vAMSYS flight map
  const p = f.progress || {}, b = f.booking || {}, a = x => ({ icao: x?.icao || x?.identifier || '', name: x?.name || '', lat: +x?.lat, lon: +x?.lon }), u = f.pilot?.username || '', n = v => v == null || v === '' || isNaN(+v) ? null : +v;
  return { id: f.bookingId, cs: String(b.callsign || b.flightNumber || '').toUpperCase(), from: a(f.departureAirport), to: a(f.arrivalAirport), user: u, name: names?.[u] || u, rank: f.pilot?.rank?.abbreviation || '', type: f.aircraft?.name || f.aircraft?.code || '', reg: f.aircraft?.registration || '', phase: p.currentPhase || '', lat: n(p.latitude ?? p.location?.lat), lon: n(p.longitude ?? p.location?.lon), alt: n(p.altitude), gs: n(p.groundSpeed), hdg: n(p.magneticHeading) || 0, dist: n(p.routeDistance), rem: n(p.distanceRemaining), ete: String(p.timeRemaining || '').slice(0, 5), net: b.network || '' };
};
// ---- squawk ----
const EMG = { 7500: 'Hijack', 7600: 'Radio failure', 7700: 'Emergency' }, omEm = f => EMG[f?.sq] || '';
const SQ = [
  ['VATSIM', 'https://data.vatsim.net/v3/vatsim-data.json', j => j.pilots.map(p => [p.callsign, p.transponder, p.latitude, p.longitude])],
  ['IVAO', 'https://api.ivao.aero/v2/tracker/whazzup', j => j.clients.pilots.map(p => [p.callsign, p.lastTrack?.transponder, p.lastTrack?.latitude, p.lastTrack?.longitude])]];
function sqSet() { // puts the codes on the flights; a list older than 5 minutes no longer counts
  if (OM.sample) return; for (const f of OM.l) {
    f.sq = ''; for (const [net] of SQ) { const s = OM.sqs[net]; if (!s || Date.now() - s.at > 3e5 || f.net && !f.net.toUpperCase().includes(net)) continue;
      const q = s.l.find(p => p[0] === f.cs && (!ok2(f) || !isFinite(p[2]) || omDist(f, { lat: +p[2], lon: +p[3] }) < 150)); if (q && q[1] != null && q[1] !== '') f.sq = String(q[1]).padStart(4, '0'); } // 150 NM: the position of vAMSYS can be some minutes old
  }
}
async function sqLoad() {
  if (OM.sample || !OM.l.length) { OM.sqe = ''; return; } const bad = [];
  await Promise.all(SQ.map(async ([net, url, pick]) => {
    if (!OM.l.some(f => !f.net || f.net.toUpperCase().includes(net))) return;
    try { const r = await fetch(url, { signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error('no data'); const cs = new Set(OM.l.map(f => f.cs)); OM.sqs[net] = { at: Date.now(), l: pick(await r.json()).map(p => [String(p[0] || '').toUpperCase(), ...p.slice(1)]).filter(p => cs.has(p[0])) }; } catch (e) { bad.push(net); }
  })); OM.sqe = bad.join(' and '); sqSet();
}
function omSample() { // made-up flights that move slowly, on the own computer only, until the server gives real ones
  const A = { WIII: ['Soekarno-Hatta', -6.13, 106.66], WADD: ['I Gusti Ngurah Rai', -8.75, 115.17], WAMM: ['Sam Ratulangi', 1.55, 124.93], WSSS: ['Changi', 1.36, 103.99], OEJN: ['King Abdulaziz', 21.68, 39.16], RJTT: ['Haneda', 35.55, 139.78] }, ap = k => ({ icao: k, name: A[k][0], lat: A[k][1], lon: A[k][2] });
  return [['TEST01', 'WIII', 'WADD', 'Boeing 737-800', 'PK-TS1', 90, .1], ['TEST02', 'WAMM', 'WIII', 'Boeing 737-8', 'PK-TS2', 190, .45], ['TEST03', 'WIII', 'OEJN', 'Boeing 777-300ER', 'PK-TS3', 560, .3], ['TEST04', 'RJTT', 'WIII', 'Airbus A330-900', 'PK-TS4', 440, .6], ['TEST05', 'WSSS', 'WIII', 'Airbus A330-300', 'PK-TS5', 95, 0]].map(([cs, f, t, type, reg, min, s], i) => {
    const from = ap(f), to = ap(t), k = s ? (s + Date.now() / 6e4 / min) % 1 : 0, l = omLine(from, to, 100), p = l[Math.floor(k * 100)], q = l[Math.min(100, Math.floor(k * 100) + 1)], d = omDist(from, to), r = Math.round(min * (1 - k)), ph = !k ? 'Boarding' : k < .1 ? 'Climbing' : k > .88 ? 'Descending' : 'Cruising';
    return { id: 'S' + i, cs, from, to, user: 'TEST', name: 'Sample pilot ' + (i + 1), rank: i % 2 ? 'FO' : 'CPT', type, reg, phase: ph, lat: p.lat, lon: p.lon, alt: !k ? 30 : ph === 'Cruising' ? 36000 : 17000, gs: !k ? 0 : ph === 'Cruising' ? 455 : 320, hdg: omHdg(p, k ? q : l[1]), dist: d, rem: d * (1 - k), ete: p2(r / 60) + ':' + p2(r % 60), net: ['VATSIM', 'IVAO', ''][i % 3], sq: ['2201', '3431', '', '7700', ''][i] };
  });
}
async function omLoad(hand) {
  if (OM.busy) return; OM.busy = true; let sample = false;
  try {
    const key = H.how === 'va' ? await VA.key() : '', r = await fetch('api/live', { cache: 'no-store', headers: key ? { Authorization: 'Bearer ' + key } : {} }), j = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(j?.data)) { if (LOCALHOST && r.status === 404) sample = true; else throw new Error(r.status === 403 ? 'The server did not accept your staff sign-in' : r.status === 503 || r.status === 404 ? 'Live flights are not set up on the server yet' : j?.error === 'key' ? 'vAMSYS does not accept the API key of the server' : 'vAMSYS gives no live flights at the moment'); }
    OM.l = sample ? fwSample(omSample()) : j.data.map(f => ({ ...omPack(f, j.names), efb: j.efb?.[f.bookingId] || null })); OM.at = sample ? Date.now() : j.at || Date.now(); OM.sample = sample; OM.err = ''; sqSet();
  } catch (e) { OM.err = e instanceof TypeError ? 'No connection' : e.message; if (OM.sample) { OM.l = []; OM.sample = false; } if (hand) toast(OM.err); }
  OM.busy = false; if (OM.sel && !OM.l.some(f => f.id === OM.sel)) { if (!OM.text) OM.sel = 0; }
  omShow(); if (!OM.err) { await sqLoad(); omShow(); }
}
const omOpen = () => !!$('#om') && !$('#occ').hidden;
function omTimer() { clearTimeout(OM.timer); OM.timer = setTimeout(async () => { if (!omOpen()) return; if (!document.hidden) await fwLoad(); omTimer(); }, OM.sample ? 10000 : 60000); }

// ---- geometry ----
const omR = d => d * Math.PI / 180, omD = r => r * 180 / Math.PI, omX = lon => (lon + 180) / 360, omY = lat => { const s = Math.sin(omR(Math.max(-85, Math.min(85, lat)))); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const omDist = (a, b) => { const p = omR(a.lat), q = omR(b.lat); return 3440.065 * 2 * Math.asin(Math.sqrt(Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(omR(b.lon - a.lon) / 2) ** 2)); };
const omHdg = (a, b) => { const p = omR(a.lat), q = omR(b.lat), d = omR(b.lon - a.lon); return Math.round((omD(Math.atan2(Math.sin(d) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(d))) + 360) % 360); };
function omLine(a, b, n = 48) { // great circle
  const v = p => [Math.cos(omR(p.lat)) * Math.cos(omR(p.lon)), Math.cos(omR(p.lat)) * Math.sin(omR(p.lon)), Math.sin(omR(p.lat))], A = v(a), B = v(b), w = omDist(a, b) / 3440.065; if (w < 1e-5) return Array(n + 1).fill(a);
  return Array.from({ length: n + 1 }, (_, i) => { const p = Math.sin((1 - i / n) * w) / Math.sin(w), q = Math.sin(i / n * w) / Math.sin(w), [x, y, z] = A.map((c, k) => c * p + B[k] * q); return { lat: omD(Math.atan2(z, Math.hypot(x, y))), lon: omD(Math.atan2(y, x)) }; });
}

// ---- layers ---- the same as on the map of vGIA, without the ones that need the flight plan
const WXURL = 'gia/wx.php', near180 = (lon, ref) => { while (lon - ref > 180) lon -= 360; while (lon - ref < -180) lon += 360; return lon; };
const OM_LAYERS = [['dir', 'Direct'], ['apt', 'Airports'], ...WXLAYERS], layerOn = k => !!H.map?.[k], sigOn = k => H.map?.['s' + k] ?? ['CB', 'TURB', 'JET'].includes(k), omLight = () => H.map?.light ?? mcTheme() === 'light';
const sigNow = () => Math.round(Date.now() / (3 * HR)) * 3 * HR, mapDraw = () => omDraw(), omUnY = y => omD(Math.atan(Math.sinh(Math.PI * (1 - 2 * y))));

// ---- page ----
const ok2 = p => p && isFinite(p.lat) && isFinite(p.lon) && p.lat != null && p.lon != null && !(p.lat === 0 && p.lon === 0), omNum = v => v == null ? '–' : Math.round(v).toLocaleString('en-US').replace(/,/g, ' ');
const omGround = f => f.gs != null && f.gs < 50, omLevel = f => f.alt == null ? '–' : f.alt >= 18000 ? 'FL' + String(Math.round(f.alt / 100)).padStart(3, '0') : omNum(f.alt) + ' ft', omSel = () => OM.l.find(f => f.id === OM.sel);
const omPilot = f => esc(f.name) + (f.rank ? ', ' + esc(f.rank) : '');
function omPage() {
  return `<div class="omw"><div id="om" tabindex="0" role="application" aria-label="Map of the active flights. Arrow keys move, plus and minus zoom. The same flights are in the list below."><div class="omt"></div><div class="ms"></div><div class="mr"></div><svg aria-hidden="true"><g class="omx"></g><g class="oml"></g><g class="omg"></g></svg><div class="omh" hidden></div>
<div class="ol">${OM_LAYERS.map(([k, t]) => `<button data-a="omLayer" data-k="${k}" aria-pressed="${layerOn(k)}">${t}</button>`).join('')}<button data-a="omLayer" data-k="light" aria-pressed="${omLight()}">Light</button><div class="sb2" hidden>${sigBar('now')}</div><div class="onw"><button class="ome" data-a="omEmg" role="alert" hidden></button><div class="omn" role="status"></div></div></div><div class="omk" hidden></div><div class="mx" hidden></div>
<div class="omz"><button data-a="omZoom" data-k="1" aria-label="Zoom in">+</button><button data-a="omZoom" data-k="-1" aria-label="Zoom out">−</button><button data-a="omZoom" data-k="0" aria-label="Show all flights">⤢</button></div><div class="omc">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors<span class="ma"></span></div></div><aside id="omp" aria-label="Selected flight" hidden></aside></div>
<div class="card" id="omf"></div>`;
}
let omDraw = () => { };
function omMount() {
  const el = $('#om'), T = el.querySelector('.omt'), svg = el.querySelector('svg'), L = svg.querySelector('.oml'), G = svg.querySelector('.omg'), K = svg.querySelector('.omx'); let w = 0, h = 0, raf = 0, hit = [], areas = [], pick = null;
  const S = () => 256 * 2 ** OM.z, lon = v => { while (v < -70) v += 360; return v; }, X = p => (omX(lon(p.lon)) - OM.x) * S() + w / 2, Y = p => (omY(p.lat) - OM.y) * S() + h / 2; // the map runs from 70 W eastwards to 70 W
  const path = l => { let q = '', x0 = null; for (const p of l) { const x = X(p); q += (x0 == null || Math.abs(x - x0) > S() / 2 ? 'M' : 'L') + x.toFixed(1) + ' ' + Y(p).toFixed(1); x0 = x; } return q; };
  function fit() {
    const P = OM.l.filter(ok2), xs = P.map(p => omX(lon(p.lon))), ys = P.map(p => omY(p.lat)); if (!P.length) { Object.assign(OM, { x: omX(114), y: omY(0), z: Math.max(2, Math.min(5, Math.log2(w / 256 / .16))) }); return; }
    const a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys); OM.z = Math.max(2, Math.min(6, Math.log2(Math.min((w - 160) / Math.max(b - a, 1e-4), (h - 120) / Math.max(d - c, 1e-4)) / 256))); OM.x = (a + b) / 2; OM.y = (c + d) / 2;
  }
  const base = { el: T, tiles: new Map(), max: 10, key: '', url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png` }, radar = { el: el.querySelector('.mr'), tiles: new Map(), max: 7 }, rain = { el: el.querySelector('.ms'), tiles: new Map(), max: 6 };
  function background() {
    tileLayer(base);
    tileLayer({ ...radar, key: WX.rad?.path || '', url: layerOn('rad') && WX.rad ? radUrl : null });
    tileLayer({ ...rain, key: WX.sat?.time || '', url: layerOn('sat') && WX.sat ? satUrl : null });
  }
  function tileLayer({ el: box, tiles, max, url, key }) {
    if (!url) { for (const i of tiles.values()) { i.onload = i.onerror = null; i.remove(); } tiles.clear(); return; }
    const z = Math.max(0, Math.min(max, Math.round(OM.z))), N = 2 ** z, s = 256 * 2 ** (OM.z - z), x0 = OM.x * N * s - w / 2, y0 = OM.y * N * s - h / 2, want = new Set();
    for (let y = Math.max(0, Math.floor(y0 / s)); y <= Math.min(N - 1, Math.floor((y0 + h) / s)); y++) for (let x = Math.floor(x0 / s); x <= Math.floor((x0 + w) / s); x++) {
      const k = key + '|' + z + '/' + x + '/' + y; want.add(k); if (tiles.has(k)) continue; const i = new Image(); i.alt = ''; i.draggable = false; i.onload = () => { i.ok = 1; draw(); }; i.onerror = () => { i.ok = 1; i.style.visibility = 'hidden'; draw(); };
      Object.assign(i, { tz: z, tx: x, ty: y, src: url(z, ((x % N) + N) % N, y) }); tiles.set(k, i); box.append(i);
    }
    const ready = [...want].every(k => tiles.get(k).ok);
    for (const [k, i] of tiles) {
      if (!want.has(k) && (ready || i.tz === z || !i.ok)) { i.onload = i.onerror = null; i.remove(); tiles.delete(k); continue; }
      const M = 2 ** i.tz, q = 256 * 2 ** (OM.z - i.tz), l = Math.round(i.tx * q - OM.x * M * q + w / 2), t = Math.round(i.ty * q - OM.y * M * q + h / 2), r = Math.round((i.tx + 1) * q - OM.x * M * q + w / 2), b = Math.round((i.ty + 1) * q - OM.y * M * q + h / 2);
      i.style.cssText += `;left:${l}px;top:${t}px;width:${r - l}px;height:${b - t}px;z-index:${i.tz === z ? 1 : 0}`;
    }
  }
  function weather() { // times, credits and the second row of buttons; the forecast time follows the clock until it is changed by hand
    wxLoad(OM.wt ? WX.id : 'occ' + sigNow(), sigNow()); const l = wxNote(), b = el.querySelector('.mx'), s = layerOn('sig'), row = el.querySelector('.sb2'); b.hidden = !l.length; b.innerHTML = l.map(x => `<div>${esc(x)}</div>`).join('');
    el.querySelector('.ma').innerHTML = wxCredit(); row.hidden = !s; if (s) row.querySelector('.sv').textContent = dz(WX.v);
  }
  function overlay() { // grid, aerodromes and SIGWX, below the flights
    let g = ''; hit = []; areas = []; const box = OM.l.filter(ok2).map(f => [X(f) - 28, Y(f) - 16, 56, 52]), s = S();
    const free = (x, y, W, H) => { if (box.some(b => x < b[0] + b[2] && x + W > b[0] && y < b[1] + b[3] && y + H > b[1])) return false; box.push([x, y, W, H]); return true; };
    const st = [30, 20, 10, 5, 2, 1, .5].find(v => v / 360 * s < 150) || .5, L0 = (OM.x - w / 2 / s) * 360 - 180, L1 = (OM.x + w / 2 / s) * 360 - 180, B0 = omUnY(OM.y + h / 2 / s), B1 = omUnY(OM.y - h / 2 / s), nm = (v, a, b) => { v = Math.round(v * 10) / 10; return Math.abs(v) + '°' + (v < 0 ? b : v > 0 ? a : ''); };
    for (let v = Math.ceil(L0 / st) * st; v <= L1; v += st) { const x = (omX(v) - OM.x) * s + w / 2; g += `<path class="gr" d="M${x} 0V${h}"/><text class="gt" x="${x + 3}" y="${h - 24}">${nm(((v + 540) % 360 + 360) % 360 - 180, 'E', 'W')}</text>`; }
    for (let v = Math.ceil(B0 / st) * st; v <= B1; v += st) { const y = (omY(v) - OM.y) * s + h / 2; g += `<path class="gr" d="M0 ${y}H${w}"/><text class="gt" x="${w - 5}" y="${y - 4}" text-anchor="end">${nm(v, 'N', 'S')}</text>`; }
    const sx = layerOn('sig') ? sigShapes(110, p => [(omX(p.lon) - OM.x) * s + w / 2, (omY(p.lat) - OM.y) * s + h / 2], w, h) : null; if (sx) { areas = sx.ar; g += sx.g; }
    if (layerOn('apt')) for (const p of window.AIRPORTS || []) { const x = X(p), y = Y(p); if (x < 0 || y < 0 || x > w || y > h) continue; hit.push([x, y, { h: p.icao, s: p.name + ' · Aerodrome', r: [] }]); g += `<circle class="oa" cx="${x}" cy="${y}" r="4"/>`; if (free(x + 6, y - 7, 34, 14)) g += `<text class="ot" x="${x + 7}" y="${y + 4}">${p.icao}</text>`; }
    if (sx) for (const q of sx.lb) for (const p of q.at) {
      const W = q.t.length * 7.6 + 10, x = (omX(p.lon) - OM.x) * s + w / 2, y = (omY(p.lat) - OM.y) * s + h / 2; if (x < -80 || y < -40 || x > w + 80 || y > h + 40) continue;
      const o = [[-W / 2, -29], [-W / 2, 11], [11, -9], [-W - 11, -9]].find(([a, b]) => free(x + a, y + b, W, 18)); if (!o) continue;
      g += `<g class="lb sx ${q.c}"><rect x="${x + o[0]}" y="${y + o[1]}" width="${W}" height="18" rx="3"/><text x="${x + o[0] + W / 2}" y="${y + o[1] + 13.5}">${esc(q.t)}</text></g>`; hit.push([x, y, q.i, 1], [x + o[0] + W / 2, y + o[1] + 9, q.i, 1]); break;
    }
    K.innerHTML = g;
  }
  function info(d, wx) { pick = d ? wx ? 'sx' : 'ap' : null; const b = el.querySelector('.omk'); b.hidden = !d; if (d) b.innerHTML = `<h3>${esc(d.h)}</h3><p>${esc(d.s)}</p>${d.r.map(q => `<div><span>${esc(q[0])}</span><b>${esc(q[1])}</b></div>`).join('')}`; }
  function lines() { // route of the selected flight and of the one under the mouse; layer Direct: of all flights
    const all = layerOn('dir') ? OM.l.filter(f => f.id !== OM.sel && f.id !== OM.hov && ok2(f.from) && ok2(f.to)).map(f => `<path class="dr" d="${path(ok2(f) ? [...omLine(f.from, f), ...omLine(f, f.to)] : omLine(f.from, f.to))}"/>`).join('') : '';
    L.innerHTML = all + [...new Set([OM.sel, OM.hov])].map(id => OM.l.find(f => f.id === id)).filter(f => f && ok2(f)).map(f => (ok2(f.from) ? `<path class="dn" d="${path(omLine(f.from, f))}"/>` : '') + (ok2(f.to) ? `<path class="td" d="${path(omLine(f, f.to))}"/>` : '') + [f.from, f.to].filter(ok2).map(p => `<circle cx="${X(p)}" cy="${Y(p)}" r="5"/><text x="${X(p) + 9}" y="${Y(p) + 4}">${esc(p.icao)}</text>`).join('')).join('');
  }
  function planes() {
    G.innerHTML = OM.l.filter(ok2).sort((a, b) => !!omEm(a) - !!omEm(b)).map(f => `<g class="pl${omGround(f) ? ' gd' : ''}${f.id === OM.sel ? ' on' : ''}${omEm(f) ? ' em' : ''}" data-a="omPick" data-k="${esc(f.id)}" transform="translate(${X(f).toFixed(1)} ${Y(f).toFixed(1)})"><circle r="19"/><path transform="rotate(${+f.hdg || 0}) scale(1.25) translate(-12 -12)" d="M12 1.500c-1 0-1.700 1.200-1.700 2.700V9L2.500 14v2l7.800-2.300V19L8 20.700V22l4-1.100 4 1.100v-1.300L13.700 19v-5.300l7.800 2.300v-2l-7.800-5V4.200c0-1.500-.7-2.700-1.700-2.700z"/><text y="32">${esc(f.cs)}${omEm(f) ? ' ' + f.sq : ''}</text></g>`).join('');
  }
  function hover() {
    const b = el.querySelector('.omh'), f = OM.l.find(x => x.id === OM.hov); b.hidden = !f; if (!f) return;
    b.innerHTML = `<b>${esc(f.cs)}</b><span>${esc(f.from.icao)} → ${esc(f.to.icao)}</span><span>${omPilot(f)}</span>${omEm(f) ? `<span class="emt">Squawk ${f.sq} · ${omEm(f)}</span>` : ''}`; const x = X(f), y = Y(f), W = b.offsetWidth, K = b.offsetHeight; b.style.left = Math.max(6, Math.min(w - W - 6, x - W / 2)) + 'px'; b.style.top = (y - K - 24 < 6 ? y + 40 : y - K - 24) + 'px';
  }
  function draw() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (!el.isConnected || !el.clientWidth) return; w = el.clientWidth; h = el.clientHeight; if (!OM.fit && OM.at) { OM.fit = true; fit(); } svg.setAttribute('viewBox', `0 0 ${w} ${h}`); el.classList.toggle('lt', omLight()); el.querySelector('[data-k=light]').setAttribute('aria-pressed', omLight()); if (OM.wx) { OM.wx = 0; if (pick === 'sx') info(null); } weather(); background(); overlay(); lines(); planes(); hover(); }); }
  function zoom(d, x = w / 2, y = h / 2) { const s = S(), z = Math.max(2, Math.min(11, OM.z + d)), t = 256 * 2 ** z; OM.x += (x - w / 2) * (1 / s - 1 / t); OM.y += (y - h / 2) * (1 / s - 1 / t); OM.z = z; draw(); }
  function pan(dx, dy) { OM.x -= dx / S(); OM.y = Math.max(0, Math.min(1, OM.y - dy / S())); draw(); }
  let moved = 0; const P = new Map(), at = ev => { const r = el.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }; let gap = 0;
  el.addEventListener('pointerdown', ev => { if (ev.target.closest('button,a,.pl,.omk') || ev.button > 0) return; P.set(ev.pointerId, at(ev)); moved = P.size === 1 ? 0 : 99; try { el.setPointerCapture(ev.pointerId); } catch (e) { /* pointer already gone */ } if (P.size === 2) { const [a, b] = [...P.values()]; gap = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  el.addEventListener('pointermove', ev => { const o = P.get(ev.pointerId); if (!o) return; const c = at(ev), k = P.size; P.set(ev.pointerId, c); moved += Math.abs(c[0] - o[0]) + Math.abs(c[1] - o[1]); pan((c[0] - o[0]) / k, (c[1] - o[1]) / k); if (k === 2) { const [a, b] = [...P.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap > 10 && g > 10) zoom(Math.log2(g / gap), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = g; } });
  el.addEventListener('pointercancel', ev => P.delete(ev.pointerId));
  el.addEventListener('pointerup', ev => { // a tap shows the aerodrome or the forecast at this point
    if (!P.delete(ev.pointerId) || moved >= 8 || P.size) return; const [x, y] = at(ev), q = hit.map(t => [Math.hypot(t[0] - x, t[1] - y), t[2], t[3]]).sort((a, b) => a[0] - b[0])[0]; if (q && q[0] < 22) return info(q[1], q[2]);
    const s = sigAt(areas, x, y); info(s.length ? { h: 'SIGWX', s: 'Valid ' + dz(WX.v), r: s.map(a => [a.t, a.v]) } : null, 1);
  });
  G.addEventListener('pointerover', ev => { const g = ev.target.closest('.pl'); if (!g || ev.pointerType === 'touch' || P.size) return; OM.hov = OM.l.find(f => String(f.id) === g.dataset.k)?.id || 0; lines(); hover(); });
  G.addEventListener('pointerout', ev => { if (ev.relatedTarget?.closest?.('.pl')) return; OM.hov = 0; lines(); hover(); });
  el.addEventListener('wheel', ev => { ev.preventDefault(); zoom(Math.max(-1, Math.min(1, -ev.deltaY * (ev.deltaMode ? .05 : .0025))), ...at(ev)); }, { passive: false });
  el.addEventListener('dblclick', ev => { if (!ev.target.closest('button,a,.pl,.omk')) zoom(1, ...at(ev)); });
  el.addEventListener('keydown', ev => { if (ev.target !== el) return; const k = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[ev.key]; if (k) { ev.preventDefault(); pan(...k); } else if (ev.key === '+' || ev.key === '=') zoom(1); else if (ev.key === '-') zoom(-1); });
  omDraw = d => { if (d === 'see') { const f = omSel(); if (f && ok2(f) && innerWidth > 860) { const x = X(f), y = Y(f), r = w - 400; const top = Math.min(170, h / 3); if (x > r || x < 40 || y < top || y > h - 60) pan(x > r || x < 40 ? r / 2 - x : 0, y < top || y > h - 60 ? h / 2 - y : 0); } } else if (d === 0) { fit(); draw(); } else if (d) zoom(d); else draw(); };
  new ResizeObserver(draw).observe(el); omShow(); fwLoad().then(omTimer);
}
function omShow() { // everything that follows the flights; the text being typed is left alone
  if (!omOpen()) return; const n = $('.omn'); n.hidden = !(OM.sample || OM.err || OM.at && !OM.l.length); n.className = 'omn' + (OM.sample ? ' smp' : ''); n.textContent = OM.err || (OM.sample ? 'SAMPLE FLIGHTS – NOT REAL' : 'No active flights at the moment');
  const em = OM.l.filter(omEm), et = em.map(f => `${f.cs} squawks ${f.sq} · ${omEm(f)}`).join('   '), eb = $('.ome'); if (OM.em !== et || eb.hidden !== !et || !eb.textContent) { OM.em = et; eb.hidden = !et; eb.textContent = et; }
  $('#omf').innerHTML = `<div class="omb"><h2>${OM.l.length} ${OM.sample ? 'sample' : 'live'} flight${OM.l.length === 1 ? '' : 's'}</h2><span>${OM.at ? 'Updated ' + hm(OM.at) + ' UTC' + (OM.sqe ? ' · no squawk from ' + OM.sqe : '') : 'Loading…'}</span><button class="btn s" data-a="omLoad">Update</button></div>${OM.l.length ? `<div class="tw"><table><thead><tr><th>Callsign</th><th>Pilot</th><th>From</th><th>To</th><th>Aircraft</th><th>Time left</th><th>Distance left</th><th>Status</th><th>Squawk</th><th>Network</th></tr></thead><tbody>${[...OM.l].sort((a, b) => !!omEm(b) - !!omEm(a) || a.cs.localeCompare(b.cs)).map(f => { const k = f.dist > 0 && f.rem != null ? Math.max(0, Math.min(100, 100 - f.rem / f.dist * 100)) : 0; return `<tr data-a="omPick" data-k="${esc(f.id)}" class="${f.id === OM.sel ? 'on ' : ''}${omEm(f) ? 'em' : ''}" style="--k:${k.toFixed(0)}%"><td><button>${esc(f.cs)}</button>${txMark(txUn(f.cs))}</td><td>${omPilot(f)}</td><td>${esc(f.from.icao)}</td><td>${esc(f.to.icao)}</td><td>${esc(f.type)}<small>${esc(f.reg)}</small></td><td>${esc(f.ete) || '–'}</td><td>${f.rem == null ? '–' : omNum(f.rem) + ' NM'}</td><td>${esc(f.phase) || '–'}</td><td>${esc(f.sq) || '–'}${omEm(f) ? `<small>${omEm(f)}</small>` : ''}</td><td>${esc(f.net) || '–'}</td></tr>`; }).join('')}</tbody></table></div>` : ''}`;
  omInfo(); omDraw(); fwShow();
}

// ---- selected flight and telex ----
const station = () => H.station || 'IJVOPS'; // sender name, chosen by the staff member; the default is the same as in worker.mjs and in the current EFB
const omClean = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 .,:/()?+'-]+/g, ' ').replace(/ +/g, ' ').trim();
function omPanel() { // builds the panel for another flight or another view
  const f = omSel(), e = $('#omp'); if (!e) return; e.hidden = !f; if (!f) return omDraw();
  e.innerHTML = `<div class="oph"><b>${esc(f.cs)}</b><button data-a="omClose" aria-label="Close">×</button></div><div id="omi"></div>${!OM.telex ? `<button class="btn p" data-a="omTelex">${txUn(f.cs) ? 'Read telex' + txMark(txUn(f.cs)) : 'Send telex'}</button>` : omForm()}`;
  omInfo(); omMsgs(); omState();
}
const omCs = () => OM.l.map(f => `<option value="${esc(f.cs)}">${esc(f.from.icao)} → ${esc(f.to.icao)}</option>`).join(''); // active flights offered in the field To
const omForm = () => `<form id="omx" novalidate><div class="two"><label>From<input id="omfr" value="${esc(station())}" maxlength="10" autocomplete="off" spellcheck="false" placeholder="IJVOPS"></label><label>To<input id="omto" value="${esc(OM.to)}" maxlength="10" autocomplete="off" spellcheck="false" list="omcs" placeholder="Call sign"></label></div><datalist id="omcs">${omCs()}</datalist><p id="omst" role="status"></p><div id="omm" role="log" aria-label="Messages"></div><label>Message<textarea id="omtx" rows="3" maxlength="220" placeholder="Type the telex">${esc(OM.text)}</textarea></label><button class="btn p">Send telex</button></form>`;
function omInfo() {
  const f = omSel(), b = $('#omi'); if (!b || !f) return; const r = (a, v) => `<div><span>${a}</span><b>${v}</b></div>`;
  b.innerHTML = r('Route', `${esc(f.from.icao)} → ${esc(f.to.icao)}`) + r('Pilot', omPilot(f)) + (OM.telex ? '' : r('IJV ID', esc(f.user)) + r('Aircraft', `${esc(f.type)}<br>${esc(f.reg)}`) + r('Status', esc(f.phase) || '–') + r('Altitude', omLevel(f)) + r('Ground speed', f.gs == null ? '–' : f.gs + ' kt') + r('Time left', esc(f.ete) || '–') + r('Distance left', f.rem == null ? '–' : omNum(f.rem) + ' NM') + r('Squawk', omEm(f) ? `<span class="emt">${f.sq} · ${omEm(f)}</span>` : esc(f.sq) || '–') + r('Network', esc(f.net) || 'Offline'));
}
function omMsgs() { const b = $('#omm'); if (!b) return; const l = TX.filter(m => m.cs === OM.to); b.innerHTML = l.map(m => `<div class="${m.out ? 'ot' : 'in'}"><small>${m.out ? 'Sent' + (m.by ? ' by ' + esc(m.by) : '') + (m.st ? ' as ' + esc(m.st) : '') : 'Received' + (m.st ? ' for ' + esc(m.st) : '')} ${hm(m.at)} UTC</small>${esc(m.text)}</div>`).join(''); b.hidden = !l.length; b.scrollTop = b.scrollHeight; txSeen(); }
const omFake = () => OM.sample && OM.l.some(f => f.cs === OM.to);
function omState(t) { const b = $('#omst'); if (!b) return; b.textContent = t || (omFake() ? 'Sample flight: nothing can be sent.' : OM.on === 'yes' ? OM.to + ' is online on Hoppie.' : OM.on === 'no' ? OM.to + ' is not online on Hoppie. Sending is possible when the pilot logs on.' : OM.on === 'wait' ? 'Checking Hoppie…' : OM.on); $('#omx .btn').disabled = omFake() || OM.on === 'no' || OM.on === 'wait' || OM.on === 'send'; }
async function txApi(q = '', body) { // staff only, checked by the server with the vAMSYS key
  if (H.how !== 'va') throw new Error('Telex works in the online EFB only'); let r;
  try { r = await fetch('api/telex' + q, { cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key() }, signal: AbortSignal.timeout(25000), ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) }); } catch (e) { throw new Error('No connection to the server'); }
  const j = await r.json().catch(() => null); if (r.ok && j) return j; throw new Error(r.status === 403 ? 'The server did not accept your staff sign-in' : r.status === 503 || r.status === 404 ? 'Telex is not set up on the server yet' : j?.error || 'The server gives no answer');
}
async function omPing() { // is this call sign logged on?
  const cs = OM.to; if (!cs || !OM.telex || omFake()) return omState(); OM.on = 'wait'; omState(); let r;
  try { r = (await txApi('?ping=' + encodeURIComponent(cs))).nets.length ? 'yes' : 'no'; } catch (e) { r = e.message; } if (cs === OM.to) { OM.on = r; omState(); }
}
function txSave() { try { localStorage.setItem(TXKEY, JSON.stringify(TX.slice(-200))); } catch (e) { /* shown on the page only */ } }
function txMerge(l) { // new messages of the server; an answer by any staff member makes the telexes before it read
  const known = new Set(TX.map(m => m.id)), add = l.filter(m => !known.has(m.id)).map(m => ({ ...m })); while (TX[0] && Date.now() - TX[0].at > 864e5) TX.shift(); if (!add.length) return;
  TX.push(...add); TX.sort((a, b) => a.at - b.at); for (const m of add) if (m.out) for (const x of TX) if (!x.out && x.cs === m.cs && x.at <= m.at) x.seen = 1;
  txSave(); omMsgs(); txShow(); const n = add.filter(m => !m.out && !m.seen).at(-1); if (n) txAlert(n);
}
const standby = () => H.standby !== false; // on = telexes are received on every page of the home page, not only in OCC
const txOn = () => H.how === 'va' && !!H.src && isStaff() && (standby() || !$('#occ').hidden || TX.some(m => m.out && Date.now() - m.at < 72e5));
async function omPoll() { // telexes of the pilots; the server decides when Hoppie is asked
  clearTimeout(OM.poll); if (!txOn()) { OM.poll = 0; txState(); return; }
  try { const j = await txApi('?st=' + encodeURIComponent(station())); if (!OM.poll) return; txMerge(j.data); OM.ls = j.ls || []; lsLog(); OM.polled = j.at; OM.perr = j.err; } catch (e) { OM.perr = e.message; }
  txState(); if (OM.poll) OM.poll = setTimeout(omPoll, 30000); // 0 = signed out while waiting for the answer
}
function txAlert(m) { // sound, and a notification of the computer when the page is not in front
  try { const a = txAlert.a ??= new AudioContext(); a.resume(); [[880, 0], [1175, .18]].forEach(([f, t]) => { const o = a.createOscillator(), g = a.createGain(), s = a.currentTime + t; o.frequency.value = f; g.gain.setValueAtTime(.0001, s); g.gain.exponentialRampToValueAtTime(.2, s + .02); g.gain.exponentialRampToValueAtTime(.0001, s + .3); o.connect(g).connect(a.destination); o.start(s); o.stop(s + .32); }); } catch (e) { /* no sound in this browser */ }
  if (document.hidden && window.Notification?.permission === 'granted') try { const n = new Notification('Telex from ' + m.cs, { body: m.text, tag: 'ijv-telex-' + m.cs, icon: 'img/favicon.png' }); n.onclick = () => { window.focus(); n.close(); STAFF_ACT.txGo({ dataset: { k: m.cs } }); }; } catch (e) { /* phones allow it for installed pages only */ }
}
const txListen = () => { if (!OM.poll && txOn()) OM.poll = setTimeout(omPoll, 500); txHome(); };
function txHome() { // line below the staff icons
  const e = $('#txh'); if (!e) return; e.hidden = !isStaff() || !H.src; e.classList.toggle('bad', standby() && !!OM.perr);
  e.textContent = H.how !== 'va' ? 'Telex works in the online EFB only.' : !standby() ? 'Telex standby is off. Switch it on in Settings.' : OM.perr ? 'Telex is not received. ' + OM.perr : `Telex standby as ${station()}` + (OM.polled ? `, last check ${hm(OM.polled)}Z` : '');
}
const txSettings = () => !isStaff() ? '' : `<button class="row lk" data-a="standby" aria-pressed="${standby()}"><span>Telex standby</span><em>${standby() ? 'On' : 'Off'}</em></button>${window.Notification ? `<button class="row lk" data-a="txAsk"><span>Notifications of this computer</span><em>${{ granted: 'Allowed', denied: 'Blocked in the browser' }[Notification.permission] || 'Allow'}</em></button>` : ''}`;

// ---- telex page: all conversations of the last 24 hours. A new telex shows on every page: banner, number on the tab, on the OCC icon and in the title of the window
const txUn = cs => TX.filter(m => !m.out && !m.seen && (!cs || m.cs === cs)).length, txMark = n => n ? `<span class="bdg" title="New telex">${n}</span>` : '';
// tabs of the page: ACARS = conversations, Loadsheet = log of the load sheets that the server sends by itself (user, 2026-12-26)
const txTabs = () => `<nav class="txn" aria-label="Telex">${[['', 'ACARS'], ['/loadsheet', 'Loadsheet']].map(([k, t]) => `<button class="${k === (OM.tab || '') ? 'on' : ''}" data-a="stGo" data-k="occ/telex${k}"${k === (OM.tab || '') ? ' aria-current="page"' : ''}>${t}</button>`).join('')}</nav>`;
const LSST = { wait: 'Waiting', sent: 'Sent', late: 'Not sent', err: 'Not sent', off: 'Cancelled' };
function lsLog() {
  const e = $('#lsl'); if (!e) return; const l = [...OM.ls || []].reverse();
  e.innerHTML = l.length ? `<div class="lsw"><table><thead><tr><th>Status</th><th>Call sign</th><th>Signed</th><th>Sent</th><th>Message</th></tr></thead><tbody>${l.map(m => `<tr><td><b class="ls-${esc(m.st)}">${LSST[m.st] || ''}</b>${m.why ? `<small>${esc(m.why)}</small>` : ''}</td><td><b>${esc(m.cs)}</b><small>${esc(m.by)}</small></td><td>${hm(m.made)} UTC</td><td>${m.sent ? `${hm(m.sent)} UTC<small>${esc(m.net)}</small>` : '–'}</td><td><pre>${esc(m.text)}</pre></td></tr>`).join('')}</tbody></table></div>` : `<p>${H.how !== 'va' ? 'The log works in the online EFB only.' : OM.polled ? 'No load sheets in the last 24 hours. A load sheet appears here when a pilot has signed it in vGIA.' : 'Loading…'}</p>`;
}
const txPage = () => OM.tab ? txTabs() + '<section class="card"><h2>Loadsheets</h2><div id="lsl"></div><p>Load sheets of the last 24 hours. The server sends them 30 to 50 seconds after the pilot has signed.</p></section>' : txTabs() + '<div class="txw"><section class="card"><h2>Messages</h2><div id="txl"></div><p id="txs" role="status"></p></section><section class="card" id="txt"></section></div>';
function txList() {
  const e = $('#txl'); if (!e) return; const l = new Map(); for (const m of TX) l.set(m.cs, m);
  e.innerHTML = l.size ? [...l].sort((a, b) => b[1].at - a[1].at).map(([cs, m]) => `<button data-a="txPick" data-k="${esc(cs)}"${cs === OM.to ? ' class="on" aria-current="true"' : ''}><b>${esc(cs)}${txMark(txUn(cs))}</b><small>${hm(m.at)} UTC</small><span>${m.out ? (m.by && m.by !== ijvId() ? esc(m.by) : 'You') + ': ' : ''}${esc(m.text)}</span></button>`).join('') : '<p>No messages in the last 24 hours. Use New telex, or select a flight on the Live Map.</p>';
}
function txThread() { // the same form as in the panel of the map
  const e = $('#txt'); txList(); lsLog(); txState(); if (!e) return; const f = OM.l.find(x => x.cs === OM.to);
  e.innerHTML = OM.to || OM.fresh ? `<h2>${esc(OM.to) || 'New telex'}${f ? `<em>${esc(f.from.icao)} → ${esc(f.to.icao)} · ${omPilot(f)}</em>` : ''}</h2>${omForm()}` : '<div class="none"><b>No conversation selected</b><span>Select one on the left, or write a new telex.</span></div>'; omMsgs(); omState(); if (OM.to && !OM.on) omPing();
}
function txState() { txHome(); const e = $('#txs'); if (e) e.textContent = H.how !== 'va' ? 'Telex works in the online EFB only.' : OM.perr ? 'Not receiving. ' + OM.perr : `Receiving as ${station()}${OM.polled ? ', last check ' + hm(OM.polled) + ' UTC' : ''}. Hoppie is checked about once a minute.`; }
function txOpen(cs) { if (cs !== OM.to) Object.assign(OM, { text: '', on: '' }); Object.assign(OM, { to: cs, telex: true, fresh: !cs, sel: OM.l.find(f => f.cs === cs)?.id || 0 }); }
function txSeen() { // read = the conversation is open on the screen
  if (!$('#omm') || $('#occ').hidden || document.hidden) return; const l = TX.filter(m => !m.out && !m.seen && m.cs === OM.to); if (!l.length) return; for (const m of l) m.seen = 1; txSave(); txShow();
}
function txShow() {
  const n = isStaff() ? txUn() : 0, m = n && TX.filter(x => !x.out && !x.seen).at(-1); txList();
  document.querySelectorAll('.stb [data-k="occ/telex"],.app[data-a=occ]').forEach(e => { e.querySelector('.bdg')?.remove(); e.insertAdjacentHTML('beforeend', txMark(n)); }); document.title = (n ? `(${n}) ` : '') + 'IJV EFB';
  let b = $('#txb'); if (!b) { b = document.createElement('div'); b.id = 'txb'; b.setAttribute('role', 'alert'); document.body.append(b); }
  b.hidden = !m || m.at <= OM.hid; b.innerHTML = b.hidden ? '' : `<div><b>Telex from ${esc(m.cs)}</b><small>${hm(m.at)} UTC${n > 1 ? ` · ${n} new` : ''}</small><p>${esc(m.text)}</p></div><button data-a="txGo" data-k="${esc(m.cs)}">Open</button><button data-a="txHide" aria-label="Close">×</button>`;
}
document.addEventListener('visibilitychange', txSeen);
window.addEventListener('storage', ev => { if (ev.key !== TXKEY) return; const l = read0(TXKEY); TX.splice(0, TX.length, ...(Array.isArray(l) ? l : [])); omMsgs(); txShow(); }); // another window of the same browser

document.addEventListener('submit', async ev => {
  if (ev.target.id !== 'omx') return; ev.preventDefault(); if ($('#omx .btn').disabled || !isStaff()) return; const to = OM.to, text = omClean(OM.text), from = station();
  if (!/^[A-Z0-9]{3,10}$/.test(from) || !/^[A-Z0-9]{3,10}$/.test(to)) return omState('Call signs have 3 to 10 letters and numbers.'); if (!text) { omState('Type a message first.'); return $('#omtx').focus(); }
  OM.on = 'send'; omState('Sending…');
  const net = (OM.l.find(f => f.cs === to)?.net || TX.findLast(m => m.cs === to)?.net || '').toUpperCase(); // for a call sign that is on both networks
  try { txMerge([(await txApi('', { to, text, net, st: from })).m]); OM.text = ''; const t = $('#omtx'); if (t && to === OM.to) t.value = ''; OM.on = 'Sent to Hoppie. The pilot sees it at the next check of the aircraft.'; txListen(); } catch (e) { OM.on = 'Not sent. ' + e.message; }
  omState();
});
document.addEventListener('input', ev => { const t = ev.target; if (t.id === 'omtx') OM.text = t.value; });
document.addEventListener('change', ev => {
  if (ev.target.id === 'omfr') { // empty = IJVOPS again
    const v = cleanId(ev.target.value); if (v && v !== ijvId() && !/^[A-Z]{3,10}$/.test(v)) { ev.target.value = station(); return omState('The sender name has 3 to 10 letters, or is your IJV ID.'); }
    H.station = v === 'IJVOPS' ? '' : v; save(); ev.target.value = station(); OM.perr = ''; clearTimeout(OM.poll); OM.poll = 0; omState(); txState(); txListen(); return;
  }
  if (ev.target.id === 'omto') { OM.to = omClean(ev.target.value).replace(/[^A-Z0-9]/g, ''); ev.target.value = OM.to; OM.on = ''; omMsgs(); txList(); omPing(); } });
Object.assign(STAFF_ACT, {
  standby: () => { H.standby = !standby(); save(); OM.perr = ''; clearTimeout(OM.poll); OM.poll = 0; txListen(); SHEETS.settings(); $('[data-a=standby]').focus(); },
  txAsk: async () => { if (Notification.permission === 'denied') return toast('Allow notifications for this page in the browser first'); if (Notification.permission === 'default') await Notification.requestPermission(); if (!$('#settings').hidden) SHEETS.settings(); },
  omLayer: e => { const k = e.dataset.k, m = H.map ??= {}; m[k] = k === 'light' ? !omLight() : !layerOn(k); e.setAttribute('aria-pressed', m[k]); if (k === 'sig') OM.wx = 1; save(); omDraw(); },
  sigLayer: e => { const k = e.dataset.k, m = H.map ??= {}; m['s' + k] = !sigOn(k); e.setAttribute('aria-pressed', m['s' + k]); OM.wx = 1; save(); omDraw(); },
  sigTime: e => { const d = +e.dataset.d; OM.wt = !!d; WX.v = d ? WX.v + d * HR : sigNow(); OM.wx = 1; omDraw(); },
  omEmg: () => { const f = OM.l.find(omEm); if (f) STAFF_ACT.omPick({ dataset: { k: String(f.id) } }); },
  omLoad: () => fwLoad(true), omZoom: e => omDraw(+e.dataset.k),
  omPick: e => { const f = OM.l.find(x => String(x.id) === e.dataset.k); if (!f) return; if (f.id !== OM.sel) Object.assign(OM, { sel: f.id, telex: false, to: f.cs, text: '', on: '' }); omPanel(); omShow(); omDraw('see'); $('#omp .btn').focus({ preventScroll: true }); if (innerWidth <= 860) $('#omp').scrollIntoView({ block: 'nearest' }); },
  omClose: () => { Object.assign(OM, { sel: 0, telex: false, text: '' }); omPanel(); omShow(); },
  txNew: async () => { txOpen(''); txThread(); $('#omto')?.focus(); if (Date.now() - (OM.at || 0) > 60000) await omLoad(); const d = $('#omcs'); if (d) d.innerHTML = omCs(); },
  txPick: e => { txOpen(e.dataset.k); txThread(); if (innerWidth <= 860) $('#txt').scrollIntoView({ block: 'nearest' }); },
  txGo: e => { txOpen(e.dataset.k); if (location.hash === '#occ/telex') txThread(); else location.hash = 'occ/telex'; },
  txHide: () => { OM.hid = Date.now(); txShow(); },
  omTelex: () => { OM.telex = true; omPanel(); $('#omtx')?.focus(); omPing(); }
});
