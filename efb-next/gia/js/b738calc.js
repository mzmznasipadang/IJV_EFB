// B737-800 and B737-8 take-off estimate for simulation: smooth formulas of our own for field, climb, speeds and N1.
// mk738 is the common calculation. The figures of the B737-800 are at the end of this file, those of the B737-8 in b38m.js.
// The coefficients were tuned and checked on this computer; the file holds no manufacturer tables.
// Obstacles only as far as the AIP gives them (i.ob, obsLim in rtow.js); improved climb and brake energy are not considered. Weights here are in tonnes, k is pressure altitude in 1000 ft.
'use strict';
const pf = { poly: (c, x) => c.reduce((s, v, i) => s + v * x[i], 0), tref: k => 30 - 2 * k, hot: (k, t) => Math.max(0, t - pf.tref(k)), sigma: (k, t) => Math.pow(1 - 6.8756e-3 * k, 5.2559) * 288.15 / (t + 273.15) };
const mk738 = P => {
  const { poly, tref, hot, sigma } = pf, { RATE, FLAP, CONT } = P, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function length(i, wet) { // runway corrected for slope, then wind
    let L = i.len; const s = i.slope || 0, n = P.len[wet ? 'wet' : 'dry'], up = n[0] * L - n[1], dn = n[2] * L - n[3];
    L += s > 0 ? -s * Math.max(10, up) : -s * Math.max(0, dn);
    return L + (i.hw < 0 ? i.hw / 10 * (n[4] + n[5] * L) : i.hw / 10 * (n[6] + n[7] * L));
  }
  function field(i, k, t, L, wet) {
    const x = Math.log(clamp(L, 1100, 4600) / 2000), f = FLAP[i.flap];
    return P.field(i, k, t, x, wet) * f[wet ? 1 : 0] * RATE[i.rating].f + P.bleed(i, k)[0];
  }
  function climb(i, k, t) {
    return P.climb(i, k, t) * FLAP[i.flap][2] * RATE[i.rating].c + P.bleed(i, k)[1];
  }
  const n1Max = P.n1;
  function limits(i, k, t) { // performance weights at temperature t (actual or assumed)
    const wetR = i.cond === 'Wet', Ld = length(i, false), c = CONT[i.cond]; let f = field(i, k, t, Ld, false), code = 'FIELD';
    if (Ld < 1200) return { w: 0, code: 'FIELD' };
    if (wetR) f = Math.min(f, field(i, k, t, length(i, true), true));
    if (c) {
      const x = (f - 60) / 20, m = c.m, Lm = Ld - m[3] * k - m[4] * Math.max(0, i.oat - (m[5] ?? 4)); f += c.w[0] + c.w[1] * x + c.w[2] * x * x + c.w[3] * k;
      const g = m[0] + (Lm - m[1]) * m[2]; if (g < f) { f = g; code = 'V1(MCG)'; }
    }
    const cl = climb(i, k, t), ob = obsLim(i.ob, i.len, f, cl); if (ob < Math.min(f, cl)) return { w: ob, code: 'OBSTACLE' }; return cl < f ? { w: cl, code: 'CLIMB' } : { w: f, code };
  }
  const mcg = P.mcg;
  function speeds(i, k, w, t) {
    const f = FLAP[i.flap], q = Math.sqrt(w) - 8, h = hot(k, t), c = CONT[i.cond], d = P.step(i, k, w, h, q), v = n => poly(f[n + 3], [1, q, q * q]) + d[n];
    let v1 = v(0), vr = Math.round(v(1)), v2 = Math.round(v(2)); if (c) v1 += Math.min(0, c.v[0] + c.v[1] * w + (c.v[2] ?? 1) * k);
    const m = mcg(i, k); v1 = Math.round(v1); if (vr < m) { v2 += m - vr; vr = m; } v1 = Math.min(vr, Math.max(v1, m)); v2 = Math.max(v2, vr); return { v1, vr, v2, mcg: m };
  }
  function trim(w, cg, flap) { // units, limits of the green band 2.75 to 8.5
    const a = (w - 65) / 10, b = (cg - 20) / 10, c = P.trim[flap <= 5 ? 0 : 1];
    return Math.round(clamp(poly(c, [1, a, b, a * b, b * b, a * a]), 2.75, 8.5) * 4) / 4;
  }
  // i: rating, flap, elev (ft), qnh, oat, hw (kt, tailwind negative), len (m), slope (%), cond, ac AUTO | OFF, ai OFF | ENG | ENG+WING, w (kg or 0), atm 'MAX' | 'NONE' | °C, cg, mtow (kg)
  function calc(i) {
    const k = Math.max(-1, (i.elev + (1013.25 - i.qnh) * 27.3) / 1000), cont = !!CONT[i.cond], full = limits(i, k, i.oat), out = { k, rating: i.rating };
    if (k > 10) return { error: 'The pressure altitude is above 10 000 ft.' };
    if (i.oat > 54 - 2 * k) return { error: `The temperature is above the limit of ${Math.floor(54 - 2 * k)} °C for this altitude.` };
    if (full.w < 40) return { error: 'The runway is too short for these conditions.' };
    const st = i.mtow / 1000; Object.assign(out, full.w > st ? { lim: Math.round(i.mtow), code: 'STRUCTURAL' } : { lim: Math.floor(full.w * 1000), code: full.code }, { perf: Math.floor(full.w * 1000), n1: n1Max(i, k, i.oat) });
    if (!i.w) return out;
    const w = i.w / 1000; if (w > full.w) return { ...out, error: `The weight is ${Math.round(i.w - full.w * 1000)} kg above the performance limit.` };
    // assumed temperature: at most 25 % thrust reduction, above the flat-rating temperature and the OAT
    const lo = Math.max(Math.ceil(tref(k)), Math.floor(i.oat) + 1), cap = Math.floor(P.cap(k, i.oat)); let max = null, by = 'THRUST';
    if (!cont) for (let t = cap; t >= lo; t--) { const l = limits(i, k, t); if (l.w >= w) { max = t; break; } by = l.code; }
    out.maxAtm = max; out.atmBy = max == null ? '' : by; let t = null;
    if (i.atm === 'MAX') t = max; else if (i.atm !== 'NONE') { if (cont) return { ...out, error: 'Assumed temperature is not allowed on a contaminated runway.' }; if (max == null || i.atm > max) return { ...out, error: max == null ? 'No assumed temperature is possible with these conditions.' : `ATM ${i.atm} °C is too high. The maximum is ${max} °C.` }; if (i.atm < lo) return { ...out, error: `ATM must be at least ${lo} °C.` }; t = i.atm; }
    out.atm = t; if (t != null) { const n = n1Max(i, k, t); out.n1r = Math.min(out.n1, n - P.red * n * (1 - Math.sqrt((i.oat + 273.15) / (t + 273.15))) + P.hotN1 * Math.max(0, t - 60)); }
    Object.assign(out, speeds(i, k, w, t ?? i.oat)); if (i.cg >= 5 && i.cg <= 36) out.trim = trim(w, i.cg, i.flap);
    // shortest runway for this weight, wind and slope
    let a = 1200, b = i.len; if (limits({ ...i, len: a }, k, i.oat).w < w) { while (b - a > 5) { const m = (a + b) / 2; if (limits({ ...i, len: m }, k, i.oat).w >= w) b = m; else a = m; } } else b = a; out.need = Math.round(b);
    // both engines at take-off thrust: the climb limit gives the thrust that holds 2.4 % on one engine
    const c = climb(i, k, t ?? i.oat), g = Math.max(0, 2 * 0.107 * c / w * 0.95 - 0.08), tas = (out.v2 + 15) / Math.sqrt(sigma(k + 0.7, i.oat - 1)); Object.assign(out, { grad: g, fpm: g * tas * 101.27, dist: 1500 / (g * 6076) });
    return out;
  }
  return { calc, n1Max, sigma, climb: P.climb, RATE, TRIM: P.trim, FLAPS: Object.keys(FLAP), COND: ['Dry', 'Wet', ...Object.keys(CONT)], CONT, ...P.id };
};

