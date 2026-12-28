// Highest take-off weight for the runway and the latest METAR (RTOW), with the take-off calculators of the performance pages (user, 2026-12-27).
// Shared by vGIA (acceptance, load sheet) and the home page (booking: the load has to fit). An estimate for simulation; obstacles as far as the AIP Indonesia gives them (rwydata.js).
'use strict';
// Runways of rwydata.js: { id: { tora, lda, slope, ix: [[name, metres from the start]], ob: [[metres after the runway end, height in ft above it]] } }, empty for other aerodromes
const RWM = {};
function rwyMore(icao) {
  if (RWM[icao]) return RWM[icao]; const o = RWM[icao] = {}, l = ('\n' + (window.RWYDATA || '')).split('\n' + icao + '|')[1]?.split('\n')[0], two = s => s ? s.split('+').map(q => q.split('/').map((v, i, a) => isNaN(v) ? v : +v)) : [];
  if (l) for (const q of l.split(';')) { const [id, tora, lda, slope, ix, ob] = q.split(','); o[id] = { tora: +tora, lda: +lda, slope: +slope, ix: two(ix), ob: two(ob) }; } return o;
}
// Named intersections of rwyix.js for aerodromes that rwydata.js has none for: { id: [[name, metres from the start]] }
function ixMore(icao) {
  const l = ('\n' + (window.RWYIX || '')).split('\n' + icao + '|')[1]?.split('\n')[0]; return l ? Object.fromEntries(l.split(';').map(q => { const [id, ix] = q.split(','); return [id, ix.split('+').map(v => { const [n, m] = v.split('/'); return [n, +m]; })]; })) : {};
}
// Obstacle limit in t of the Boeing calculators. len = runway used, f and c = field and climb limit. The climb limit is the weight with 2.4 % on one engine; the net path (0.8 % less) has to pass 35 ft above each obstacle
function obsLim(ob, len, f, c) {
  if (!ob?.length || !(f > 0)) return Infinity; const ok = w => { const g = 0.107 * c / w - 0.083 - 0.008, run = len * Math.min(1, w / f) ** 2.2; return ob.every(([d, h]) => (len + d - run) * g >= h * 0.3048); };
  let lo = f * 0.4, hi = Math.min(f, c); if (ok(hi)) return Infinity; while (hi - lo > 0.05) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } return lo;
}
function rtowMet(m) { // wind, temperature, QNH and rain of a METAR; null without a temperature
  m = String(m || '').split(/ (?:TEMPO|BECMG|NOSIG|RMK)\b/)[0]; const t = m.match(/\s(M?\d{2})\/(?:M?\d{2})?(?:\s|$)/); if (!t) return null;
  const w = m.match(/\b(\d{3}|VRB)(\d{2,3})(?:G\d{2,3})?(KT|MPS)\b/), q = m.match(/\bQ(\d{4})\b/), a = m.match(/\bA(\d{4})\b/), z = m.match(/\b\d{2}(\d{4})Z\b/);
  return { oat: +t[1].replace('M', '-'), wd: !w || w[1] === 'VRB' ? null : +w[1], ws: w ? Math.round(w[2] * (w[3] === 'MPS' ? 1.944 : 1)) : 0, qnh: q ? +q[1] : a ? Math.round(a[1] / 100 * 33.8639) : 1013, wet: /\s[+-]?(?:SH|TS)?(?:RA|DZ)\b/.test(m), at: z ? z[1] : '' };
}
function rtowRwys(icao) { // [{ id, len, elev, slope, ob }] of all runway ends
  const l = ('\n' + (window.RWYDB || '')).split('\n' + icao + '|')[1]?.split('\n')[0].split('|'); if (!l) return [];
  const m = rwyMore(icao); return l[3].split(';').flatMap(q => { const [a, b, len] = q.split(','); return [a, b].map(id => ({ id, len: m[id]?.tora ?? +len, elev: +l[2], slope: m[id]?.slope || 0, ob: m[id]?.ob })); }).filter(r => r.len);
}
// x: type, icao, metar, reg, mtow (structural), rwy (planned runway, taken when its tailwind is 10 kt at most). Answer: { w, code, rwy, met } or null when it cannot be worked out
const RTC = new Map(); // answers already worked out: the pages ask at every drawing
function rtowOf(x) {
  const k = [x.type, x.icao, x.metar, x.reg, x.mtow, x.rwy].join('|'); if (!RTC.has(k)) { if (RTC.size > 60) RTC.clear(); RTC.set(k, rtowNew(x)); } return RTC.get(k);
}
function rtowNew(x) {
  const met = rtowMet(x.metar), T = x.mtow, out = []; if (!met || !T) return null; const wet = met.wet ? 'Wet' : 'Dry';
  for (const r of rtowRwys(x.icao)) {
    const hw = met.wd == null ? 0 : Math.round(met.ws * Math.cos((met.wd - parseInt(r.id) * 10) * Math.PI / 180)), i = { elev: r.elev, qnh: met.qnh, oat: met.oat, hw, len: r.len, slope: r.slope, ob: r.ob, cond: wet, w: 0, atm: 'NONE', mtow: T, ac: 'AUTO', ai: 'OFF' }, l = [];
    if (hw < -10) continue;
    if (/^A33[239]$|^A345$/.test(x.type)) { const q = A330.calc({ ...i, type: x.type, apt: x.icao, rwy: r.id, ice: 'Off', air: 'On', conf: 'OPT', tow: 150000, thr: 'TOGA', flex: null, clb: 'CL' }); if (q.mtow) l.push([q.mtow, q.mlim]); }
    else if (x.type === 'B77W') for (const flap of [5, 15, 20]) { const q = B777.calc({ ...i, flap, r: 0, cg: 25 }); if (!q.error) l.push([q.lim, q.code]); }
    else if (x.type === 'B738' || x.type === 'B38M') { const M = x.type === 'B738' ? B738 : B38M; for (const flap of M.FLAPS) { const q = M.calc({ ...i, flap: +flap, rating: M.rating(x.reg), sfp: M.sfp(x.reg), cg: 22 }); if (!q.error) l.push([q.lim, q.code]); } }
    const b = l.sort((a, c) => c[0] - a[0])[0]; if (b) out.push({ w: b[0] >= T ? T : Math.floor(b[0] / 100) * 100, code: b[0] >= T ? 'STRUCTURAL' : String(b[1]).split(' and ')[0].toUpperCase(), rwy: r.id, hw, met });
  }
  const wind = out.filter(r => r.hw >= -2), l = wind.length ? wind : out; // into the wind, unless the plan has another runway
  return out.find(r => r.rwy === x.rwy) || l.sort((a, b) => b.w - a.w || b.hw - a.hw)[0] || null;
}
// Load of a booking that keeps the aircraft below the RTOW: cargo stays behind first, then up to half of the baggage, and only then passengers (user, 2026-12-27; half by Claude). Take-off fuel = trip plus two holding hours (wide-body), as in the company OFPs. kg = weight of a passenger with baggage, 84 kg domestic or 100 kg; the answer has the new one
function rtowFit(x) { // x: type, w (RTOW), dow, ms (block time), pax, cargo, kg
  const T = FLEET[x.type]; if (!T || !x.w || !x.dow || !x.ms || x.pax == null) return { pax: x.pax, cargo: x.cargo };
  const h = Math.max(.5, x.ms / 36e5 - .4), fuel = T.ff * h + T.hold * (T.ff > 3000 ? 2 : 1.6), room = Math.max(0, x.w - x.dow - fuel), low = x.kg - (x.kg < 90 ? 6 : 10), kg = x.pax ? Math.max(low, Math.min(x.kg, Math.floor(room / x.pax))) : x.kg, pax = Math.min(x.pax, Math.floor(room / kg)); return { pax, kg, cargo: Math.floor(Math.min(x.cargo || 0, room - pax * kg) / 10) * 10 };
}
// The flight in vGIA: METAR of the departure aerodrome, read again when older than 15 min while the aircraft is at the gate
const RTM = {};
function rtowF(f, ask) {
  if (f.closed || f.t.out || !f.o?.from?.icao) return null; const i = f.o.from.icao, c = RTM[i] ||= { at: 0, m: '' }, T = typeOf(f);
  if (ask && Date.now() - c.at > 9e5 && f.std - Date.now() < 864e5) { c.at = Date.now(); wqMetar(i).then(j => { if (!j.metar || j.metar === c.m) return; c.m = j.metar; if (!dlg && !typing()) render(); }).catch(() => {}); }
  try { return rtowOf({ type: f.type, icao: i, metar: c.m || f.o.from.metar, reg: f.reg, mtow: T.mtow, rwy: f.to?.rwy || f.o.from.rwy }); } catch (e) { return null; }
}
const rtowTxt = (f, r) => `RTOW ${n0(r.w)} kg for runway ${r.rwy} at ${f.o.from.icao} (${r.code.toLowerCase()}, ${r.met.oat} °C, QNH ${r.met.qnh}${r.met.wet ? ', wet' : ''}${r.met.at ? `, METAR ${r.met.at}Z` : ''})`;
