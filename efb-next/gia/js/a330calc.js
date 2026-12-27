// A330 take-off estimate for simulation. Own physical model from public figures (rated thrust, wing area, weights) and textbook
// certification rules. It holds no manufacturer performance database. Obstacles (i.ob) only as far as the AIP gives them.
'use strict';
const A330 = (() => {
  const G = 9.80665, KT = 0.514444, FT = 0.3048, R0 = 1.225;
  const AC = {
    A332: { T: 316000, S: 361.6, AR: 10.06 }, A333: { T: 316000, S: 361.6, AR: 10.06 }, A339: { T: 324000, S: 361.6, AR: 11.3 },
    // A340-500, Trent 556A2 with 260 kN (EASA E.060). Fitted to the public charts of Airbus (Aircraft Characteristics A340-500/-600, 3-3 and 3-4, drawn for the Trent 553 with 248.1 kN):
    // take-off weight within 4 t from 2050 m on, landing distance 21 m (rms). tf = part of the static thrust, mu and lm = braking, cg = drag on the ground, alt = thrust per 1000 ft, gr = gradients for four engines
    A345: { n: 4, T: 260000 * 0.884, S: 437.3, AR: 9.2, gr: [0.03, 0.005], net: 0.01, vmin: { v1: 122, vr: 126, v2: 134 }, mu: 0.35, cg: 0.0186, alt: 0.0203, kv: 0.00106, lm: 1.06, rev: 314000 }
  };
  const CONF = { '1+F': { cl: 1.86, cd: 0.034, g: 0.070 }, 2: { cl: 2.05, cd: 0.034, g: 0.080 }, 3: { cl: 2.2, cd: 0.046, g: 0.092 } };
  // braking friction of the whole aircraft, credit for reversers (m/s²), contaminant depth (mm), density factor
  const SURF = {
    Dry: { mu: 0.37, rev: 0, h: 35 }, Wet: { mu: 0.24, rev: 0.35, h: 15 }, 'Compacted snow': { mu: 0.18, rev: 0.35, h: 15 },
    'Slush 6 mm': { mu: 0.13, rev: 0.35, h: 15, d: 6, k: 0.85 }, 'Slush 13 mm': { mu: 0.13, rev: 0.35, h: 15, d: 13, k: 0.85 },
    'Standing water 6 mm': { mu: 0.12, rev: 0.35, h: 15, d: 6, k: 1 }, 'Standing water 13 mm': { mu: 0.12, rev: 0.35, h: 15, d: 13, k: 1 }
  };
  const VMIN = { v1: 118, vr: 122, v2: 130 }, TRED = 0.25, LAPSE = 0.0072;
  const greenDot = (w, type) => type === 'A345' ? Math.round(227 * Math.sqrt(w / 437.3 / (200000 / 361.6))) : Math.floor(0.6 * w / 1000 + 107); // A340: that of the A330 at the same wing loading
  const vs = (w, c, S = 361.6) => Math.sqrt(2 * w * G / (R0 * S * CONF[c].cl)) / KT;

  function air(i) {
    const pa = i.elev + (1013.25 - i.qnh) * 27.3, p = Math.pow(1 - 6.8756e-6 * pa, 5.2559), rho = R0 * p * 288.15 / (i.oat + 273.15);
    return { pa, rho, tas: Math.sqrt(R0 / rho), tref: 30 - 1.98 * pa / 1000 };
  }
  function context(i) {
    const a = air(i), A = { n: 2, gr: [0.024, 0], net: 0.008, eo: 0.012, vmin: VMIN, mu: 0.37, cg: 0, kv: 0.00108, alt: 0.03, ...AC[i.type] || AC.A339 }, s = SURF[i.cond] || SURF.Dry, hw = i.hw >= 0 ? i.hw * 0.5 : i.hw * 1.5;
    const loss = (i.ice === 'Engine' ? 0.985 : i.ice === 'Engine and wing' ? 0.96 : 1) * (i.air === 'Off' ? 1 : 0.98);
    const rate = t => 1 - LAPSE * Math.max(0, t - a.tref); // thrust kept above the flat-rating temperature
    return { i, a, A, s, hw: hw * KT, loss, rate, thrust: (t, v) => A.T * (1 - A.alt * a.pa / 1000) * rate(t) * loss * (1 - A.kv * v / KT) };
  }
  // distance between two speeds (kt CAS) on the ground; eng = engines running, brake = stopping
  function roll(c, w, conf, t, from, to, eng, brake) {
    const n = Math.max(1, Math.ceil(Math.abs(to - from) / 4)), dv = (to - from) / n; let d = 0, time = 0;
    for (let k = 0; k < n; k++) {
      const v = (from + (k + 0.5) * dv) * KT * c.a.tas, q = 0.5 * c.a.rho * v * v * c.A.S, m = c.s.d && v < 72 ? 1 : 0.6, wet = c.s.d ? 1.0e-5 * c.s.d * c.s.k * v * v * m : 0;
      let acc;
      if (brake) acc = -(c.s.mu * c.A.mu / 0.37 * (G - q * -0.05 / w) + q * 0.13 / w + c.s.rev + wet) - G * c.i.slope / 100;
      else acc = (eng * c.thrust(t, v) - q * (CONF[conf].g + c.A.cg + (eng < c.A.n ? c.A.eo : 0))) / w - 0.017 * Math.max(0, G - q * 0.55 / w) - wet - G * c.i.slope / 100;
      if (!brake && acc <= 0.15) return { d: 1e6, t: 1e4 };
      const dt = Math.abs(dv * KT * c.a.tas / acc); time += dt; d += Math.max(1, v - c.hw) * dt;
    }
    return { d, t: time };
  }
  const gs = (c, v) => Math.max(1, v * KT * c.a.tas - c.hw);
  function climb(c, w, conf, t, v2, gear) { // gross gradient with one engine failed
    const v = v2 * KT * c.a.tas, cl = 2 * w * G / (c.a.rho * v * v * c.A.S), cd = CONF[conf].cd + (gear ? 0.018 : 0) + cl * cl / (Math.PI * c.A.AR * 0.8);
    return (c.A.n - 1) * c.thrust(t, v) / (w * G) - cd / cl;
  }
  function distances(c, w, conf, t, v1, vr, v2) {
    const n = c.A.n, go = roll(c, w, conf, t, 0, v1, n), go2 = v1 < vr ? roll(c, w, conf, t, v1, vr, n) : { d: 0 }, one = v1 < vr ? roll(c, w, conf, t, v1 - 2, vr, n - 1) : { d: roll(c, w, conf, t, vr - 2, vr, n - 1).d };
    const h = c.s.h / 35, lift = go.d + go2.d + gs(c, vr) * 2.6, tod = lift + gs(c, v2) * 2.9, eo = go.d - gs(c, v1) + one.d + gs(c, vr) * 3.2 + gs(c, v2) * (1.6 + 2.6 * h);
    return { v1: go.d, lift, aeo: tod * 1.15, eo, asd: go.d + gs(c, v1) * 3 + roll(c, w, conf, t, v1, 0, 0, true).d };
  }
  function speeds(c, w, conf, r) { const v2 = Math.max(c.A.vmin.v2, Math.ceil(r * vs(w, conf, c.A.S))); return { v2, vr: Math.max(c.A.vmin.vr, v2 - 6) }; }
  function check(c, w, conf, r, t) { // null when it does not fit, otherwise the solution with the highest V1
    const { v2, vr } = speeds(c, w, conf, r), L = c.i.len;
    if (climb(c, w, conf, t, v2, false) < c.A.gr[0] || climb(c, w, conf, t, v2, true) < c.A.gr[1]) return { bad: 'Climb' };
    if (gs(c, v2) / KT > 204) return { bad: 'Tyre speed' };
    let last = null;
    for (let v1 = vr; v1 >= c.A.vmin.v1; v1 -= v1 === vr ? 1 : 3) { const d = distances(c, w, conf, t, v1, vr, v2); if (d.aeo > L || d.eo > L) return { bad: 'Runway' }; if (c.i.ob?.length) { const g = climb(c, w, conf, t, v2, false) - c.A.net; if (c.i.ob.some(([x, h]) => (L + x - d.eo) * g < h * FT)) { last = 'Obstacle'; break; } } last = d; if (d.asd <= L) return { v1, vr, v2, conf, r, t, d }; }
    return { bad: last === 'Obstacle' ? last : 'Runway' };
  }
  const RS = [1.13, 1.15, 1.17, 1.19, 1.21, 1.23, 1.25, 1.27, 1.29, 1.31];
  const MARGIN = 3; // °C
  const confs = i => i.conf === 'OPT' ? ['1+F', '2', '3'] : [i.conf];
  function maxFlex(c, w) {
    const cap = Math.min(70, Math.floor(c.a.tref + TRED / LAPSE)), lo0 = c.i.oat; let best = null; const why = new Set(), all = [];
    for (const conf of confs(c.i)) for (const r of RS) {
      let s = check(c, w, conf, r, lo0); if (s.bad) { why.add(s.bad); continue; }
      let lo = lo0, hi = Math.max(cap, lo0), lim = 'Maximum flex', e = check(c, w, conf, r, hi);
      if (!e.bad) { lo = hi; s = e; } else { lim = e.bad; while (hi - lo > 0.25) { const m = (lo + hi) / 2; e = check(c, w, conf, r, m); if (e.bad) { hi = m; lim = e.bad; } else { lo = m; s = e; } } }
      all.push({ ...s, max: lo, lim });
    }
    // among solutions close to the highest FLEX take the lowest speeds, they leave more runway
    const top = Math.max(...all.map(s => s.max)); for (const s of all) if (s.max >= top - MARGIN && (!best || s.v2 < best.v2 || (s.v2 === best.v2 && s.max > best.max))) best = s;
    return best || { bad: [...why].join(' and ') };
  }
  // Weight limits: own smooth formulas, fitted to 12 FlySmart results that the user ran (2026-12-27; vGIA/FLYSMART-TEST-CASES.md), largest difference 0.3 t.
  // Runway limit: w0 = weight in t for 3000 m, sea level, 30 °C, dry, no wind; p = effect of the runway length, m = correction of the climb limit of the model. The A330-200 keeps the model above
  const RUN = { A339: [236.8, 0.33], A333: [239.8, 0.278, 1.015] };
  // What the results show for single runway ends: add = metres on top of the TORA (stopway and clearway), obs = obstacle limit (t) at 30 °C without wind where the AIP does not have the obstacle, flat = result without the slope of the AIP
  const RWYS = { 'WARR/10': { add: 185 }, 'WARR/28': { add: 185, obs: 228 }, 'WAHQ/26': { flat: 1 }, 'WIII/07R': { obs: 232.3 } };
  function maxWeight(c) {
    const m = model(c), R = RUN[c.i.type]; if (c.i.type === 'A345') { const L = 2100 + 6.7 * Math.max(0, c.i.oat - 15 + 1.98 * c.a.pa / 1000); if (c.i.len < L) return { w: Math.floor(m.w * Math.exp(0.00093 * (c.i.len - L)) / 100) * 100, lim: 'Runway' }; } /* minimum control speed on a short runway */ if (!R) return m; const i = c.i, x = RWYS[i.apt + '/' + i.rwy] || {}, cont = !['Dry', 'Wet'].includes(i.cond);
    const pa = i.elev + (1013.25 - i.qnh) * 27.3, hot = Math.exp(-0.00124 * (i.oat - 30)), wind = (k, q) => 1 + (i.hw > 0 ? k : q) * i.hw, bleed = (c.loss / 0.98) ** 0.8, sig = (1 - 6.8756e-6 * pa) ** 5.2559 * 288.15 / (i.oat + 273.15);
    const l = [[R[0] * (Math.max(1000, i.len + (x.add || 0)) / 3000) ** R[1] * hot * (1 - 0.03 * pa / 1000) * wind(0.00154, 0.005) * (i.cond === 'Dry' ? 1 : 0.988) * (1 - 0.02 * (x.flat ? 0 : Math.max(0, i.slope))) * bleed, 'Runway'], [m.w / 1000 * (R[2] || 1), m.lim]];
    if (i.type === 'A339') l.push([241 * (sig / 0.94) ** 0.312 * wind(0.003, 0.006), 'Brake energy']); if (x.obs) l.push([x.obs * hot * wind(0.00154, 0.005) * bleed * (i.len / (i.full || i.len)) ** R[1], 'Obstacle']);
    if (cont) { const wet = model({ ...c, ...context({ ...i, cond: 'Wet' }) }); if (wet.w) l[0][0] *= Math.min(1, m.w / wet.w); }
    const [w, lim] = l.sort((q, r) => q[0] - r[0])[0]; return { w: Math.floor(w * 10) * 100, lim };
  }
  function model(c) { // limit of the model that also gives the speeds
    let lo = 120000, hi = 150000 * c.A.n, lim = 'Runway'; const fits = w => { const why = new Set(); for (const conf of confs(c.i)) for (const r of RS) { const s = check(c, w, conf, r, c.i.oat); if (!s.bad) return null; why.add(s.bad); } return [...why].join(' and '); };
    if (fits(lo)) return { w: 0, lim }; while (hi - lo > 200) { const m = (lo + hi) / 2, b = fits(m); if (b) { hi = m; lim = b; } else lo = m; }
    return { w: Math.floor(lo / 100) * 100, lim };
  }
  // i: type, elev (ft), qnh, oat, hw (kt, tailwind negative), len (m), slope (%), cond, ice, air, conf, tow (kg), thr 'TOGA' | 'FLEX', flex number | null, clb
  function calc(i) {
    i = { slope: 0, ...i, conf: String(i.conf) }; const c = context(i), cont = !['Dry', 'Wet'].includes(i.cond), mw = maxWeight(c);
    if (cont && i.thr === 'FLEX') return { error: 'FLEX is not allowed on a contaminated runway. Select TOGA.', mtow: mw.w, mlim: mw.lim };
    const best = maxFlex(c, i.tow);
    if (best.bad) return { error: `Take-off is not possible at this weight. Limit: ${best.bad.toLowerCase()}.`, mtow: mw.w, mlim: mw.lim };
    const max = Math.floor(best.max), can = !cont && max > Math.max(i.oat, c.a.tref); let flex = null;
    if (i.thr === 'FLEX') {
      if (i.flex != null && i.flex > max) return { error: `FLEX ${i.flex} °C is too high. The maximum is ${max} °C.`, mtow: mw.w, mlim: mw.lim, maxFlex: max };
      flex = i.flex != null ? i.flex : can ? max : null;
    }
    const t = flex ?? i.oat, s = check(c, i.tow, best.conf, best.r, t), z = s.bad ? best : s, g1 = climb(c, i.tow, best.conf, t, z.v2, false), gd = greenDot(i.tow, i.type);
    // all engines: average to 5 000 ft above the runway with acceleration to 250 kt
    const v = (z.v2 + 10) * KT * c.a.tas, clb = { CL: 1, 'Derated climb 1': 0.9, 'Derated climb 2': 0.8 }[i.clb] || 1, cl = 2 * i.tow * G / (c.a.rho * v * v * c.A.S), cd = 0.036 + cl * cl / (Math.PI * c.A.AR * 0.8);
    const ex = c.A.n * c.A.T * (1 - c.A.alt * (c.a.pa + 2500) / 1000) * 0.70 * 0.80 * clb * Math.min(1, c.rate(Math.max(i.oat, c.a.tref)) + 0.02) / (i.tow * G) - cd / cl, vb = 250 * KT * c.a.tas * 1.04, h = 5000 * FT, all = Math.max(0, ex * h / (h + (vb * vb - v * v) / (2 * G)));
    // highest engine-out acceleration altitude: green dot reached within 10 minutes of take-off thrust, net gradient
    const net = Math.max(0.002, g1 - c.A.net), vt = z.v2 * KT * c.a.tas, tacc = Math.max(0, gd - z.v2) * KT * c.a.tas / (G * Math.max(0.004, g1)), left = 600 - 50 - tacc, maxalt = Math.max(1000, left * vt * net / FT);
    return { conf: best.conf, flex, maxFlex: max, v1: z.v1, vr: z.vr, v2: z.v2, gd, lim: flex != null && flex === max ? best.lim : 'None', d: { v1: Math.round(z.d.v1), lift: Math.round(z.d.lift), asd: Math.round(z.d.asd), tod: Math.round(Math.max(z.d.aeo, z.d.eo)) }, mtow: mw.w, mlim: mw.lim, g2: g1, all, fpm: all * (v + vb) / 2 / FT * 60, maxalt, pa: c.a.pa, tref: c.a.tref };
  }
  return { calc, context, climb, AC, CONF: Object.keys(CONF).sort(), SURF: Object.keys(SURF), greenDot, types: Object.keys(AC) };
})();
