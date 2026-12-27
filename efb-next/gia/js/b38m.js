// Figures of the B737-8 (LEAP-1B25) for the performance pages of the B737-800: full take-off rating, assumed temperature, landing.
// Smooth formulas of our own, tuned and checked on this computer; the file holds no manufacturer tables.
// Flaps 1, 10, 15 and 25: the field and climb steps against flaps 5 are those of the B737-800. Weights in tonnes, k is pressure altitude in 1000 ft.
'use strict';
const B38M = mk738((() => {
  const { poly, tref, hot, sigma } = pf, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // the engine bleeds change between 7000 and 8000 ft, so there is one set of coefficients below and one above
  const mix = (k, f) => k <= 7 ? f(0) : k >= 8 ? f(1) : f(0) * (8 - k) + f(1) * (k - 7);
  const H = (k, t) => { const h = hot(k, t), a = Math.max(0, t - 30), b = Math.max(0, t - 40); return [h, h * k / 10, a, a * k / 10, b, b * k / 10, Math.max(0, 1 - Math.abs(k) / 2) * b].map(v => v / 100); }; // continuous through sea level
  const DRY = [[4.27474, 0.51991, -0.09254, 0.03372, 0.3809, -0.17707, -0.00833, -0.02482, -0.18437, -0.27009, -0.34814, -0.32802, -0.14474, 0.64148, 0.04244], [4.27218, 0.52689, -0.11994, 0.06025, 0.38786, -0.17434, -0.01504, -0.04462, -0.52064, -0.09172, -0.04328, 0.05921, -0.00813, -0.00651]];
  const WET = [[4.25826, 0.51359, -0.05585, 0.01427, 0.45581, -0.16281, -0.01085, -0.03095, -0.19623, -0.18377, -0.30028, -0.25692, -0.09678, 0.48746, 0.036], [4.2494, 0.51851, -0.05801, 0.01664, 0.46539, -0.15044, -0.01745, -0.04883, -0.44328, -0.08429, -0.06243, 0.07288, 0.00203, 0.00162]];
  const CLB = [[4.40553, -0.27962, -0.0079, -0.00308, -0.32773, -0.36773, -0.53024, -0.48741, -0.1603, 0.82577, 0.03993], [3.74272, 1.20241, -0.82984, -0.00951, -0.78299, -0.20416, -0.17975, 0.19693, 0.00941, 0.00753]];
  const N1 = [[90.72049, 2.21204, -2.35895, 16.27493, 0.96123, 3.65147, -13.78635, -17.39501, -22.9403, -10.57129, 38.48519, 2.08247], [91.2518, -0.439, 0.4304, 16.8803, -0.4455, -16.6778, -3.5529, 3.7875, -4.176, -10.1343, 6.9207]];
  return {
    RATE: { '25K': { f: 1, c: 1, eng: 'LEAP-1B25' } }, trim: [[6.03, 0.58, -1.67, -0.075, -0.075, -0.09], [5.13, 0.635, -2.04, -0.14, 0.08, -0.12]], red: 0.955, hotN1: 0,
    FLAP: { // field dry, field wet, climb, then V1, VR, V2 at 64 t with the slope per √t and the curvature
      1: [0.964, 0.961, 1.037, [138.5, 20.5, -0.5], [140.4, 20.6, -0.8], [149.9, 16.35, -0.35]],
      5: [1, 1, 1, [132.95, 20, -0.55], [133.8, 19.75, -0.45], [143.65, 15.5, -0.3]],
      10: [1.014, 1.013, 0.975, [129.8, 19.75, -0.25], [130.8, 19.75, -0.25], [140.3, 15, -0.45]],
      15: [1.035, 1.031, 0.945, [127.8, 19.75, -0.25], [128.45, 19.3, -0.45], [137.65, 14.65, -0.45]],
      25: [1.05, 1.043, 0.922, [124.95, 18.75, -0.55], [125.6, 19.5, -0.1], [134.7, 14.55, -0.2]]
    },
    CONT: { // as in b738calc.js
      Medium: { w: [-2.5, -1.65, 0.85, -0.13], v: [-32.6, 0.24, 0.5], m: [66.2, 1400, 0.131, 31, 3, 0] }, Poor: { w: [-7, -3.6, 0.9, -0.13], v: [-59, 0.32, 0.5], m: [59.8, 2200, 0.067, 57, 5.5, 0] },
      'Slush 6 mm': { w: [-3.9, -3.5, 0.2, -0.36], v: [-28.5, 0.22], m: [66.6, 1400, 0.122, 32, 3, 0] }, 'Slush 13 mm': { w: [-5.4, -5.15, -0.05, -0.36], v: [-33.5, 0.37], m: [68.9, 1400, 0.1135, 32, 3, 0] }
    },
    len: { dry: [0.1, 40, 0.065, 78, 130, 0.09, 40, 0.017], wet: [0.09, 80, 0.07, 90, 150, 0.1, 20, 0.03] },
    field: (i, k, t, x, wet) => Math.exp(mix(k, n => poly((wet ? WET : DRY)[n], [1, x, x * x, x ** 3, Math.log(sigma(k, t)), k / 10, x * k / 10, x * hot(k, t) / 100, ...H(k, t)]))),
    climb: (i, k, t) => Math.exp(mix(k, n => poly(CLB[n], [1, k / 10, k * k / 100, Math.min(t, tref(k)) / 100, ...H(k, t)]))),
    bleed: (i, k) => { const ice = i.ai === 'OFF' ? [0, 0] : k > 8 ? i.oat <= 5 ? [1.3, 1.2] : [0.95, 1.25] : i.oat <= 5 ? [0.1, 0.1] : [0.75, 0.9]; return i.ac === 'OFF' ? [0.35 - ice[0], 1.1 - ice[1]] : [-ice[0], -ice[1]]; },
    n1: (i, k, t) => mix(k, n => poly(N1[n], [1, k / 10, k * k / 100, Math.min(0, t - tref(k)) / 100, Math.min(0, t - tref(k)) * k / 1000, ...H(k, t)])) + (i.ac === 'OFF' ? 0.6 + 0.04 * Math.max(0, k) : 0) - (i.ai !== 'OFF' ? 0.3 * clamp(k - 8, 0, 2) : 0),
    mcg: (i, k) => Math.round(Math.max(107.2 - 1.6 * k - 0.5 * Math.max(0, hot(k, i.oat) - 0.31 * k), 94.3 - 1.37 * k)),
    cap: (k, oat) => Math.max(59 - 1.65 * k, (k <= 7 ? 58.7 - 0.55 * k - 0.05 * k * k : 57) + 0.88 * (oat - 30)),
    step: (i, k, w, h, q) => {
      const wet = i.cond === 'Wet', s = i.slope || 0, hh = h * h / 100, tail = Math.max(0, -i.hw), head = Math.max(0, i.hw);
      return [wet ? 1.5 * q - 10.6 + 0.64 * k + 0.376 * h - 0.46 * hh + s * 0.03 * w - 0.25 * tail + 0.07 * head : 0.45 * k + 0.283 * h - 0.367 * hh + s - 0.13 * tail + 0.04 * head, 0.47 * k + 0.174 * h - 0.188 * hh, -0.16 * k - 0.075 * h + 0.056 * hh];
    },
    id: { type: 'B38M', model: '737-8', rating: () => '25K', sfp: () => true, air: () => 0, name: () => 'B737-8 (LEAP-1B25)' }
  };
})());

