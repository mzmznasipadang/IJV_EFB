// Landing page for the A330 family. Shares the input column, keypad and runway drawing with a330.js.
// The figures come from our own physical model, like a330calc.js: no manufacturer performance database.
'use strict';
A330.land = (() => {
  const G = 9.80665, KT = 0.514444, { context, climb } = A330;
  const CL = { FULL: 2.4, 3: 2.22 }, GA = { FULL: '3', 3: '2' }; // lift for VLS; configuration after the go-around flap step
  // wheel braking coefficient of the whole aircraft by runway condition code
  const MU = { 6: 0.238, 5: 0.155, 4: 0.12, 3: 0.103, 2: 0.07, 1: 0.038 }, GACOR = 2.1, AUTO = { LOW: [1.7, 4], MED: [3, 2] };
  const vls = (w, conf, A) => Math.max(118, Math.round(1.23 * Math.sqrt(2 * w * G / (1.225 * A.S * CL[conf])) / KT));
  function stop(c, w, v0, hw, mu, rev, target, slope) { // distance from touchdown to standstill, v0 in kt CAS
    let v = v0 * KT * c.a.tas, d = 0; mu *= c.A.lm || 1; const h = hw * KT, dt = 0.1; let a0 = 0;
    for (let i = 0; i < 3000 && v - h > 0; i++) {
      const q = 0.5 * c.a.rho * v * v * c.A.S, cas = v / KT / c.a.tas, r = rev ? (cas > 70 ? 0.42 : 0.12) * (c.A.rev || 191000) / w : -0.03;
      a0 = mu * Math.max(0, G - q * 0.1 / w) + q * 0.16 / w + r; if (target) a0 = Math.min(a0, target); a0 += G * slope / 100;
      if (a0 < 0.1) return 1e5; d += Math.max(0, v - h) * dt; v -= a0 * dt;
    }
    return d;
  }
  function one(i, w, conf) {
    const disp = i.mode === 'Dispatch', isaT = 15 - 1.98 * i.elev / 1000, c = context({ type: i.type, elev: i.elev, qnh: disp ? 1013.25 : i.qnh, oat: disp ? isaT : i.oat, hw: 0, cond: 'Dry', ice: 'Off', air: 'On' });
    const V = vls(w, conf, c.A), ice = /accretion/.test(i.ice) ? conf === '3' ? 10 : 5 : 0, wind = Math.min(15, Math.max(0, Math.round(i.head / 3))), athr = disp || i.tech !== 'MAN' ? 5 : 0;
    const cor = Math.max(wind, athr, ice), vp = disp ? 0 : i.vp, vapp = V + cor + vp, gs = (v, h) => Math.max(40, v * c.a.tas - h) * KT; let ld, fld;
    if (disp) { // factored planning distance: dry figure over 60 %, 15 % more when wet, contaminated at least 115 % of the actual distance
      const h = i.hw > 0 ? i.hw * 0.5 : i.hw * 1.5, run = (mu, rev) => gs(V, h) * 4.2 + gs(V * 0.97, h) * 1 + stop(c, w, V * 0.96, h, mu, rev, 0, 0), dry = run(MU[6] / 0.9, false);
      ld = i.rcc >= 5 ? dry : run(MU[i.rcc], true); fld = i.rcc === 6 ? dry / 0.6 : i.rcc === 5 ? dry / 0.6 * 1.15 : Math.max(dry / 0.6 * 1.15, ld * 1.15);
    } else {
      const au = AUTO[i.brk], t = au ? au[1] : 1.5, air = i.tech === 'AUTO' ? 8 : 7;
      ld = gs(vapp * 0.98, i.hw) * air + gs(vapp * 0.95, i.hw) * t + stop(c, w, vapp * 0.94, i.hw, MU[i.rcc], i.rev, au ? au[0] : 0, i.slope); fld = ld * 1.15;
    }
    // one engine out, gear up, approach climb configuration, 500 ft above the runway
    const g = context({ type: i.type, elev: i.elev + 500, qnh: i.qnh, oat: i.oat - 1, hw: 0, cond: 'Dry', ice: /wing/.test(i.ice) ? 'Engine and wing' : i.ice, air: i.air }), gc = GA[conf], grad = climb(g, w, gc, i.oat - 1, vls(w, conf, c.A) + (conf === 'FULL' ? 6 : 8), false) * 100 - GACOR - (ice ? 0.4 : 0);
    return { conf, vls: V, vapp, cor, dv: { wind, athr, ice, vp }, ld: Math.round(ld), fld: Math.round(fld), ga: grad };
  }
  function limit(i, w, conf) { const r = one(i, w, conf); return r.fld > i.lda ? 'Runway' : r.ga < i.min ? 'Go-around gradient' : ''; }
  // i: type, mode, elev, qnh, oat, hw (tailwind negative), head (steady headwind), lda, slope, rcc 6-1, ice, air, conf FULL | 3 | AUTO, lw, vp, tech MAN | ATHR | AUTO, brk, rev, min (%)
  return i => {
    // Auto on the A330: CONF 3 when the landing performance permits, less time and fuel on the approach (FCTM, green operating procedures; user, 2026-12-29). A340: FULL first
    const confs = i.conf === 'AUTO' ? i.type === 'A345' ? ['FULL', '3'] : ['3', 'FULL'] : [i.conf], conf = confs.find(k => !limit(i, i.lw, k)) || (confs.length > 1 && limit(i, i.lw, '3') === 'Runway' ? 'FULL' : confs[0]), r = one(i, i.lw, conf);
    const any = w => confs.some(k => !limit(i, w, k)) ? '' : limit(i, w, confs[confs.length - 1]); // highest weight with any CONF the crew allows
    let lo = 120000, hi = i.type === 'A345' ? 330000 : 276000, lim = any(hi) || 'Maximum weight'; if (any(lo)) lo = 0; else if (lim === 'Maximum weight') lo = hi; else while (hi - lo > 100) { const m = (lo + hi) / 2, b = any(m); if (b) { hi = m; lim = b; } else lo = m; }
    return { ...r, mlw: Math.floor(lo / 100) * 100, lim, over: limit(i, i.lw, conf) };
  };
})();

