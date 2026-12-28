// Boeing 777-300ER take-off estimate for simulation: smooth formulas of our own for field, climb, speeds, N1 and trim.
// Ratings: TO (full), TO1 (10 % less thrust), TO2 (20 % less thrust). The coefficients were tuned and checked on this computer;
// the file holds no manufacturer tables. Hot days carry a margin; obstacles only as far as the AIP gives them (i.ob, obsLim in rtow.js); improved climb and tyre speed are not considered.
// Weights here are in tonnes, k is pressure altitude in 1000 ft, t the assumed or actual temperature, o the OAT.
'use strict';
const B777 = (() => {
  const dot = (c, x) => c.reduce((s, v, i) => s + v * x[i], 0), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), FL = [5, 15, 20], RT = ['TO', 'TO1', 'TO2'];
  const tref = k => 30 - 2 * k, hot = (k, t) => Math.max(0, t - tref(k)), sigma = (k, t) => Math.pow(1 - 6.8756e-3 * k, 5.2559) * 288.15 / (t + 273.15);
  const CLB = { a: [46.35, -1.0995, -0.11616, -3.602, -2.8018, 5.1776, 1.7535, 0.14934, 0.20896], b: [-11.469, -12.019, -12.681], c: [0.31257, 0.33024, 0.36273] };
  const FLD = { a: [5.685, 5.7358, 5.763], l: [0.48115, 0.49094, 0.48325], c: [-0.064092, 0.042031, 0.42932, -0.40092, -0.49699, 0.38546, -0.14522, 0.080863, -0.14049, -0.0092513, 0.024856, 0.07583, -0.0089517, -0.030755, -0.014477, -0.0061952, 0.030019, 0.18206, 0.019267, -0.019022, -0.00078909] };
  // limit weights of the derates from the full-thrust field weight: constant, slope and curve around 300 t, then the effect of heat; dry and wet
  const DER = [null, { d: [279.8, 97.5, -9.5, 4.1, -19.4], w: [275.8, 95.3, -3.2, 2, -14.5], c: [0.855, 9.4] }, { d: [263.3, 98.8, 6.4, 3.9, -19.2], w: [260, 86.7, -10.5, 0.5, -4.5], c: [0.754, 11.1] }];
  // margin on the climb limit in tonnes at 0, 5, 10, 15, 20 and 25 degrees above the flat-rating temperature, then per 1000 ft: ground clearance after take-off
  const MAR = [[12, 10.5, 12, 13.3, 13.9, 14, -0.9], [5.5, 4, 2.4, 3.2, 7.1, 8.2, -0.15], [1, 1.1, 1.5, 2.8, 6.2, 7.7, 0]];
  // speeds at 300 t for flaps 5, 15, 20, then the slope and the curvature over the square root of the weight
  const SPD = [
    { v1: [163.57, 155.24, 150.91, 17.308, 16.707, 16.845, -2.1129], vr: [172.08, 161.76, 154.83, 19.428, 18.294, 17.458, -0.46577], v2: [181.69, 171.54, 164.9, 15.503, 14.497, 13.817, -0.31737] },
    { v1: [167.82, 159.2, 155.53, 18.719, 17.786, 17.594, -1.2514], vr: [174.18, 163.49, 156.5, 19.512, 17.66, 17.04, -0.54735], v2: [180.82, 170.47, 164.01, 15.364, 14.553, 14.134, -0.15584] },
    { v1: [171.52, 162.59, 157.84, 18.618, 17.079, 16.488, -1.3207], vr: [175.73, 165.2, 157.89, 19.477, 18.198, 17.264, -0.26593], v2: [179.98, 170.08, 162.98, 15.814, 15.105, 14.341, -0.050053] }
  ], ADJ = { v1: [0.67473, 2.7743, 0.51895], vr: [0.45428, 1.5699, 0.14954], v2: [-0.14055, -0.81125, -0.21829] }, RED = [1, 0.87, 0.8], MCG = [1, 0.947, 0.895];
  const N1C = [
    [106.98, 0.19442, 0.22782, -0.80212, 1.8029, -0.098626, -4.953, 0.053686, 1.8141, -2.6138, 0.19345, 1.6633, -3.4453, 0.90367],
    [98.84, -0.2205, 0.44907, -0.6312, 1.6406, -0.15449, -0.88146, -0.84015, 1.4898, -1.0375, 0.047645, 2.7852, -2.5178, -0.45594],
    [94.358, -0.24498, 0.43456, -0.5644, 1.5598, -0.14962, -0.74199, -0.62904, 0.23819, 0.20542, 0.052076, 2.8114, -0.57239, -1.0103]
  ];
  const TRM = [
    [[4.4827, 0.72759, -1.8059, -0.31781, 0.11965, -0.014937, 0.022222, 0.012784], [4.4592, 1.9177, -1.6063, -0.65699, 0.23887, -0.66267, -0.072222, -0.065326], [4.8847, 2.1897, -2.1426, -0.93929, 0.24984, -0.62621, 0.016667, 0.008142]],
    [[5.1182, 0.39874, -2.6765, -0.055152, 0.15959, 0.11901, 0.25556, 0.05433], [6.1991, 2.3214, -2.6401, -0.51292, 0.023861, -0.78655, 0.22222, -0.35197], [6.5801, 2.2137, -2.6513, -0.51409, 0.028888, -0.68385, 0.11667, -0.27789]]
  ];
  // slippery and contaminated: d weight change, k per 1000 ft, m limit by V1(MCG) [length, weight, slope, curve, m per 1000 ft, m per rating step, m per °C], v V1 change at 280, 360 and 160 t, step per rating
  const CONT = {
    Good: { d: [-5.6974, 3.0728, 5.0268, -1.8502, 1.0403, 1.366, -0.49138], k: 0.36, m: [1800, 299, 43, 0, 30, 105, 6], v: [-12, -7, -15, 0.5] },
    Medium: { d: [-20.824, -4.5825, 6.6835, -1.9018, 1.122, 2.7986, -0.24526], k: 0.36, m: [2300, 262.5, 31.2, 0.66, 43, 140, 8], v: [-26, -19, -29, 2.5] },
    Poor: { d: [-31.722, -11.005, 6.3327, -2.4538, 0.78906, 3.0466, -0.29504], k: 0.36, m: [3000, 257.6, 19.96, 0.346, 64, 188, 12], v: [-40, -33, -41, 2.5] },
    '3 mm': { d: [-27.555, -14.466, 4.4829, -0.22688, 0.15093, 2.6977, 0.51527], k: 1.27, m: [2700, 273, 22.46, 0.332, 56, 208, 11], v: [-31, -26, -28, 3] },
    '6 mm': { d: [-31.769, -17.56, 4.8124, -0.24937, -0.0099673, 2.9464, 0.55343], k: 1.27, m: [2500, 244, 21.76, 0.264, 58, 208, 11], v: [-27, -21, -26, 2.6] },
    '13 mm': { d: [-38.318, -22.877, 5.1408, -0.28512, -0.42296, 3.2535, 0.68627], k: 1.27, m: [2500, 268, 22.17, 0.24, 59, 208, 11], v: [-20, -14, -24, 3.5] }
  };
  const LINEUP = 56.5; // metres lost when entering the runway with a 90 degree turn

  function field(i, k, t, L) { // full thrust, dry
    const x = Math.log(L / 2500), h = hot(k, t), d = t - i.oat, u = Math.max(0, i.hw) / 10, v = Math.min(0, i.hw) / 10, s = Math.log(sigma(k, i.oat)), sl = i.slope || 0, n = FL.indexOf(i.flap);
    return Math.exp(FLD.a[n] + FLD.l[n] * x + dot(FLD.c, [x * x, x ** 3, s, h / 100, h * h / 1e4, h ** 3 / 1e6, k / 10, h * k / 1000, d / 100, d * h / 1e4, u, v, u * x, v * x, sl, sl * x, x * h / 100, x * h * h / 1e4, x * s, x * d / 100, Math.abs(sl)]));
  }
  function climb(i, k, t) { // weight that keeps the required second-segment gradient on one engine, full thrust
    const h = hot(k, t), d = t - i.oat, n = FL.indexOf(i.flap), A = dot(CLB.a, [1, k, k * k / 10, h / 10, h * h / 1000, h ** 3 / 1e5, h * k / 100, d / 100, d * h / 1000]), B = CLB.b[n] - 1.6, c = CLB.c[n];
    return 100 * (-B - Math.sqrt(Math.max(0, B * B - 4 * c * A))) / (2 * c);
  }
  function margin(r, k, t) { const m = MAR[r], x = Math.min(4.999, hot(k, t) / 5), n = Math.floor(x); return Math.max(0, m[n] + (m[n + 1] - m[n]) * (x - n) + m[6] * Math.max(0, k)); }
  function limits(i, k, t) {
    const L = i.len - LINEUP, r = i.r, D = DER[r], c = CONT[i.cond], wet = i.cond === 'Wet', off = i.ac === 'OFF', wing = i.ai === 'ENG+WING'; if (L < 1300) return { w: 0, code: 'FIELD' };
    let f = field(i, k, t, L), code = 'FIELD'; const h = Math.min(27, hot(k, t));
    if (D) { const c = D[wet ? 'w' : 'd'], x = f / 100 - 3; f = Math.min(f, c[0] + c[1] * x + c[2] * x * x + c[3] * h / 10 + c[4] * h * h / 1000); } else f += Math.min(-0.2 * Math.min(10, h), 0.134 * h - 0.0122 * h * h);
    if (wet && !D) { const x = clamp((f - 300) / 100, -1, 0.7); f += Math.min(-1, -5.84 + 3.97 * x + 4.2 * x * x + Math.max(-4, 1.04 * Math.min(0, i.hw) / 2)); }
    if (c) {
      const a = clamp((f - 280) / 100, -1.2, 1), m = c.m, le = L * Math.exp((0.0249 * Math.max(0, i.hw) / 10 + 0.0758 * Math.min(0, i.hw) / 10 - 0.0145 * (i.slope || 0)) / 0.49) - m[4] * k + m[5] * r - m[6] * (i.oat - 4) * (i.oat > 4 ? 1 : 0.88), x = (le - m[0]) / 100;
      f += Math.min(0, dot(c.d, [1, a, a * a, a ** 3, r, r * a, r * a * a])) - c.k * Math.max(0, k);
      const g = x < -(m[2] / (2 * m[3] || 1e-9)) ? 0 : m[1] + m[2] * x + m[3] * x * x; if (g < f) { f = g; code = 'V1(MCG)'; }
    }
    f += (off ? 0.5 : 0) - (wing ? (wet ? 1.1 : 0.95) : 0);
    let cl = climb(i, k, t); if (D) cl = cl * D.c[0] + D.c[1]; cl += (off ? 0.9 : 0) - (wing ? 2 : 0) - margin(i.r, k, t);
    const ob = obsLim(i.ob, L, f, cl); if (ob < Math.min(f, cl)) return { w: ob, code: 'OBSTACLE' }; return cl < f ? { w: cl, code: 'CLIMB' } : { w: f, code };
  }
  function n1Max(r, k, t, ac, ai) {
    const u = Math.min(t, 78) - tref(k), a = Math.min(u, 0), h = Math.min(50, Math.max(u, 0)); let n = dot(N1C[r], [1, k, k * k / 10, k ** 3 / 100, a / 10, a * a / 1000, h / 10, h * h / 100, h ** 3 / 1e4, h ** 4 / 1e6, a * k / 100, h * k / 100, h * h * k / 1e4, h * k * k / 1000]);
    if (r === 2 && u > 0) n = Math.max(85.4, n); return n + (ac === 'OFF' ? 0.35 : 0) - (ai === 'ENG+WING' ? 0.4 : 0);
  }
  function speeds(i, k, w, t) {
    const r = i.r, q = Math.sqrt(w / 3) - 10, h = hot(k, t), n = FL.indexOf(i.flap), c = CONT[i.cond], wet = i.cond === 'Wet', sl = i.slope || 0, up = Math.max(0, i.hw) / 10, dn = Math.min(0, i.hw) / 10;
    const v = a => { const s = SPD[r][a], j = ADJ[a]; return s[n] + s[3 + n] * q + s[6] * q * q + RED[r] * (j[0] * k + j[1] * h / 10 + j[2] * h * h / 1000); };
    let vr = Math.round(v('vr')), v2 = Math.round(v('v2')), v1 = v('v1') + 2.3 * sl + (wet ? up + 3 * dn - 11.5 + 6 * ((w - 235) / 145) ** 2 : 0.6 * up + 2.2 * dn);
    if (c) { const [a, b, d, s] = c.v, x = clamp((w - 280) / 80, -1.6, 1.2), y = ((d - a) + 1.5 * (b - a)) / 3.75; v1 += Math.min(0, a + (b - a - y) * x + y * x * x + s * r + 0.5 * k); }
    const ho = hot(k, i.oat), m = Math.round(MCG[r] * (124.7 - 1.54 * k - 0.19 * k * k / 10 - 0.403 * ho - 0.0069 * ho * ho)), be = 194.3 - 0.253 * (w - 300) - 0.136 * i.oat - 2.3 * k + 0.71 * i.hw + 4.2 * sl;
    v1 = Math.round(Math.min(v1, be)); if (vr < m + 3) { v2 += m + 3 - vr; vr = m + 3; } v1 = Math.min(vr, Math.max(v1, m)); return { v1, vr, v2: Math.max(v2, vr + 1), mcg: m };
  }
  function trim(r, flap, w, cg) { const a = (w - 270) / 100, b = (cg - 28) / 10, c = TRM[r === 2 ? 1 : 0][FL.indexOf(flap)]; return Math.round(clamp(dot(c, [1, a, b, a * b, b * b, a * a, b ** 3, a * b * b]), 1.25, 12.5) * 4) / 4; }

  function one(i, k) { // one flap setting and one rating
    const cont = !!CONT[i.cond], full = limits(i, k, i.oat), st = i.mtow / 1000, out = { k, flap: i.flap, rtg: RT[i.r], perfW: full.w, lim: Math.floor(Math.min(full.w, st) * 1000), code: full.w > st ? 'STRUCTURAL' : full.code, n1: n1Max(i.r, k, i.oat, i.ac, i.ai) };
    if (full.w < 150) return { ...out, lim: 0, error: 'The runway is too short for these conditions.' }; if (!i.w) return out;
    const w = i.w / 1000; if (w > full.w) return { ...out, error: `The weight is ${Math.round(i.w - full.w * 1000)} kg above the performance limit.` };
    // assumed temperature: at most 25 % below the selected rating, above the flat-rating temperature and the OAT
    const lo = Math.max(Math.ceil(tref(k)), Math.floor(i.oat) + 1), cap = Math.floor(Math.min(78, 76.1 - 1.03 * k + 0.577 * hot(k, i.oat))); let max = null;
    if (!cont) for (let t = cap; t >= lo; t--) if (limits(i, k, t).w >= w) { max = t; break; }
    out.maxAtm = max; out.lo = lo; return out;
  }
  // i: r rating 0-2, flap 5 | 15 | 20 | 0 for optimum, elev (ft), qnh, oat, hw (kt, tailwind negative), len (m), slope (%), cond, ac AUTO | OFF, ai OFF | ENG | ENG+WING, w (kg or 0), atm 'MAX' | 'NONE' | °C, cg, mtow (kg)
  function calc(i) {
    const k = Math.max(-1, (i.elev + (1013.25 - i.qnh) * 27.3) / 1000), cont = !!CONT[i.cond], red = i.atm !== 'NONE' && !cont;
    if (k > 8.4) return { error: 'The pressure altitude is above 8 400 ft.' }; if (i.oat > 54 - 2 * k) return { error: `The temperature is above the limit of ${Math.floor(54 - 2 * k)} °C for this altitude.` };
    let out = null; for (const flap of i.flap ? [i.flap] : FL) { const o = one({ ...i, flap }, k), a = [o.error ? 0 : 1, i.w && red ? o.maxAtm ?? -99 : 0, o.perfW], b = out && [out.error ? 0 : 1, i.w && red ? out.maxAtm ?? -99 : 0, out.perfW]; if (!b || a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2])))) out = o; }
    if (out.error || !i.w) return out; const w = i.w / 1000, q = { ...i, flap: out.flap }; let t = null;
    if (i.atm === 'MAX') t = out.maxAtm ?? null; else if (i.atm !== 'NONE') { if (cont) return { ...out, error: 'Assumed temperature is not allowed on a slippery or contaminated runway.' }; if (out.maxAtm == null || i.atm > out.maxAtm) return { ...out, error: out.maxAtm == null ? 'No assumed temperature is possible with these conditions.' : `SEL TEMP ${i.atm} °C is too high. The maximum is ${out.maxAtm} °C.` }; if (i.atm < out.lo) return { ...out, error: `SEL TEMP must be at least ${out.lo} °C.` }; t = i.atm; }
    if (cont) t = null; out.atm = t; if (t != null) out.n1r = n1Max(i.r, k, t, i.ac, i.ai) * Math.sqrt((i.oat + 273.15) / (t + 273.15));
    Object.assign(out, speeds(q, k, w, t ?? i.oat)); if (i.cg >= 7.5 && i.cg <= 44) out.trim = trim(i.r, out.flap, w, i.cg);
    let a = 1360, b = i.len; if (limits({ ...q, len: a }, k, i.oat).w < w) { while (b - a > 5) { const m = (a + b) / 2; if (limits({ ...q, len: m }, k, i.oat).w >= w) b = m; else a = m; } } else b = a; out.need = Math.round(b);
    return out;
  }
  return { calc, trim, limits, n1Max, RT, NAME: ['TO', 'TO-1', 'TO-2'], COND: [['Dry', 'DRY'], ['Wet', 'WET'], ['Good', 'GOOD'], ['Medium', 'MEDIUM'], ['Poor', 'POOR'], ['3 mm', 'SLUSH/WATER 3 MM'], ['6 mm', 'SLUSH/WATER 6 MM'], ['13 mm', 'SLUSH/WATER 13 MM']], CONT };
})();