const B738 = mk738((() => {
  const { poly, tref, hot, sigma } = pf, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // thrust ratings: factors on the field and climb weights, N1 and V1(MCG) steps against the 26K engine
  const RATE = { '26K': { f: 1, c: 1, n1: 0, mcg: 0, eng: 'CFM56-7B26' }, '27K': { f: 1.021, c: 1.036, n1: 1, mcg: 2, eng: 'CFM56-7B27' } };
  const FLAP = { // field dry, field wet, climb, then V1, VR, V2 at 64 t with the slope per √t and the curvature
    1: [0.964, 0.961, 1.037, [138.8, 19.58, -0.41], [140.4, 20.2, -0.59], [151, 15.45, -0.44]],
    5: [1, 1, 1, [132.8, 18.65, -0.24], [134.35, 19.26, -0.42], [144.9, 14.83, -0.36]],
    10: [1.014, 1.013, 0.975, [130.8, 18.65, -0.24], [131.7, 18.74, -0.61], [141.6, 14.5, -0.12]],
    15: [1.035, 1.031, 0.945, [127.5, 18.59, -0.12], [128.8, 18.65, -0.24], [138.65, 14.39, -0.21]],
    25: [1.05, 1.043, 0.922, [125.3, 17.97, -0.13], [126.4, 18.05, -0.45], [136.8, 14.01, -0.09]]
  };
  // aircraft without the short field package: field and climb factors, V1, VR and V2 steps. The 27K engine has small speed steps too.
  const STD = { f: 0.991, c: 1.0083, v: { 1: [1, 1, 1], 5: [1.2, 1.4, 1.7], 10: [1.8, 1.9, 3], 15: [2.5, 2, 3], 25: [2.5, 2.4, 3] } }, V27 = [-0.6, -0.5, 0.8], std = i => i.sfp === false;
  const DRY = [4.27835, 0.52606, -0.10614, 0.03123, 0.39447, -0.48666, -0.17284, 0.09382, -0.02085], WET = [4.27198, 0.51456, -0.07726, 0.01801, 0.44701, -0.44579, -0.16074, 0.08664, -0.01885];
  const CLB = [4.44553, -0.22689, -0.08453, -0.01605, -0.73165, 0.73492, -1.11134, 2.16855, -1.39477], N1 = [100.0343, 3.7017, -2.7793, 14.0149, -1.367, -11.8843, -8.1668, 3.5634, 5.2544];
  // contaminated: weight change on the dry limit [at 60 t, slope, curve, per k], V1 change [base, per t], V1(MCG) limit [t at m, per m, m per k, m per °C]
  const CONT = {
    Medium: { w: [-4.1, -1.85, 0.75, 0], v: [-40.2, 0.28], m: [50.6, 1400, 0.121, 30, 3] }, Poor: { w: [-6.7, -2.95, 0.65, 0], v: [-57, 0.345], m: [33.7, 1600, 0.07, 45, 7] },
    'Slush 6 mm': { w: [-5.8, -4.25, -0.25, -0.35], v: [-39.5, 0.33], m: [49.1, 1400, 0.103, 36, 5] }, 'Slush 13 mm': { w: [-7.3, -5.85, -0.95, -0.66], v: [-45, 0.55], m: [54.5, 1400, 0.1, 36, 5] }
  };
  return {
    RATE, FLAP, CONT, trim: [[5.5, 0.53, -1.53, -0.1, -0.01, -0.02], [4.74, 0.63, -2.02, -0.27, 0.31, -0.1]], red: 0.955, hotN1: 0.12,
    len: { dry: [0.116, 110, 0.0767, 93, 87, 0.1013, 39, 0.0262], wet: [0.082, 50, 0.093, 125, 108, 0.1004, 26, 0.0368] }, // uphill, downhill, tailwind, headwind: metres against the length
    field: (i, k, t, x, wet) => { const h = hot(k, t); return Math.exp(poly(wet ? WET : DRY, [1, x, x * x, x ** 3, Math.log(sigma(k, t)), h / 100, k / 10, h * k / 1000, x * k / 10])) * (std(i) ? STD.f : 1); },
    climb: (i, k, t) => { const h = hot(k, t); return Math.exp(poly(CLB, [1, k / 10, k * k / 100, Math.min(t, tref(k)) / 100, h / 100, h * k / 1000, h * h / 1e4, h ** 3 / 1e6, h * h * k / 1e5])) * (std(i) ? STD.c : 1); },
    bleed: i => { const off = i.ac === 'OFF', ice = i.ai === 'ENG' ? [0.2, 0.25] : i.ai === 'ENG+WING' ? [0.95, 1.5] : [0, 0]; return [(off ? 0.4 : 0) - ice[0], (off ? 1.4 : 0) - ice[1]]; }, // field and climb weight, t
    n1: (i, k, t) => { const u = t - tref(k), c = Math.min(u, 0), h = Math.max(u, 0); return poly(N1, [1, k / 10, k * k / 100, c / 100, c * c / 1e4, h / 100, h * h / 1e4, c * k / 1000, h * k / 1000]) + (RATE[i.rating].n1 ? Math.max(0.9, 2.4 - 0.25 * clamp(k, 0, 2) - 0.08 * Math.max(0, k - 2) - Math.min(0.6, 0.11 * Math.max(0, t - 30)) - 0.1 * Math.max(0, h - 18)) : 0) + (i.ac === 'OFF' ? 0.7 : 0); },
    mcg: (i, k) => Math.round(103.7 - 1.6 * k - 0.4 * Math.max(0, i.oat - 30) + Math.max(0, RATE[i.rating].mcg - 0.5 * Math.max(0, k))),
    cap: (k, oat) => Math.min(71 - 2 * k, 67 - 1.3 * k + 0.8 * hot(k, oat)), // highest assumed temperature for 25 % less thrust
    step: (i, k, w, h) => { // steps of V1, VR and V2 for aircraft, altitude, temperature, slope and wind
      const wet = i.cond === 'Wet', tw = Math.max(0, -i.hw), g = n => (std(i) ? STD.v[i.flap][n] : 0) + (i.rating === '27K' ? V27[n] : 0);
      return [g(0) + (wet ? 0.42 * k + 0.18 * h : 0.5 * k + 0.145 * h) + (i.slope || 0) * (wet ? 1.5 : 1) - tw * (wet ? 0.27 : 0.13) + (wet ? Math.max(0, i.hw) * 0.08 - (15 - w / 10) : 0), g(1) + 0.5 * k + 0.13 * h, g(2) - 0.3 * k - 0.1 * h];
    },
    id: { type: 'B738', model: '737-800', rating: reg => /^27K/i.test(acFind(reg)?.thr || '') ? '27K' : '26K', sfp: reg => /^(SFP|Yes)/.test(acFind(reg)?.sfp || ''), air: reg => B738AIR.includes(reg) ? 150 : 0, name: reg => `B737-800${B738.sfp(reg) ? 'SFP' : 'W'} (${B738.rating(reg)})` }
  };
})());
const P38 = f => f.type === 'B38M' ? B38M : B738; // calculator of the aircraft
