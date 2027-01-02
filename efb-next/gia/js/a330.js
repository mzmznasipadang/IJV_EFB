// Performance page for the A330 family: inputs on the left, result pages and runway on the right.
// Take-off is here; a330ldg.js adds landing. tkP() describes the open computation, tkx() is its data.
// Numbers come from SimBrief's runway analysis when the plan has one, otherwise from a330calc.js.
'use strict';
const isA330 = f => !!f && /^A33|^A345$/.test(f.type); // the pages of the A330 also serve the A340-500 (user, 2026-12-27)
const tkP = () => TKP[page === 'landing' ? 'landing' : 'takeoff'], tkx = f => f[tkP().key];
let RW = null; // runway table, read on first use
function rwdb() {
  if (RW) return RW; RW = new Map();
  for (const l of (window.RWYDB || '').split('\n')) { const [icao, iata, name, elev, r] = l.split('|'); if (r) RW.set(icao, { icao, iata, name, elev: +elev, rw: r.split(';').flatMap(q => { const [a, b, len, wid] = q.split(','); return [{ id: a, len: +len, wid: +wid }, { id: b, len: +len, wid: +wid }]; }) }); }
  return RW;
}
const TKF = [ // key, label, unit, kind
  ['apt', 'AIRPORT', '', 'apt'], ['rwy', 'RWY', '', 'rwy'], null,
  ['wind', 'WIND', '°/kt', 'wind'], ['oat', 'OAT', '°C', 'num'], ['qnh', 'QNH', 'hPa', 'num'], ['cond', 'RWY COND', '', 'list'], ['ice', 'A-ICE', '', 'list'], null,
  ['tow', 'TOW', 't', 'num'], ['thr', 'T.O. THRUST', '', 'thr'], ['clb', 'CLB THRUST', '', 'list'], ['conf', 'CONF', '', 'list'], ['air', 'AIR COND', '', 'list']
];
const TKL = {
  cond: A330.SURF.map(s => [s, s]), ice: [['Off', 'Off'], ['Engine', 'Engine'], ['Engine and wing', 'Engine and wing']],
  clb: [['CL', 'CL'], ['Derated climb 1', 'Derated climb 1'], ['Derated climb 2', 'Derated climb 2']],
  conf: [['1+F', 'CONF 1+F'], ['2', 'CONF 2'], ['3', 'CONF 3'], ['OPT', 'Best CONF (standard)']], air: [['Off', 'Off'], ['On', 'On (standard)']]
};
const TKH = { oat: 'Outside air temperature, −40 to 55 °C.', qnh: 'QNH, 900 to 1060 hPa.', cond: 'Condition of the whole runway.', ice: 'Anti-ice used for take-off.', clb: 'Climb thrust after thrust reduction.', conf: 'With Best CONF the EFB selects the configuration.', air: 'Packs during take-off.', shift: 'Distance from the runway start to the take-off position.', tow: 'Tonnes or kilograms. LOAD takes the value of the load sheet.', flex: 'MAX finds the highest temperature that fits. Or enter your own.' };
function tkState(f) {
  const x = f.tk ??= {}; if (x.init) return x;
  const t = f.o.tlr, p = { to: {} }; Object.assign(x, { init: 1, apt: f.o.from.icao, conf: 'OPT', air: 'On' });
  preset(p, 'to', f.o.from); const m = p.to;
  if (t && t.icao === x.apt) Object.assign(x, { rwy: t.rwy, wd: t.wd, ws: t.ws, oat: t.oat, qnh: t.qnh, cond: /dry/.test(t.cond) ? 'Dry' : /wet/.test(t.cond) ? 'Wet' : undefined });
  else { x.rwy = f.o.from.rwy || undefined; if (m.wd !== undefined || m.ws !== undefined) { x.wd = num(m.wd); x.ws = num(m.ws); if (m.wg) x.wg = num(m.wg); } if (m.oat !== undefined) x.oat = num(m.oat); if (m.qnh !== undefined) x.qnh = num(m.qnh); if (f.o.from.metar) x.cond = m.cond; }
  if (x.rwy && !tkRunways(f).some(r => r.id === x.rwy)) delete x.rwy;
  return x;
}
function tkAirport(f) { const x = tkx(f), d = rwdb().get(x.apt), o = [f.o.from, f.o.to].find(a => a.icao === x.apt) || AP[x.apt]; return { icao: x.apt, iata: o?.iata || d?.iata || '', name: o?.name || d?.name || '', elev: o?.elev || d?.elev || 0 }; }
function tkRunways(f) {
  const x = tkx(f), t = page === 'landing' ? null : f.o.tlr, el = tkAirport(f).elev, out = new Map(), crs = id => (parseInt(id, 10) || 36) * 10;
  for (const r of runways(x.apt)) out.set(r[0], { id: r[0], len: r[2], wid: r[3], elev: el, slope: 0, crs: crs(r[0]) });
  for (const r of rwdb().get(x.apt)?.rw || []) out.set(r.id, { ...r, elev: el, slope: 0, crs: crs(r.id) });
  if (t && t.icao === x.apt) for (const r of t.rw) out.set(r.id, { id: r.id, len: Math.min(r.tora, r.asda || 1e5), wid: out.get(r.id)?.wid || 0, elev: r.elev || el, slope: r.slope, crs: r.crs || crs(r.id), sb: 1 });
  const ldg = page === 'landing'; for (const [id, m] of Object.entries(rwyMore(x.apt))) { const len = ldg ? m.lda : m.tora, r = out.get(id); if (!len) out.delete(id); else out.set(id, { wid: 0, elev: el, crs: crs(id), ...r, ...(r?.sb ? {} : { len, slope: m.slope }), id, ix: m.ix, ob: m.ob }); } // AIP Indonesia
  for (const [id, ix] of Object.entries(ixMore(x.apt))) { const r = out.get(id); if (r && !r.ix?.length) r.ix = ix.filter(q => ldg || r.len - q[1] >= 1200); }
  for (const [id, len] of Object.entries(x.own?.[x.apt] || {})) out.set(id, { wid: 0, elev: el, slope: 0, crs: crs(id), ...out.get(id), id, len, own: 1, sb: 0 });
  return [...out.values()].sort((a, b) => a.id.localeCompare(b.id));
}
const tkTow = f => f.tk.tow || Math.round(load(f).tow / 100) * 100;
const ixName = (r, m) => (r?.ix || []).filter(q => q[1] === m).map(q => q[0]).join('/'); // name of the intersection, when the shift is one of the list; both sides of the runway: E17/Z
const ixLbl = (r, m) => num(m) ? ixName(r, m) || `−${num(m)} m` : ''; // shown everywhere: the name alone (user, 2026-12-28), metres only for a position without a name
const ixOf = (f, id, m) => ixLbl(tkRunways(f).find(q => q.id === id), m);
function tkWind(x, r) { const c = windC(r ? r.crs : 0, num(x.wd), num(x.ws)), g = windC(r ? r.crs : 0, num(x.wd), Math.max(num(x.ws), num(x.wg))); return { h: Math.round(c.h), x: Math.round(c.x), gx: Math.abs(Math.round(g.x)), tail: Math.max(0, -Math.round(Math.min(c.h, g.h))) }; }
const tkMissing = f => { const x = f.tk; return [!x.rwy && 'rwy', x.ws === undefined && 'wind', x.oat === undefined && 'oat', !x.qnh && 'qnh', !x.cond && 'cond', !x.ice && 'ice', !x.thr && 'thr', !x.clb && 'clb'].filter(Boolean); };