const LKF = [
  ['apt', 'AIRPORT', '', 'apt'], ['rwy', 'RWY', '', 'rwy'], null,
  ['wind', 'WIND', '°/kt', 'wind'], ['oat', 'OAT', '°C', 'num'], ['qnh', 'QNH', 'hPa', 'num'], ['cond', 'RWY COND', '', 'list'], ['ice', 'A-ICE', '', 'list'], null,
  ['lw', 'LW', 't', 'num'], ['conf', 'LDG CONF', '', 'list'], ['air', 'AIR COND', '', 'list'], ['appr', 'APPR TYPE', '', 'list'], ['ga', 'GA GRADIENT', '%', 'num'], ['vp', 'VPILOT', 'kt', 'num'], ['tech', 'LDG TECH', '', 'list'], ['brk', 'BRK MODE', '', 'list'], ['rev', 'REV', '', 'list']
];
const LKDISP = ['vp', 'tech', 'brk', 'rev']; // fixed by the rules for a dispatch computation
const LKL = {
  cond: [['6', '6 - Dry'], ['5', '5 - Good'], ['4', '4 - Good to medium'], ['3', '3 - Medium'], ['2', '2 - Medium to poor'], ['1', '1 - Poor']],
  ice: [['Off', 'Off'], ['Engine', 'Engine'], ['Engine and wing', 'Engine and wing'], ['Engine and wing, ice accretion', 'Engine, wing, ice accretion']],
  conf: [['3', 'CONF 3'], ['FULL', 'CONF FULL'], ['AUTO', 'Auto (standard)']], air: [['Off', 'Off'], ['On', 'On (standard)']], appr: [['Normal', 'Normal (standard)'], ['CAT II', 'CAT II']],
  tech: [['MAN', 'Manual, A/THR off'], ['ATHR', 'Manual, A/THR on'], ['AUTO', 'Autoland']], brk: [['Manual', 'Manual (standard)'], ['LOW', 'Autobrake LOW'], ['MED', 'Autobrake MED']], rev: [['Yes', 'Yes'], ['No', 'No']]
};
const lkLists = f => f?.type === 'A345' ? LKL : { ...LKL, conf: [LKL.conf[0], LKL.conf[1], ['AUTO', 'Auto, CONF 3 first']] };
const LKH = { oat: TKH.oat, qnh: TKH.qnh, cond: 'Runway condition code.', ice: 'Anti-ice during approach and go-around.', lw: 'Tonnes or kilograms. LOAD takes the planned landing weight.', conf: 'Auto on the A330: CONF 3 when the landing performance permits, otherwise CONF FULL. A340: CONF FULL, or CONF 3 when the go-around needs it.', air: 'Packs during a go-around.', appr: 'CAT II raises the minimum go-around gradient to 2.5 % (A340: always 2.7 %).', ga: 'Gradient on the approach chart, 2.1 to 10.0 %. MIN uses the regulatory minimum.', vp: 'Speed added by the crew, 0 to 15 kt.', tech: 'Landing technique.', brk: 'Braking used for the computation.', rev: 'Credit for reverse thrust.' };
const lkFields = f => LKF.filter(q => !q || f.lk.mode !== 'Dispatch' || !LKDISP.includes(q[0]));
const lkLw = f => f.lk.lw || Math.round((load(f).zfw + Math.max(0, nav(f).dest)) / 100) * 100;
const lkMin = (x, f = F()) => x.ga ?? (f?.type === 'A345' ? 2.7 : x.appr === 'CAT II' ? 2.5 : 2.1); // four engines: 2.7 % (CS 25.121)
const LKSTD = { mode: 'In-flight', conf: 'AUTO', air: 'On', appr: 'Normal', brk: 'Manual', vp: 0 };
function lkState(f) {
  const x = f.lk ??= {}; if (x.init) return x; const a = f.o.to, p = { ld: {} }; preset(p, 'ld', a); const m = p.ld;
  Object.assign(x, { init: 1, apt: a.icao, ...LKSTD, rwy: a.rwy || undefined });
  if (m.wd !== undefined || m.ws !== undefined) { x.wd = num(m.wd); x.ws = num(m.ws); if (m.wg) x.wg = num(m.wg); } if (m.oat !== undefined) x.oat = num(m.oat); if (m.qnh !== undefined) x.qnh = num(m.qnh); if (a.metar) x.cond = m.cond === 'Wet' ? '5' : '6';
  if (x.rwy && !tkRunways(f).some(r => r.id === x.rwy)) delete x.rwy;
  return x;
}
const lkMissing = f => { const x = f.lk, d = x.mode === 'Dispatch'; return [!x.rwy && 'rwy', x.ws === undefined && 'wind', x.oat === undefined && 'oat', !x.qnh && 'qnh', !x.cond && 'cond', !x.ice && 'ice', !d && !x.tech && 'tech', !d && !x.rev && 'rev'].filter(Boolean); };
function lkShow(f, k) {
  const x = f.lk; if (['apt', 'rwy', 'wind', 'oat', 'qnh'].includes(k)) return tkShow(f, k);
  if (k === 'lw') return (lkLw(f) / 1000).toFixed(1); if (k === 'ga') return x.ga == null ? 'Min (standard)' : x.ga.toFixed(1); if (k === 'vp') return String(x.vp);
  return lkLists(f)[k].find(o => o[0] === x[k])?.[1] || null;
}
const lkIn = (f, r, w) => ({ rwy: r.id, len: r.len, elev: Math.round(r.elev), lw: lkLw(f), hw: w.h, xw: w.x, gx: w.gx, tail: w.tail });
function lkCompute(f) {
  const x = f.lk, r = tkRunways(f).find(q => q.id === x.rwy), w = tkWind(x, r);
  const R = A330.land({ type: f.type === 'A330' ? 'A333' : f.type, mode: x.mode, elev: r.elev, qnh: x.qnh, oat: x.oat, hw: w.tail ? -w.tail : w.h, head: Math.max(0, w.h), lda: r.len, slope: r.slope, rcc: +x.cond, ice: x.ice, air: x.air, conf: x.conf, lw: lkLw(f), vp: num(x.vp), tech: x.tech, brk: x.brk, rev: x.rev === 'Yes', min: lkMin(x, f) });
  return { ...R, src: 'est', at: Date.now(), in: lkIn(f, r, w) };
}
const lkXw = c => ({ 6: 'Dry', 5: 'Wet', 4: 'Medium', 3: 'Medium', 2: 'Medium/Poor', 1: 'Poor' }[c]);
function lkApply(f) { const x = f.lk, R = x.res; Object.assign(f.ld, { init: 1, rwy: R.in.rwy, len: R.in.len, wd: x.wd, ws: x.ws, wg: x.wg || '', oat: x.oat, qnh: x.qnh, cond: lkXw(x.cond), flap: R.conf === 'FULL' ? 'FULL' : 'CONF 3', vref: R.vls || '', law: R.in.lw }); }
function lkDrop(f) { f.lk.res = null; ['flap', 'vref', 'law'].forEach(k => delete f.ld[k]); }
function lkResult(f, R) {
  const x = f.lk, i = R.in, T = typeOf(f), pg = U.tkp || 'res', d = x.mode === 'Dispatch', man = R.src === 'man', row = (a, b, u = '') => `<div><span>${a}</span><b>${b} <small>${u}</small></b></div>`, warn = [], k = lkXw(x.cond), left = i.len - R.fld, L = d ? ['ALD', 'RLD'] : ['LD', 'F-LD'], t = v => v ? (v / 1000).toFixed(1) : '–';
  if (R.fld > i.len) warn.push(['x', `${L[1]} is ${n0(-left)} m longer than the runway.`]); if (R.ga != null && R.ga < lkMin(x)) warn.push(['x', `Go-around gradient ${R.ga.toFixed(1)} % is below the required ${lkMin(x).toFixed(1)} %.`]);
  if (i.gx > T.xw[k]) warn.push(['x', `Crosswind ${i.gx} kt is above the limit of ${T.xw[k]} kt.`]); if (i.tail > T.tw) warn.push(['x', `Tailwind ${i.tail} kt is above the limit of ${T.tw} kt.`]); if (i.lw > T.mlw) warn.push(['x', `LW is above the structural maximum of ${t(T.mlw)} t.`]);
  if (!x.lw && !f.closed && Math.abs(lkLw(f) - i.lw) > 1000) warn.push(['x', 'The planned landing weight has changed. Select MODIFY and compute again.']);
  const s = man ? TKSRC.man : ['', 'vGIA estimate', d ? 'Dispatch figures from the EFB model.' : 'In-flight figures from the EFB model.'], ga = R.ga == null ? '' : row(`EO GA gradient at ${n0(i.elev + 500)} ft`, R.ga.toFixed(1), '%'), mlw = row('MLW (performance)', t(R.mlw), 't');
  const nav = `<div class="tkn" role="tablist">${[['res', 'Results'], ['spd', 'Speeds'], ['dis', 'Distances']].map(([a, b]) => `<button role="tab" aria-selected="${pg === a}" data-a="tkPage" data-k="${a}">${b}</button>`).join('')}</div>`; let b;
  if (pg === 'spd') b = `<div class="tkt">${row('VLS', R.vls || '–', 'kt')}${R.dv ? row('Approach correction', R.cor, 'kt') + row('ΔV pilot', R.dv.vp, 'kt') : ''}${row('VAPP', R.vapp, 'kt')}</div>${R.dv ? `<h3>Approach correction is the highest of</h3><div class="tkt">${row('ΔV wind (1/3 headwind)', R.dv.wind, 'kt')}${row('ΔV A/THR', R.dv.athr, 'kt')}${row('ΔV ice accretion', R.dv.ice, 'kt')}</div>` : ''}`;
  else if (pg === 'dis') b = `<div class="tkt">${row(L[0], n0(R.ld), 'm')}${row(L[1], n0(R.fld), 'm')}${row('Runway length', n0(i.len), 'm')}${row('Margin', (left < 0 ? '−' : '') + n0(Math.abs(left)), 'm')}</div><div class="tkt">${mlw}${row('Limitation', R.lim)}</div><p class="mu sm">${d ? 'RLD is the dry distance divided by 0.6, plus 15 % on a wet runway.' : 'F-LD is LD plus 15 %.'} The runway length is the full length. A displaced threshold is not known to the EFB, so compare it with the LDA on your chart and change the runway length if needed.</p>`;
  else b = `<div class="tkt">${row('LDG CONF', R.conf)}${row('VAPP', R.vapp, 'kt')}${ga}${mlw}</div><div class="tkt">${row(L[0], n0(R.ld), 'm')}${row(L[1], n0(R.fld), 'm')}</div><div class="form">${bind('Approach', 'f.ld.app')}${bind('Minimum (ft)', 'f.ld.min')}</div>`;
  return `${warn.map(m => `<div class="note ${m[0]}">${m[1]}</div>`).join('')}<div class="tksrc ${s[0]}"><b>${s[1]}</b> ${s[2]}</div>${nav}${b}<p class="mu sm">${man ? 'Check the entries against their source.' : 'Obstacles in the go-around are not considered.'} For flight simulation only.</p>`;
}
function lkManual(f) {
  const i = (id, l, p = '') => `<label class="f">${l}<input id="tm-${id}" inputmode="decimal" autocomplete="off" placeholder="${p}"></label>`;
  return `<h2>Enter results</h2><p class="mu sm">Use the same inputs in both tools: ${esc(f.lk.apt)} ${esc(f.lk.rwy)}, LW ${(lkLw(f) / 1000).toFixed(1)} t.</p><div class="form"><label class="f">LDG CONF<select id="tm-conf">${['FULL', '3'].map(c => `<option ${f.lk.conf === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>${i('vls', 'VLS (kt)', 'Optional')}${i('vapp', 'VAPP (kt)')}${i('ld', 'LD (m)')}${i('fld', 'F-LD (m)')}${i('mlw', 'MLW performance (t)', 'Optional')}</div><p id="tme" class="bad"></p><div class="row"><button class="btn" data-a="vpt">Open VPT</button><button class="btn" data-a="tkMan">Cancel</button><button class="btn p" data-a="tkManSave">Save results</button></div>`;
}
function lkManSave(f) {
  const x = f.lk, g = k => num($('#tm-' + k)?.value), err = m => { $('#tme').textContent = m; }, r = tkRunways(f).find(q => q.id === x.rwy), [vls, vapp, ld, fld] = ['vls', 'vapp', 'ld', 'fld'].map(k => Math.round(g(k))), m = g('mlw'), mlw = Math.round(m > 1000 ? m : m * 1000);
  if (!(vapp >= 100 && vapp <= 200) || (vls && (vls < 90 || vls > vapp))) return err('Check the speeds: VAPP from 100 to 200 kt, VLS not above VAPP.');
  if (!(ld >= 500 && ld <= fld && fld <= 6000)) return err('Check the distances: LD from 500 m, F-LD not below LD and not above 6000 m.');
  if (mlw && (mlw < 120000 || mlw > 400000)) return err('MLW must be from 120 to 300 t.');
  x.res = { src: 'man', conf: $('#tm-conf').value, vls, vapp, ld, fld, mlw, lim: '–', ga: null, at: Date.now(), in: lkIn(f, r, tkWind(x, r)) }; lkApply(f); U.tkm = 0; U.tkp = 'res'; save(); render();
}
act.lkMode = e => { const x = F().lk; x.mode = e.dataset.v; if (LKDISP.includes(U.tk)) U.tk = null; save(); render(); };
const landingOther = PAGES.landing;
PAGES.landing = f => isA330(f) ? tkPage(f) : landingOther(f);

// what the shared page needs to know about each computation
const TKP = {
  takeoff: { key: 'tk', fields: () => TKF, lists: TKL, help: TKH, state: tkState, missing: tkMissing, show: tkShow, std: (x, k) => (k === 'tow' && !x.tow) || (k === 'conf' && x.conf === 'OPT') || (k === 'air' && x.air === 'On'), result: tkResult, manual: tkManual, manSave: tkManSave, compute: tkCompute, apply: tkApply, drop: tkDrop, reset: { conf: 'OPT', air: 'On' },
    note: f => f.o.tlr ? `SimBrief runway analysis available for ${esc(f.o.tlr.icao)}, ${f.o.tlr.rw.length} runway directions.` : 'This plan has no SimBrief runway analysis. Switch on Runway Analysis in SimBrief and import the plan again for better figures. Without it the EFB uses its own estimate.' },
  landing: { key: 'lk', fields: lkFields, get lists() { return lkLists(F()); }, help: LKH, state: lkState, missing: lkMissing, show: lkShow, std: (x, k) => (k === 'lw' && !x.lw) || (k === 'ga' && x.ga == null) || (k === 'vp' && !x.vp) || { conf: 'AUTO', air: 'On', appr: 'Normal', brk: 'Manual' }[k] === (x[k] ?? 0), result: lkResult, manual: lkManual, manSave: lkManSave, compute: lkCompute, apply: lkApply, drop: lkDrop, reset: LKSTD,
    note: () => 'Landing figures are an EFB estimate for simulation.' }
};