if (typeof land738 === 'function') B38M.land = land738(B38M, { // the home page has the take-off part only (rtow.js)
  S: 127, CD: { 15: 0.29299, 30: 0.33053, 40: 0.36338 }, CL: 0.62641, REV: [0, 7402.7, 14704], IDLE: 19463, AIR: [1.114, -1.3964, 2.789, 2.6181], wetMax: 1.0092, dis: [0.7356, 0], STDL: {}, STDD: 1,
  MU: { Dry: [0.42531, -0.00076881], Good: [0.36508, 0.00079837], Medium: [0.19558, 0.00011417], Poor: [0.05688, -0.000031793] }, AUTO: { MAX: 4.3173, 3: 2.7234, 2: 1.8609, 1: 1.4844 },
  // approach climb with flaps 15; used for all landing flaps
  climb: i => { const cold = i.oat <= 5, high = i.k > 8; return 1000 * (0.973 * B38M.climb(i, i.k, i.oat) + (i.ac === 'OFF' ? 1.05 : 0) - (i.ai === 'ENG' ? high ? 1.1 : cold ? 0.1 : 0.9 : i.ai === 'ENG+WING' ? high ? cold ? 3.85 : 4.1 : cold ? 0.25 : 1.8 : 0)); },
  ga: () => 0
});