function tkCompute(f) {
  const x = f.tk, r = tkRunways(f).find(q => q.id === x.rwy), w = tkWind(x, r), len = r.len - num(x.shift), t = f.o.tlr, T = t && t.icao === x.apt && !num(x.shift) && r.sb ? t.rw.find(q => q.id === r.id) : null, tow = tkTow(f);
  const inp = { type: f.type === 'A330' ? 'A333' : f.type, apt: x.apt, rwy: r.id, full: r.len, ob: r.ob, elev: r.elev, qnh: x.qnh, oat: x.oat, hw: w.tail ? -w.tail : w.h, len, slope: r.slope, cond: x.cond, ice: x.ice, air: x.air, conf: x.conf, tow, thr: x.thr, flex: x.thr === 'FLEX' ? x.flex ?? null : null, clb: x.clb };
  let out, src = 'est';
  if (T && T.v1 && T.vr && T.v2) {
    const c = /^1/.test(T.conf) ? '1+F' : /[23]/.exec(T.conf)?.[0], tw = windC(r.crs, t.wd, t.ws), ti = { ...inp, qnh: t.qnh, oat: t.oat, hw: Math.round(tw.h), cond: /wet/.test(t.cond) ? 'Wet' : 'Dry', ice: /on/i.test(T.ice) ? 'Engine' : 'Off', air: /off/i.test(T.bleed) ? 'Off' : 'On', conf: c, tow: t.tow, thr: /flex/i.test(T.thr) ? 'FLEX' : 'TOGA', flex: null };
    const same = c && Math.abs(tow - t.tow) <= 500 && inp.qnh === ti.qnh && inp.oat === ti.oat && inp.hw === ti.hw && ['cond', 'ice', 'air', 'thr'].every(k => inp[k] === ti[k]) && (x.conf === 'OPT' || x.conf === c) && (inp.flex == null || inp.flex === T.flex);
    const own = A330.calc({ ...inp, conf: x.conf === 'OPT' && c ? c : inp.conf, flex: null });
    if (same) { out = { ...(own.error ? { g2: null, all: null, maxalt: null } : own), error: null, conf: c, flex: ti.thr === 'FLEX' ? T.flex : null, maxFlex: T.flex || null, v1: T.v1, vr: T.vr, v2: T.v2, gd: T.gd || A330.greenDot(tow, f.type), lim: T.lim || '–', d: { v1: T.dv1, asd: T.asd, tod: T.tod }, mtow: T.mtow, mlim: '' }; src = 'sb'; }
    else if (c) { // shift our own estimate by its difference to SimBrief at SimBrief's conditions
      const ref = A330.calc(ti);
      if (!own.error && !ref.error) {
        const df = ti.thr === 'FLEX' && ref.flex ? T.flex - ref.flex : 0, max = Math.min(70, own.maxFlex + df), ok = max > Math.max(x.oat, own.tref), flex = inp.thr === 'FLEX' && ok ? inp.flex ?? max : null, v2 = own.v2 + T.v2 - ref.v2, vr = Math.min(v2 - 3, own.vr + T.vr - ref.vr), asd = own.d.asd + (T.asd ? T.asd - ref.d.asd : 0), tod = own.d.tod + (T.tod ? T.tod - ref.d.tod : 0);
        if (inp.flex != null && inp.flex > max) out = { error: `FLEX ${inp.flex} °C is too high. The maximum is ${max} °C.`, mtow: own.mtow };
        else out = { ...own, flex, maxFlex: max, v2, vr, v1: Math.min(vr, own.v1 + T.v1 - ref.v1), d: { asd, tod, v1: own.d.v1 }, mtow: T.mtow ? own.mtow + T.mtow - ref.mtow : own.mtow };
        if (out.error || (asd <= len && tod <= len && out.v1 > 100 && out.mtow >= tow)) src = 'adj'; else out = null;
      }
    }
  }
  out ||= A330.calc(inp);
  return { ...out, src, sbNo: !!(T && !T.v1), at: Date.now(), in: { rwy: r.id, len, full: r.len, elev: Math.round(r.elev), tow, hw: w.h, xw: w.x, gx: w.gx, tail: w.tail, thr: x.thr } };
}

// ---- page ----
function tkShow(f, k) {
  const x = tkx(f), r = x.rwy && tkRunways(f).find(q => q.id === x.rwy), L = k => TKL[k].find(o => o[0] === x[k])?.[1];
  switch (k) {
    case 'apt': { const a = tkAirport(f); return `${a.icao}${a.iata ? '/' + a.iata : ''}`; }
    case 'rwy': return r ? r.id + (num(x.shift) ? ' ' + ixLbl(r, x.shift) : '') : null;
    case 'wind': return x.ws === undefined ? null : `${z(x.wd, 3)}/${x.ws}${x.wg ? 'G' + x.wg : ''}`;
    case 'oat': { if (x.oat === undefined) return null; const d = Math.round(isa(r ? r.elev : tkAirport(f).elev, x.qnh, x.oat).dev); return `${x.oat} <small>ISA ${d >= 0 ? '+' : '−'}${Math.abs(d)}</small>`; }
    case 'qnh': return x.qnh || null; case 'tow': return (tkTow(f) / 1000).toFixed(1);
    case 'thr': return !x.thr ? null : x.thr === 'TOGA' ? 'TOGA' : 'FLEX ' + (x.flex ?? 'MAX');
    default: return L(k) || null;
  }
}
function tkRunwaySvg(f, r, res) {
  if (!r) return ''; const ldg = page === 'landing', x = tkx(f), H = U.tkH || 480, top = 14, bot = H - 14, y = d => bot - (d / r.len) * (bot - top), sh = num(x.shift), w = tkWind(x, r), m = (d, t, c, side) => { const q = y(sh + d); return `<path class="mk ${c}" d="M${side < 0 ? 62 : 92} ${q}H${side < 0 ? 118 : 148}"/><text class="${c}" x="${side < 0 ? 58 : 152}" y="${q - 3}" text-anchor="${side < 0 ? 'end' : 'start'}">${t}</text><text class="${c}" x="${side < 0 ? 58 : 152}" y="${q + 12}" text-anchor="${side < 0 ? 'end' : 'start'}">${n0(d)} m</text>`; };
  const ar = res && !res.error, step = 500; let mark = ''; for (let d = step; d < r.len; d += step) mark += `<path class="tk5" d="M118 ${y(d)}h5"/>`;
  const hx = w.x, hh = w.h, wind = x.ws === undefined ? '' : `<g transform="translate(182 ${bot - 80})"><circle r="3" class="wd"/>${hh ? `<path class="wd" d="M0 0V${hh > 0 ? 34 : -34}m-5 ${hh > 0 ? -7 : 7}l5 ${hh > 0 ? 7 : -7}l5 ${hh > 0 ? -7 : 7}"/><text class="wt2" x="0" y="${hh > 0 ? 50 : -40}">${Math.abs(hh)}</text>` : ''}${hx ? `<path class="wd" d="M0 0H${hx > 0 ? -34 : 34}m${hx > 0 ? 7 : -7} -5l${hx > 0 ? -7 : 7} 5l${hx > 0 ? 7 : -7} 5"/><text class="wt2" x="${hx > 0 ? -43 : 43}" y="4">${Math.abs(hx)}</text>` : ''}</g>`;
  return `<svg viewBox="-50 0 280 ${H}" role="img" aria-label="Runway ${r.id}, ${r.len} m"><rect x="62" y="${top}" width="56" height="${bot - top}" class="rw"/><path class="cln" d="M90 ${top + 26}V${bot - 58}"/><rect x="66" y="${top + 4}" width="48" height="6" fill="#fff"/><path d="M68 ${bot - 6}h44" stroke="#fff" stroke-width="9" stroke-dasharray="3 3.8"/><text class="id" x="90" y="${bot - 22}">${esc(r.id)}</text><text class="ln" transform="translate(95 ${Math.round(bot - (bot - top) * 0.24)}) rotate(-90)">${n0(r.len)} m</text>${mark}${sh ? `<path class="mk s" d="M58 ${y(sh)}H122"/>` : ''}${ar && ldg ? lkMarks(r, res, y, m) : ''}${ar && res.d?.asd ? m(res.d.asd, 'ASD', 'a', -1) : ''}${ar && res.d?.v1 ? m(res.d.v1, 'V1', 'v', -1) : ''}${ar && res.d?.lift ? m(res.d.lift, 'Lift-off', 'l', 1) : ''}${wind}</svg>${ldg ? '<svg class="thr" viewBox="0 0 60 18" aria-hidden="true"><path d="M30 1L58 17H2z"/></svg>' : `<button class="tkfull" data-a="tkOpen" data-k="shift" ${x.res || f.closed ? 'disabled' : ''}>${ixLbl(r, sh) || 'FULL'}</button>`}`;
}
function lkMarks(r, R, y, m) {
  const a = y(Math.min(R.fld, r.len)), top = y(r.len), left = r.len - R.fld; // margin bar from F-LD to the runway end
  return `${R.ld <= r.len ? m(R.ld, tkx(F()).mode === 'Dispatch' ? 'ALD' : 'LD', 'l', -1) : ''}${left >= 0 ? m(R.fld, tkx(F()).mode === 'Dispatch' ? 'RLD' : 'F-LD', 'a', -1) + `<path class="mgn" d="M132 ${a}V${top}"/><text class="a" x="142" y="${(a + top) / 2 - 3}">margin</text><text class="a" x="142" y="${(a + top) / 2 + 15}">${n0(left)} m</text>` : ''}`;
}
const obNote = f => { const r = tkRunways(f).find(q => q.id === tkx(f).rwy); return !r?.ob ? 'Obstacles are not known here and not considered.' : r.ob.length ? `Obstacles of the AIP in the departure path: ${r.ob.map(([d, h]) => `${h} ft at ${n0(d)} m`).join(', ')} after the runway end.` : 'The AIP has no obstacle in the straight departure path.'; };
const TKSRC = { man: ['ok', 'Entered by crew', 'Figures typed in from another performance tool.'], sb: ['ok', 'SimBrief runway analysis', 'Same conditions as in the flight plan.'], adj: ['i', 'SimBrief, adjusted', 'Your inputs differ from the flight plan, so the EFB corrected the SimBrief figures.'], est: ['', 'vGIA estimate', 'No matching SimBrief runway analysis. Figures come from the EFB model.'] };
function tkResult(f, R) {
  const x = f.tk, i = R.in, pg = U.tkp || 'res', row = (a, b, u = '') => `<div><span>${a}</span><b>${b} <small>${u}</small></b></div>`, thr = R.flex != null ? `FLEX ${R.flex}` : 'TOGA', T = typeOf(f), k = { Dry: 'Dry', Wet: 'Wet', 'Compacted snow': 'Medium' }[x.cond] || 'Medium/Poor', el = i.elev, warn = [];
  if (R.error) warn.push(['x', R.error + (R.mtow ? ` Maximum weight: ${(R.mtow / 1000).toFixed(1)} t.` : '')]);
  if (i.gx > T.xw[k]) warn.push(['x', `Crosswind ${i.gx} kt is above the limit of ${T.xw[k]} kt.`]); if (i.tail > T.tw) warn.push(['x', `Tailwind ${i.tail} kt is above the limit of ${T.tw} kt.`]); if (!R.error && R.mtow && i.tow > R.mtow && i.tow <= T.mtow) warn.push(['x', `TOW is above the RTOW of ${(R.mtow / 1000).toFixed(1)} t for this runway. Reduce the load, or wait for better conditions.`]); if (i.tow > T.mtow) warn.push(['x', `TOW is above the structural maximum of ${(T.mtow / 1000).toFixed(1)} t.`]);
  if (!R.error && i.thr === 'FLEX' && R.flex == null) warn.push(['', 'No FLEX is possible with these conditions. Use TOGA.']); if (R.sbNo) warn.push(['', 'SimBrief found no solution for this runway.']); if (!x.tow && Math.abs(load(f).tow - i.tow) > 500) warn.push(['x', 'The load sheet has changed. Select MODIFY and compute again.']);
  const head = warn.map(m => `<div class="note ${m[0]}">${m[1]}</div>`).join(''); if (R.error) return head;
  const s = TKSRC[R.src], nav = `<div class="tkn" role="tablist">${[['res', 'Results'], ['mcdu', 'MCDU'], ['clb', 'Climb']].map(([a, b]) => `<button role="tab" aria-selected="${pg === a}" data-a="tkPage" data-k="${a}">${b}</button>`).join('')}</div>`;
  let b;
  if (pg === 'mcdu') b = `<div class="mcdu"><h3>TAKE OFF</h3><div><i>V1</i><b>${R.v1}</b></div><div><i>FLP RETR</i><b class="o">F=---</b></div><div class="e"><i>RWY</i><b>${esc(i.rwy)}</b></div><div><i>VR</i><b>${R.vr}</b></div><div><i>SLT RETR</i><b class="o">S=---</b></div><div class="e"><i>TO SHIFT</i><b><em>[M]</em> ${num(x.shift)}</b></div><div><i>V2</i><b>${R.v2}</b></div><div><i>CLEAN</i><b>O=${R.gd}</b></div><div class="e"><i>FLAPS/THS</i><b>${R.conf === '1+F' ? 1 : R.conf}/${esc(f.ls.trim || '[  ]')}</b></div><div><i>THR RED/ACC</i><b>${el + 1500}/${el + 1500}</b></div><div></div><div class="e"><i>${R.flex != null ? 'FLEX TO TEMP' : 'THRUST'}</i><b>${R.flex != null ? R.flex + '°' : 'TOGA'}</b></div><div></div><div></div><div class="e"><i>ENG OUT ACC</i><b>${el + 1000}</b></div></div><p class="mu sm">THS comes from the load sheet. F and S speeds are shown by the aircraft.</p>`;
  else if (pg === 'clb') b = `<div class="tkt">${row('THR RED / ACC height', '1500 / 1500', 'ft')}${row('Climb speed limit', '250', 'kt below FL100')}${row('Final climb speed', '300', 'kt')}${row('CLB thrust', esc(x.clb))}${R.maxalt ? row('Highest engine-out ACC altitude', n0(Math.round((el + R.maxalt) / 10) * 10), 'ft') : ''}</div>${R.all != null ? `<h3 style="margin-top:14px">All engines, average to 5 000 ft above the runway</h3><div class="tkt">${row('Gradient', (R.all * 100).toFixed(1), '%')}${row('Climb', n0(R.all * 6076), 'ft/NM')}${row('Rate of climb', n0(Math.round(R.fpm / 10) * 10), 'ft/min')}</div>` : ''}<p class="mu sm">Climb figures on this page are EFB estimates. Compare the gradient with the one on the SID chart.</p>`;
  else b = `<div class="tkt">${row('CONF', R.conf)}${row('Thrust', thr, R.flex != null ? '°C' : '')}${row('V1', R.v1, 'kt')}${row('VR', R.vr, 'kt')}${row('V2', R.v2, 'kt')}${row('Limitation', esc(R.lim))}${row('ENG OUT ACC', n0(el + 1000), 'ft')}${row('Green dot', R.gd, 'kt')}</div><div class="tkt">${row('MTOW (performance)', R.mtow ? (R.mtow / 1000).toFixed(1) : '–', 't')}${row('Runway left after ASD', R.d.asd ? n0(i.len - R.d.asd) : '–', 'm')}</div><label class="f">Engine-out procedure<textarea rows="3" data-b="f.to.eo" placeholder="No procedure in the EFB. Enter the one from your charts.">${esc(f.to.eo || '')}</textarea></label>`;
  return `${head}<div class="tksrc ${s[0]}"><b>${s[1]}</b> ${s[2]}</div>${nav}${b}<p class="mu sm">${R.src === 'man' ? 'Check the entries against their source.' : R.src === 'est' ? obNote(f) : 'Obstacles are considered only as far as SimBrief does.'} For flight simulation only.</p>`;
}
const ixPick = f => { const x = f.tk, r = tkRunways(f).find(q => q.id === x.rwy); return r?.ix?.length ? `<div class="tko">${[['FULL', 0], ...[...new Set(r.ix.map(q => q[1]))].map(m => [ixName(r, m), m])].map(([n, m]) => `<button data-a="tkIx" data-v="${m}" aria-pressed="${num(x.shift) === m}"><span><b>${n}</b></span></button>`).join('')}</div><p class="mu sm">Intersections: © OpenStreetMap contributors. Check them with your chart.</p>` : ''; };
act.tkIx = e => { const x = F().tk, m = num(e.dataset.v); if (m) x.shift = m; else delete x.shift; U.tk = null; save(); render(); };
const DEC = ['tow', 'lw', 'ga']; // fields with a decimal point
function tkPop(f) {
  const k = U.tk; if (!k) return ''; const P = tkP(), x = tkx(f), title = { shift: 'T.O. SHIFT', flex: 'FLEX', apt: 'AIRPORT', own: 'OTHER RUNWAY' }[k] || P.fields(f).find(q => q && q[0] === k)[1], h = P.help[k] || TKH[k] ? `<p>${P.help[k] || TKH[k]}</p>` : '';
  const li = (v, t, on, a = 'tkSet') => `<button data-a="${a}" data-v="${esc(v)}" aria-pressed="${!!on}"><span>${t}</span>${on ? '✓' : ''}</button>`; let b;
  if (k === 'apt') b = `<input id="tkq" type="search" placeholder="ICAO, IATA or name" aria-label="Search airport" autocomplete="off"><div class="tko" id="tkl"></div>`;
  else if (k === 'rwy') b = `<div class="tko">${tkRunways(f).map(r => li(r.id, `<b>${esc(r.id)}</b> <small>${n0(r.len)} m${r.own ? ' · own entry' : ''}</small>`, r.id === x.rwy)).join('') || '<p>No runway of 1800 m or more is known here.</p>'}</div><button class="btn" data-a="tkOpen" data-k="own">Add or change a runway</button>`;
  else if (k === 'own') b = `<div class="form"><label class="f">Runway<input id="tkoi" maxlength="3" value="${esc(x.rwy || '')}" placeholder="25R"></label><label class="f">Length (m)<input id="tkol" inputmode="numeric" placeholder="3000"></label></div><button class="btn p" data-a="tkOwn">Save runway</button><p id="tke" class="bad"></p>`;
  else if (k === 'thr') b = `<div class="tko">${li('TOGA', 'TOGA', x.thr === 'TOGA')}${li('FLEX', 'FLEX', x.thr === 'FLEX')}</div>`;
  else if (P.lists[k]) b = `<div class="tko">${P.lists[k].map(o => li(o[0], o[1], o[0] === x[k])).join('')}</div>`;
  else {
    const W = k === 'wind', B = U.tkb; b = `${W ? `<div class="tkw">${[['Direction', '°'], ['Speed', 'kt'], ['Gust', 'kt']].map(([t, u], i) => `<button data-a="tkWi" data-i="${i}" aria-pressed="${U.tki === i}"><small>${t}</small>${esc(B[i] || '–')} <small>${u}</small></button>`).join('')}</div>` : `<output class="tkv">${esc(B[0] || '–')} <small>${{ oat: '°C', flex: '°C', qnh: 'hPa', tow: 't', lw: 't', ga: '%', vp: 'kt', shift: 'm' }[k]}</small></output>`}<div class="tkk">${['1', '2', '3', 'DEL', '4', '5', '6', k === 'flex' ? 'MAX' : k === 'ga' ? 'MIN' : ['tow', 'lw'].includes(k) ? 'LOAD' : k === 'oat' ? '±' : 'CLR', '7', '8', '9', 'NEXT', '.', '0', '', 'DONE'].map(q => q ? `<button data-a="tkKey" data-v="${q}" class="${/\d/.test(q) ? '' : 'fn'}${q === 'DONE' ? ' p' : ''}" ${q === '.' && !DEC.includes(k) ? 'disabled' : ''} aria-label="${q === 'DEL' ? 'Delete' : q}">${q === 'DEL' ? '⌫' : q}</button>` : '<i></i>').join('')}</div>${k === 'shift' ? ixPick(f) : ''}<p id="tke" class="bad"></p>`;
  }
  return `<div class="tkp" role="dialog" aria-label="${title}"><div class="row sb"><h2>${title}</h2><button class="btn s" data-a="tkClose">Close</button></div>${h}${b}</div>`;
}
function tkPage(f) {
  if (U.tkpg !== page) { U.tkpg = page; U.tk = null; U.tkp = 'res'; U.tkm = 0; }
  const P = tkP(), x = P.state(f), R = x.res, miss = P.missing(f), r = x.rwy && tkRunways(f).find(q => q.id === x.rwy), lock = R || f.closed, fl = P.fields(f), ro = f.closed ? 'disabled' : ''; if (lock) U.tk = null; setTimeout(tkPlace);
  const rows = fl.map(q => { if (!q) return '</div><div class="tkg">'; const v = P.show(f, q[0]); return `<button data-a="tkOpen" data-k="${q[0]}" class="${U.tk === q[0] || (U.tk === 'flex' && q[0] === 'thr') || (['shift', 'own'].includes(U.tk) && q[0] === 'rwy') ? 'on' : ''}" ${lock ? 'disabled' : ''}><span>${q[0] === 'apt' ? esc(tkAirport(f).name).slice(0, 24) || q[1] : q[1]} <small>${q[2]}</small></span><b class="${P.std(x, q[0]) ? 'au' : ''}">${v ?? '<i class="need">Enter</i>'}</b></button>`; }).join('');
  const mode = x.mode ? `<div class="tkn tkmode">${['In-flight', 'Dispatch'].map(m => `<button data-a="lkMode" data-v="${m}" aria-selected="${x.mode === m}" ${lock ? 'disabled' : ''}>${m}</button>`).join('')}</div>` : '';
  return `<div class="tk ${P.key}"><section class="tkl" aria-label="Inputs"><div class="tkh">${esc(f.reg)} · ${esc(typeOf(f).name || f.type)}</div>${mode}<div class="tkg">${rows}</div><div class="tkb"><button class="btn" data-a="tkClear" ${ro}>CLEAR</button>${R ? `<button class="btn p" data-a="tkModify" ${ro}>MODIFY</button>` : `<button class="btn p" data-a="tkCompute" ${miss.length || f.closed ? 'disabled' : ''}>COMPUTE</button>`}</div></section>
<section class="tkr"><div class="tkm">${R ? P.result(f, R) : U.tkm && !miss.length ? P.manual(f) : `<div class="tkc">${miss.length ? `<b>Complete the marked fields to compute.</b><span>${miss.length} left: ${miss.map(k => fl.find(q => q && q[0] === k)[1]).join(', ')}</span>` : '<b>Ready to compute.</b>'}<span>${P.note(f)}</span><div class="row"><button class="btn" data-a="vpt">Open VPT beside the EFB</button><button class="btn" data-a="tkMan" ${miss.length || f.closed ? 'disabled' : ''}>Enter results</button></div></div>`}</div><div class="tkd">${tkRunwaySvg(f, r, R)}</div></section>${tkPop(f)}</div>`;
}
// the drawing follows the height of its column, so the runway runs from top to bottom
function tkFit() {
  const d = $('.tkd'), s = d?.querySelector('svg'), f = F(); if (!s || !f || !tkx(f)) return; const b = s.getBoundingClientRect(); if (!b.width) return;
  const H = Math.max(400, Math.round(280 * b.height / b.width)); if (Math.abs(H - (U.tkH || 480)) < 3) return;
  U.tkH = H; d.innerHTML = tkRunwaySvg(f, tkRunways(f).find(q => q.id === tkx(f).rwy), tkx(f).res);
}
addEventListener('resize', () => { if (['takeoff', 'landing'].includes(page)) tkFit(); });
function tkPlace() {
  tkFit();
  const p = $('.tkp'), on = $('.tkg .on'); if (!p) return; if ($('#tkq')) tkList(); if (innerWidth <= 760 || !on) return;
  const c = $('.tk').getBoundingClientRect(), o = on.getBoundingClientRect(); p.style.top = Math.max(6, Math.min(c.height - p.offsetHeight - 6, o.top - c.top - 30)) + 'px';
}
function tkList() {
  const i = $('#tkq'), f = F(), go = () => { const q = i.value.trim().toLowerCase(), all = [...rwdb().values()], l = (q ? all.filter(a => (a.icao + ' ' + a.iata + ' ' + a.name).toLowerCase().includes(q)).sort((a, b) => (b.icao.toLowerCase() === q || b.iata.toLowerCase() === q) - (a.icao.toLowerCase() === q || a.iata.toLowerCase() === q)) : [f.o.from.icao, f.o.to.icao, ...f.o.altns.map(a => a.icao)].map(k => rwdb().get(k)).filter(Boolean)).slice(0, 40); $('#tkl').innerHTML = l.map(a => `<button data-a="tkSet" data-v="${a.icao}" aria-pressed="${a.icao === tkx(f).apt}"><span><b>${a.icao}</b> ${esc(a.name)} <small>${a.iata}</small></span>${a.icao === tkx(f).apt ? '✓' : ''}</button>`).join('') || '<p>Not found.</p>'; };
  i.oninput = go; go(); if (matchMedia('(pointer:fine)').matches) i.focus();
}
const tkNext = f => { const m = tkP().missing(f); tkOpen(m[0] || null); };
function tkOpen(k) {
  const x = tkx(F()); U.tk = k; U.tki = 0; U.tkf = 1; // first key replaces the old value
  if (k === 'wind') U.tkb = [x.ws === undefined ? '' : String(x.wd), x.ws === undefined ? '' : String(x.ws), x.wg ? String(x.wg) : '']; else U.tkb = [k === 'tow' ? (tkTow(F()) / 1000).toFixed(1) : k === 'lw' ? (lkLw(F()) / 1000).toFixed(1) : k === 'ga' ? x.ga == null ? 'MIN' : String(x.ga) : k === 'flex' ? String(x.flex ?? 'MAX') : k === 'shift' ? String(num(x.shift)) : x[k] === undefined ? '' : String(x[k])];
  render();
}
act.tkOpen = e => tkOpen(U.tk === e.dataset.k ? null : e.dataset.k);
act.tkClose = () => { U.tk = null; render(); };
act.tkPage = e => { U.tkp = e.dataset.k; render(); };
act.tkWi = e => { U.tki = +e.dataset.i; U.tkf = 1; render(); };
act.tkSet = e => {
  const f = F(), x = tkx(f), k = U.tk, v = e.dataset.v;
  if (k === 'apt') { if (v !== x.apt) { Object.assign(x, { apt: v }); delete x.rwy; delete x.shift; for (const q of ['wd', 'ws', 'wg', 'oat', 'qnh', 'cond']) delete x[q]; } save(); return tkOpen('rwy'); }
  if (k === 'rwy') { if (x.rwy !== v) delete x.shift; x.rwy = v; } else if (k === 'thr') { x.thr = v; delete x.flex; if (v === 'FLEX') { save(); return tkOpen('flex'); } } else x[k] = v;
  save(); tkNext(f);
};
act.tkOwn = () => { const x = tkx(F()), id = $('#tkoi').value.trim().toUpperCase(), len = num($('#tkol').value); if (!/^(0?[1-9]|[12]\d|3[0-6])[LRC]?$/.test(id) || len < 1200 || len > 6000) { $('#tke').textContent = 'Enter a runway such as 25R and a length from 1200 to 6000 m.'; return; } const i = /^\d(\D|$)/.test(id) ? '0' + id : id; ((x.own ??= {})[x.apt] ??= {})[i] = len; x.rwy = i; delete x.shift; save(); tkNext(F()); };
function tkDrop(f) { f.tk.res = null; ['v1', 'vr', 'v2', 'flap', 'flex', 'rtow'].forEach(k => delete f.to[k]); }
act.tkClear = () => { const f = F(), P = tkP(), { own, apt, mode } = tkx(f); P.drop(f); f[P.key] = { init: 1, apt, own, ...P.reset, ...(mode ? { mode } : {}) }; U.tk = null; U.tkm = 0; save(); render(); };
act.tkModify = () => { tkP().drop(F()); save(); render(); };
act.tkCompute = () => { const f = F(), P = tkP(), R = P.compute(f); tkx(f).res = R; U.tk = null; U.tkp = 'res'; U.tkm = 0; if (!R.error) P.apply(f); save(); render(); };
act.tkKey = e => tkKey(e.dataset.v);
function tkKey(q) {
  const B = U.tkb, i = U.tki, k = U.tk; let v = B[i] || '';
  if (q === 'DONE' || q === 'NEXT') { if (k === 'wind' && q === 'NEXT' && i < 2) { U.tki++; U.tkf = 1; return render(); } return tkStore(q === 'NEXT'); }
  if (q === 'DEL') v = /^M/.test(v) ? '' : v.slice(0, -1); else if (q === 'CLR') v = ''; else if (q === 'MAX' || q === 'MIN') v = q; else if (q === '±') v = v.startsWith('-') ? v.slice(1) : '-' + v;
  else if (q === 'LOAD') { delete tkx(F())[k]; v = ((k === 'lw' ? lkLw : tkTow)(F()) / 1000).toFixed(1); } else { if (U.tkf || /^M/.test(v)) v = ''; if (v.length < 6 && !(q === '.' && v.includes('.'))) v += q; }
  U.tkf = 0; B[i] = v; if (k === 'wind' && ((i === 0 && v.length === 3) || (i === 1 && v.length === 2)) && /\d/.test(q)) { U.tki++; U.tkf = 1; } render();
}
function tkStore(next) {
  const f = F(), x = tkx(f), k = U.tk, B = U.tkb, n = num(B[0]), err = m => { $('#tke').textContent = m; }, has = B[0] !== '' && B[0] !== '-';
  if (k === 'wind') { const [d, s, g] = B.map(num); if (B[0] === '' || B[1] === '' || d > 360 || s > 99 || (g && g < s) || g > 120) return err('Enter direction 0–360, speed 0–99 and a gust above the speed, or none.'); Object.assign(x, { wd: d, ws: s }); if (g > s) x.wg = g; else delete x.wg; }
  else if (k === 'oat') { if (!has || n < -40 || n > 55) return err('Enter −40 to 55.'); x.oat = n; if (x.flex != null && x.flex <= n) delete x.flex; }
  else if (k === 'qnh') { if (n < 900 || n > 1060) return err('Enter 900 to 1060.'); x.qnh = n; }
  else if (k === 'tow') { const w = n > 1000 ? n : n * 1000, M = Math.max(typeOf(f).mtow || 0, 242000); if (w < 120000 || w > M) return err(`Enter 120.0 to ${(M / 1000).toFixed(1)} t.`); if (Math.abs(w - Math.round(load(f).tow / 100) * 100) < 60) delete x.tow; else x.tow = Math.round(w); }
  else if (k === 'lw') { const w = n > 1000 ? n : n * 1000, M = Math.max(typeOf(f).mtow || 0, 242000); if (w < 120000 || w > M) return err(`Enter 120.0 to ${(M / 1000).toFixed(1)} t.`); delete x.lw; if (Math.abs(w - lkLw(f)) >= 60) x.lw = Math.round(w); }
  else if (k === 'ga') { if (B[0] === 'MIN' || !has) delete x.ga; else { const m = lkMin({}, f); if (n < m || n > 10) return err(`Enter ${m} to 10.0, or MIN.`); x.ga = Math.round(n * 10) / 10; } }
  else if (k === 'vp') { if (n < 0 || n > 15) return err('Enter 0 to 15.'); x.vp = Math.round(n); }
  else if (k === 'flex') { if (B[0] === 'MAX' || !has) delete x.flex; else { const lo = (x.oat ?? 0) + 1; if (n < lo || n > 70) return err(`Enter ${lo} to 70, or MAX.`); x.flex = Math.round(n); } }
  else if (k === 'shift') { const r = tkRunways(f).find(q => q.id === x.rwy); if (n < 0 || n > r.len - 1200) return err(`Enter 0 to ${n0(r.len - 1200)} m.`); if (n) x.shift = Math.round(n); else delete x.shift; }
  save(); if (next || k === 'flex') tkNext(f); else { U.tk = null; render(); }
}
document.addEventListener('keydown', ev => {
  if (!['takeoff', 'landing'].includes(page) || !U.tk || !isA330(F())) return; if (ev.key === 'Escape') return act.tkClose();
  if (/INPUT|TEXTAREA/.test(ev.target.tagName) || !['wind', 'oat', 'qnh', 'tow', 'flex', 'shift', 'lw', 'ga', 'vp'].includes(U.tk) || ev.ctrlKey || ev.metaKey) return;
  const dot = DEC.includes(U.tk) ? '.' : null, q = /^\d$/.test(ev.key) ? ev.key : { Backspace: 'DEL', Enter: 'NEXT', '.': dot, ',': dot, '-': U.tk === 'oat' ? '±' : null }[ev.key]; if (q) { ev.preventDefault(); tkKey(q); }
});
// VPT runs in its own window with the crew's own account; its figures are typed in by hand, never read by the EFB
let vptWin = null;
act.vpt = () => {
  if (vptWin && !vptWin.closed) return vptWin.focus();
  const s = window.screen, w = Math.round(s.availWidth / 2);
  vptWin = window.open('https://efb.virtualperformancetool.com/efb', 'vgia-vpt', `popup,width=${w},height=${s.availHeight},left=${(s.availLeft || 0) + s.availWidth - w},top=${s.availTop || 0}`);
  if (!vptWin) toast('The browser blocked the window. Allow pop-ups for the EFB.');
};
function tkManual(f) {
  const i = (id, l, p = '') => `<label class="f">${l}<input id="tm-${id}" inputmode="decimal" autocomplete="off" placeholder="${p}"></label>`, toga = f.tk.thr === 'TOGA';
  return `<h2>Enter results</h2><p class="mu sm">Use the same inputs in both tools: ${esc(f.tk.apt)} ${esc(f.tk.rwy)}, TOW ${(tkTow(f) / 1000).toFixed(1)} t.</p><div class="form"><label class="f">CONF<select id="tm-conf">${['1+F', '2', '3'].map(c => `<option ${f.tk.conf === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>${toga ? '' : i('flex', 'FLEX (°C)', 'Empty = TOGA')}${i('v1', 'V1 (kt)')}${i('vr', 'VR (kt)')}${i('v2', 'V2 (kt)')}${i('mtow', 'MTOW performance (t)', 'Optional')}${i('gd', 'Green dot (kt)', 'Optional')}${i('asd', 'ASD (m)', 'Optional')}</div><p id="tme" class="bad"></p><div class="row"><button class="btn" data-a="vpt">Open VPT</button><button class="btn" data-a="tkMan">Cancel</button><button class="btn p" data-a="tkManSave">Save results</button></div>`;
}
act.tkMan = () => { U.tkm = !U.tkm; U.tk = null; render(); };
act.tkManSave = () => tkP().manSave(F());
function tkManSave(f) {
  const x = f.tk, g = k => num($('#tm-' + k)?.value), err = m => { $('#tme').textContent = m; }, r = tkRunways(f).find(q => q.id === x.rwy), w = tkWind(x, r), len = r.len - num(x.shift), tow = tkTow(f), [v1, vr, v2, flex, asd, gd] = ['v1', 'vr', 'v2', 'flex', 'asd', 'gd'].map(k => Math.round(g(k))), mt = g('mtow'), mtow = Math.round(mt > 1000 ? mt : mt * 1000);
  if (!(v1 >= 90 && v1 <= vr && vr < v2 && v2 <= 220)) return err('Check the speeds: V1 ≤ VR < V2, from 90 to 220 kt.');
  if (flex && (flex <= x.oat || flex > 75)) return err('FLEX must be above the OAT and not above 75 °C.');
  if (flex && !['Dry', 'Wet'].includes(x.cond)) return err('FLEX is not allowed on a contaminated runway.');
  if (mtow && (mtow < 120000 || mtow > 400000)) return err('MTOW must be from 120 to 300 t.');
  if (mtow && mtow < tow) return err('MTOW is below the TOW. Reduce the weight or change the inputs.');
  if (asd && (asd < 500 || asd > len)) return err(`ASD must be from 500 to ${n0(len)} m.`);
  if (gd && (gd <= v2 || gd > 300)) return err('Green dot must be above V2 and not above 300 kt.');
  x.res = { src: 'man', conf: $('#tm-conf').value, flex: flex || null, v1, vr, v2, gd: gd || '---', lim: '–', d: { asd }, mtow, all: null, maxalt: null, at: Date.now(), in: { rwy: r.id, len, full: r.len, elev: Math.round(r.elev), tow, hw: w.h, xw: w.x, gx: w.gx, tail: w.tail, thr: flex ? 'FLEX' : 'TOGA' } };
  tkApply(f); U.tkm = 0; U.tkp = 'res'; save(); render();
}
function tkApply(f) { const x = f.tk, R = x.res; Object.assign(f.to, { rwy: R.in.rwy, len: R.in.len, wd: x.wd, ws: x.ws, wg: x.wg || '', oat: x.oat, qnh: x.qnh, v1: R.v1, vr: R.vr, v2: R.v2, flap: R.conf, flex: R.flex ?? '', rtow: R.mtow || '', init: 1 }); }
const takeoffOther = PAGES.takeoff;
PAGES.takeoff = f => isA330(f) ? tkPage(f) : '<div style="max-width:1120px">' + takeoffOther(f) + (f && f.type !== 'A320' ? '<div class="row" style="margin-top:12px"><button class="btn" data-a="vpt">Open VPT beside the EFB</button><span class="mu sm">Uses your own VPT account. Type the results into Take-off data.</span></div>' : '') + '</div>';
