// Take-off page for the B737-800 and B737-8: one sheet with inputs, Calculate and results. Uses the runway data and wind helpers of a330.js.
// Inputs live in f.tk, like the A330 page. The results go to the flight (f.to) by themselves after Calculate for the departure aerodrome (opAuto), otherwise with RELEASE.
'use strict';
const isB738 = f => !!f && (f.type === 'B738' || f.type === 'B38M'); // both use the same pages, P38(f) gives the calculator of the type
const OPX = { Dry: 'Dry', Wet: 'Wet', Medium: 'Medium', Poor: 'Poor' }; // braking key for the crosswind limit, slush counts as medium to poor
// The released load sheet fills the take-off weight once (user, 2026-12-26). A weight typed by the pilot or used in a calculation is not changed.
function opWt(f, x) {
  const s = f.ls?.sign?.at; if (!s || x.wls === s) return x; x.wls = s; if (x.res || x.w && x.w !== x.wa) return x;
  const w = Math.round(load(f).tow), [a, b] = opLim(f); if (w >= a && w <= b) x.w = x.wa = w; return x;
}
function opState(f) {
  const x = tkState(f); if (!x.op) { Object.assign(x, { op: 1, flap: '5', ac: 'AUTO', ai: 'OFF', atm: 'MAX' }); if (!B738.COND.includes(x.cond)) x.cond = 'Dry'; }
  return opWt(f, x);
}
const opX = f => page === 'landing' ? f.lk : f.tk; // the landing page of b738ldg.js shares the input code
// The 737 pages can calculate for another aircraft of the same type: menu of the version, beside it the registrations (user, 2026-12-29).
// The choice stands in f.tk.reg / f.lk.reg, one for each page. It never changes the flight: such a result is not sent to the flight and does not stand on its data card.
const opReg = f => { const r = opX(f)?.reg; return isB738(f) && r && acFind(r)?.type === f.type ? r : f.reg; };
const opT = f => { const r = opReg(f); return r === f.reg ? typeOf(f) : { ...typeBase(f), ...acSpec(acFind(r)) }; };
const opVer = (f, r) => f.type === 'B38M' ? '737-8' : '737-800' + (B738.sfp(r) ? ` SFP1 (${B738.rating(r)})` : B738.rating(r) === '26K' ? '' : ` (${B738.rating(r)})`);
const opFleet = f => [...new Set([f.reg, ...acDb().filter(a => a.type === f.type && (a.airline || 'GIA') === 'GIA').map(a => a.reg)])].sort();
const opVers = f => [...new Set(opFleet(f).map(r => opVer(f, r)))].sort(), opRegs = f => opFleet(f).filter(r => opVer(f, r) === opVer(f, opReg(f)));
const opEng = f => `${P38(f).model}/${P38(f).RATE[P38(f).rating(opReg(f))].eng}`;
const opAcNote = f => opReg(f) === f.reg ? '' : `Your flight has ${esc(f.reg)}. Results for ${esc(opReg(f))} are not sent to the flight.`;
const opAc = (f, ro) => `<select id="op-ver" aria-label="Aircraft version" data-c="op" data-k="ver" ${ro}>${options(opVers(f), opVer(f, opReg(f)))}</select><select id="op-reg" aria-label="Registration" data-c="op" data-k="reg" ${ro}>${options(opRegs(f), opReg(f))}</select>`;
function opAcSync(f) { $('#op-ver').innerHTML = options(opVers(f), opVer(f, opReg(f))); $('#op-reg').innerHTML = options(opRegs(f), opReg(f)); $('#op-nt').textContent = opAcNote(f); $('#op-eng').textContent = opEng(f); }
const opMine = (f, R) => !R?.in?.reg || R.in.reg === f.reg; // calculated for the aircraft of the flight
// INTX is a menu: a field with a list hides the names as long as it holds a text. Values are metres from the runway start. FULL or a name only, no metres typed by the pilot (user, 2026-12-28)
const opIx = f => { const r = opRwy(f), sh = num(opX(f).shift), l = r?.ix || []; return [['FULL', 'FULL'], ...[...new Set(l.map(q => q[1]))].map(m => [m, ixName(r, m)]), ...(sh && r && !ixName(r, sh) ? [[sh, ixLbl(r, sh)]] : [])]; }, opIxV = f => num(opX(f).shift) || 'FULL';
const opRwy = f => tkRunways(f).find(r => r.id === opX(f).rwy);
const opTow = f => Math.round(page === 'landing' ? lkLw(f) : load(f).tow);
const opKg = v => String(Math.round(v)); // plain digits, as entered
const opVal = (f, k) => { const x = opX(f); switch (k) {
  case 'apt': { const a = tkAirport(f); return a.icao + (a.iata ? ' / ' + a.iata : ''); }
  case 'intx': return num(x.shift) ? ixLbl(opRwy(f), x.shift) : 'FULL';
  case 'wind': return x.ws === undefined ? '' : `${z(x.wd, 3)}/${z(x.ws, 2)}${x.wg ? 'G' + x.wg : ''} KT`;
  case 'oat': return x.oat === undefined ? '' : `${x.oat} C`; case 'qnh': return x.qnh ? `${Number(x.qnh).toFixed(1)} HPa` : ''; case 'w': return x.w ? opKg(x.w) : ''; case 'cg': return cgOf(f) || x.cg || '';
} };
function opSub(f, k) { // small line under a field
  const x = opX(f), r = opRwy(f);
  if (k === 'rwy') return r ? `${n0(r.len)} M${r.slope ? ` · SLOPE ${r.slope} %` : ''}` : 'Select a runway';
  if (k === 'wind') { if (x.ws === undefined || !r) return ''; const w = tkWind(x, r), T = opT(f), bad = w.tail > (T.twc?.[OPX[x.cond] || 'Medium/Poor'] ?? T.tw) || w.gx > T.xw[OPX[x.cond] || 'Medium/Poor']; return `<span class="${bad ? 'x' : ''}">${w.tail ? w.tail + ' TW' : w.h + ' HW'} / ${w.gx} XW KT${bad ? ' · above limit' : ''}</span>`; }
  if (k === 'oat') return x.oat === undefined ? '' : `${Math.round(x.oat * 1.8 + 32)} F`; if (k === 'qnh') return x.qnh ? `${(x.qnh / 33.8639).toFixed(2)} IN HG` : '';
  if (k === 'w') { const t = opTow(f); return x.w && Math.abs(x.w - t) > 500 ? `<span class="x">${page === 'landing' ? 'Planned' : 'Load sheet'}: ${n0(t)} KG</span>` : page !== 'landing' && x.w && x.w === x.wa ? 'From the load sheet' : ''; }
  return '';
}
const opAtm = x => x.o7 ? O7ATM(x) : x.w && !B738.CONT[x.cond] ? [['MAX', 'MAX'], ['NONE', 'NONE'], ...Array.from({ length: 41 }, (_, i) => 30 + i).filter(t => t > (x.oat ?? 0)).map(t => [t, t + ' C'])] : [x.w ? ['NONE', 'NONE'] : ['MAX', 'MAX']];
const opMiss = f => { const x = opX(f); return [!opRwy(f) && 'RWY', x.ws === undefined && 'WIND', x.oat === undefined && 'OAT', !x.qnh && 'QNH'].filter(Boolean); };

function opResult(f) {
  if (isB777(f)) return o7Result(f);
  const x = f.tk, R = x.res, i = R?.in, T = opT(f), all = U.opt === 'all', cell = (l, v, u = '') => `<div><span>${l}</span><b>${v}${u ? ` <small>${u}</small>` : ''}</b></div>`;
  const head = `<div class="oph"><b id="op-eng">${opEng(f)}</b><button data-a="opCalc" ${f.closed ? 'disabled' : ''}>Calculate</button></div>`;
  if (!R) { const m = opMiss(f); return { head, body: `<p class="opm">${U.opm && m.length ? `Enter ${m.join(', ')} first.` : 'Leave the take-off weight empty for the highest allowed weight, or enter a weight for speeds and assumed temperature.'}</p>` }; }
  const lim = R.lim ? `Limit ${n0(R.lim)} kg · ${R.code}` : '';
  if (R.error) return { head, body: `<p class="opm x">${esc(R.error)}</p>${lim ? `<p class="opm">${lim}</p>` : ''}` };
  const warn = []; if (i.tail > T.tw) warn.push(`Tailwind ${i.tail} kt is above ${T.tw} kt.`); const xl = T.xw[OPX[x.cond] || 'Medium/Poor']; if (i.gx > xl) warn.push(`Crosswind ${i.gx} kt is above ${xl} kt.`); if (i.w > T.mtow) warn.push(`The weight is above the structural maximum of ${n0(T.mtow)} kg.`);
  const w = i.w || R.lim, v = (n, a) => `<div><b>${a ?? ''}</b><span>${n}</span></div>`, red = R.atm != null;
  const body = all && !i.w ? '<p class="opm">Enter a take-off weight and calculate again for the all-engine figures.</p>'
    : all ? `<div class="opg"><div>${cell('FLAP', i.flap)}${cell('RWY / INTX', esc(i.rwy) + (i.shift ? ' ' + (i.ix || `−${i.shift} m`) : ''))}${cell('TOGW', opKg(w), 'KG')}</div><div>${cell('CLIMB GRADIENT', (R.grad * 100).toFixed(1), '%')}${cell('CLIMB', n0(R.grad * 6076), 'ft/NM')}${cell('RATE OF CLIMB', n0(Math.round(R.fpm / 50) * 50), 'ft/min')}</div><div>${cell('1500 ft AFTER', R.dist.toFixed(1), 'NM from lift-off')}${cell('THRUST', red ? `ATM ${R.atm}` : 'MAX', red ? 'C' : '')}</div></div><p class="opf">Both engines, gear up, V2 + 15 kt, no wind.</p>`
    : `<div class="opg"><div>${cell('FLAP', i.flap)}${cell('RWY / INTX', esc(i.rwy) + (i.shift ? ' ' + (i.ix || `−${i.shift} m`) : ''))}${cell('TOGW', opKg(w), 'KG')}</div><div>${cell('ACCEL HT', 800, 'ft AGL')}${cell('TO', R.n1.toFixed(1))}${red ? cell(`ATM ${R.atm} C`, R.n1r.toFixed(1)) : ''}</div><div>${cell('TRIM', R.trim && trimOf(f) || 'N / A')}${cell('LIMIT', R.code)}${i.w ? cell('MAX WEIGHT', opKg(R.lim), 'KG') : ''}</div><div class="opv">${v('V1', R.v1)}${v('VR', R.vr)}${v('V2', R.v2)}${v('Vref40', i.w ? vrefAt(f.type, i.w, 40, P38(f).sfp(opReg(f))) : '')}</div></div>${i.w ? `<p class="opf">Shortest runway for this weight ${n0(R.need)} m, available ${n0(i.len)} m.${R.maxAtm != null ? ` Highest ATM ${R.maxAtm} °C.` : ' No assumed temperature possible.'}${x.sent ? ' <b>Sent to the flight.</b>' : ''}</p>` : ''}`;
  return { head, body: (warn.length ? `<p class="opm x">${warn.join(' ')}</p>` : '') + (warn.length ? body.replace(/<p class="opf">.*?<\/p>/, '') : body) };
}
const opEo = f => f.to.eo ? '<button data-a="opEo">*** SEE SPECIAL PROCEDURE FOR THIS RUNWAY ***</button>' : '<button data-a="opEo" class="n">No engine-out procedure in the EFB. Add the one from your charts.</button>';
const opSend = f => !f.closed && f.tk.res && !f.tk.res.error && f.tk.res.in.w && opMine(f, f.tk.res);
function opPage(f) {
  const x = opState(f), ro = f.closed ? 'disabled' : '', all = U.opt === 'all', q = opResult(f);
  const sub = k => `<small id="ops-${k}">${opSub(f, k)}</small>`, inp = (k, l, at = '') => `<label for="op-${k}">${l}</label><div><input id="op-${k}" data-c="op" data-k="${k}" value="${esc(opVal(f, k))}" autocomplete="off" ${at} ${ro}>${sub(k)}</div>`, sel = (k, l, o, v) => `<label for="op-${k}">${l}</label><div><select id="op-${k}" data-c="op" data-k="${k}" ${ro}>${options(o, v)}</select>${sub(k)}</div>`;
  const rsel = (k, l, o) => `<div><select id="op-${k}" data-c="op" data-k="${k}" ${ro || (k === 'atm' && o.length < 2 ? 'disabled' : '')}>${options(o, x[k])}</select></div><label for="op-${k}">${l}</label>`;
  const tab = (t, a, on) => `<button data-a="${a}" aria-pressed="${!!on}" data-k="${t}">${t}</button>`;
  return `<div class="op"><h2>BOEING OPT - TAKEOFF</h2><div class="ops">
<div class="opp ac">${opAc(f, ro)}</div><p id="op-nt" class="opm x">${opAcNote(f)}</p>
<div class="opb"><button data-a="opInfo">ARPT Info</button><button data-a="go" data-p="briefing" data-t="notam">NOTAM</button><button data-a="go" data-p="techlog" data-t="mel">MEL</button><button disabled title="No CDL in the EFB yet">CDL</button><button id="op-send" data-a="opSend" ${opSend(f) ? '' : 'disabled'}>Release</button></div>
<div class="opi"><div class="opl">${inp('apt', 'ARPT', 'list="op-al" maxlength="12"')}${sel('rwy', 'RWY', [['', ''], ...tkRunways(f).map(r => r.id)], x.rwy)}${sel('intx', 'INTX', opIx(f), opIxV(f))}${sel('cond', 'COND', B738.COND.map(c => [c, c.toUpperCase()]), x.cond)}${inp('wind', 'WIND', 'placeholder="080/10"')}${inp('oat', 'OAT', 'placeholder="C"')}${inp('qnh', 'QNH', 'placeholder="HPa or inHg"')}</div>
<div class="opr">${rsel('atm', 'ATM', opAtm(x))}${rsel('flap', 'FLAP', B738.FLAPS)}${rsel('ac', 'A/C', ['AUTO', 'OFF'])}${rsel('ai', 'A/I', ['OFF', 'ENG', ['ENG+WING', 'ENG + WING']])}</div></div>
<div class="opw"><label for="op-w">Takeoff Weight:</label><div><i>KG</i><input id="op-w" data-c="op" data-k="w" value="${opVal(f, 'w')}" inputmode="numeric" autocomplete="off" ${ro}></div><button data-a="opLoad" ${ro}>Load sheet ${n0(opTow(f))}</button>${sub('w')}</div><p id="ope" class="opm x" role="alert"></p>
<div id="op-head">${q.head}</div><div id="op-res" class="opx" aria-live="polite">${q.body}</div><div class="opeo" id="op-eo">${opEo(f)}</div></div>
<div class="opt"><div>${tab('TKO Dispatch', 'opTab', !all)}${tab('TKO All Engine', 'opTab', all)}</div><div>${tab('LDG Dispatch', 'opLdg')}${tab('LDG Enroute', 'opLdg')}</div></div></div>
<datalist id="op-al">${[f.o.from, f.o.to, ...f.o.altns].map(a => `<option value="${esc(a.icao)}">${esc(a.name || '')}</option>`).join('')}</datalist>
<div class="row opn"><button class="btn s" data-a="opHand" ${ro}>Enter speeds by hand</button><button class="btn s" data-a="vpt">Open VPT beside the EFB</button><span class="mu sm">vGIA estimate for flight simulation only. Improved climb and brake energy are not considered. <span id="op-ob">${obNote(f)}</span> Intersections: © OpenStreetMap contributors.</span></div>`;
}
// update in place: a full render between mouse down and up would swallow the click on Calculate
function opSync() {
  if (page === 'landing') return ldSync();
  const f = F(), x = f.tk, q = opResult(f), set = (id, h) => { const e = $(id); if (e) e.innerHTML = h; };
  for (const k of ['apt', 'wind', 'oat', 'qnh', 'w', 'cg']) { const e = $('#op-' + k); if (e) e.value = opVal(f, k); }
  for (const k of ['rwy', 'wind', 'oat', 'qnh', 'w']) set('#ops-' + k, opSub(f, k));
  set('#op-rwy', options([['', ''], ...tkRunways(f).map(r => r.id)], x.rwy)); set('#op-intx', options(opIx(f), opIxV(f))); set('#op-ob', obNote(f)); const l = opAtm(x); set('#op-atm', options(l, x.atm)); $('#op-atm').disabled = f.closed || l.length < 2; if (isB738(f)) opAcSync(f); $('#op-send').disabled = !opSend(f); set('#op-res', q.body); set('#op-eo', opEo(f)); cardSync(f);
}
function opChanged(f) { if (page === 'landing') return ldChanged(f); const x = f.tk; if (x.sent) { tkDrop(f); delete f.to.n1; } x.res = null; x.sent = 0; U.opm = 0; if (typeof x.atm === 'number' && x.atm <= x.oat) x.atm = 'MAX'; $('#ope').textContent = ''; save(); opSync(); }
const opLim = f => isB777(f) ? [150000, 360000] : f.type === 'B38M' ? [45000, 85000] : [40000, 80000]; // plausible take-off and landing weights
act.op = e => {
  const f = F(), x = opX(f), k = e.dataset.k, v = e.value.trim(), u = v.toUpperCase(), n = num(v.replace('−', '-')), has = /\d/.test(v), err = m => { opSync(); $('#ope').textContent = m; };
  if (k === 'apt') {
    const q = u.split(/[\s/]/)[0], a = [f.o.from, f.o.to, ...f.o.altns].find(p => p.icao === q || p.iata === q), id = a?.icao || apFind(q)?.icao || (rwdb().has(q) ? q : [...rwdb().values()].find(p => p.iata === q)?.icao); if (!id) return err('This airport is not in the EFB. Enter an ICAO or IATA code.');
    if (id !== x.apt) { x.apt = id; for (const p of ['rwy', 'shift', 'wd', 'ws', 'wg', 'oat', 'qnh']) delete x[p]; }
  } else if (k === 'ver' || k === 'reg') { const l = opFleet(f).filter(r => opVer(f, r) === v), r = k === 'reg' ? v : l.includes(f.reg) ? f.reg : l[0]; if (!r || r === f.reg) delete x.reg; else x.reg = r; }
  else if (k === 'rwy') { x.rwy = v || undefined; delete x.shift; }
  else if (k === 'intx') { if (num(v)) x.shift = num(v); else delete x.shift; }
  else if (k === 'wind') {
    const m = u.match(/^(\d{1,3})\s*\/\s*(\d{1,2})(?:\s*G\s*(\d{1,2}))?\s*(?:KT)?$/) || u.match(/^(\d{3})(\d{2})(?:G(\d{2}))?(?:KT)?$/), cm = /^(CALM|0)$/.test(u);
    if (!v) { delete x.wd; delete x.ws; delete x.wg; } else if (cm) { x.wd = x.ws = 0; delete x.wg; } else if (!m || +m[1] > 360 || (m[3] && +m[3] <= +m[2])) return err('WIND: enter direction and speed, for example 080/10 or 080/10G18.'); else { x.wd = +m[1]; x.ws = +m[2]; if (m[3]) x.wg = +m[3]; else delete x.wg; }
  } else if (k === 'oat') { if (!has) delete x.oat; else { const t = /F$/.test(u) ? Math.round((n - 32) / 1.8) : Math.round(n); if (t < -40 || t > 55) return err('OAT: enter −40 to 55 °C.'); x.oat = t; } }
  else if (k === 'qnh') { if (!has) delete x.qnh; else { const q = n < 40 ? n * 33.8639 : n; if (q < 900 || q > 1060) return err('QNH: enter 900 to 1060 hPa or 26.58 to 31.30 inHg.'); x.qnh = Math.round(q * 10) / 10; } }
  else if (k === 'w') { if (!has) delete x.w; else { const w = n < 1000 ? n * 1000 : n; const [a, b] = opLim(f); if (w < a || w > b) return err(`${page === 'landing' ? 'Landing' : 'Takeoff'} Weight: enter ${a} to ${b} kg.`); x.w = Math.round(w); } }
  else if (k === 'cg') { if (!has) delete x.cg; else { if (n < 7.5 || n > 44) return err('CG: enter 7.5 to 44 % MAC.'); x.cg = String(n); } }
  else if (k === 'atm') x.atm = /^\d+$/.test(v) ? +v : v; else x[k] = v;
  opChanged(f);
};
act.opLoad = () => { const f = F(), w = opTow(f), [a, b] = opLim(f); if (w < a || w > b) return toast('There is no usable planned weight'); opX(f).w = w; opChanged(f); };
act.opCalc = () => {
  if (isB777(F())) return o7Calc(F());
  const f = F(), x = f.tk, r = opRwy(f); if (opMiss(f).length) { U.opm = 1; x.res = null; return opSync(); }
  const w = tkWind(x, r), len = r.len - num(x.shift), T = opT(f), ac = opReg(f), atm = B738.CONT[x.cond] ? 'NONE' : x.atm;
  const M = P38(f), R = M.calc({ rating: M.rating(ac), sfp: M.sfp(ac), flap: +x.flap, elev: r.elev, qnh: x.qnh, oat: x.oat, hw: w.tail ? -w.tail : w.h, len, slope: r.slope, ob: r.ob, cond: x.cond, ac: x.ac, ai: x.ai, w: x.w || 0, atm, cg: cgOf(f), mtow: T.mtow });
  if (x.sent) { tkDrop(f); delete f.to.n1; x.sent = 0; }
  x.res = { ...R, at: Date.now(), in: { flap: x.flap, rwy: r.id, shift: num(x.shift), ix: ixName(r, x.shift), len, w: x.w || 0, tail: w.tail, gx: w.gx, cg: cgOf(f), reg: ac } }; save(); opSync(); opAuto(f);
};
const opAuto = f => { if (f.tk.apt === f.o.from.icao) act.opSend(); };
act.opSend = e => { // e: pressed by the pilot
  const f = F(), x = f.tk, R = x.res; if (!opSend(f)) return;
  Object.assign(f.to, { init: 1, rwy: R.in.rwy, len: R.in.len, wd: x.wd, ws: x.ws, wg: x.wg || '', oat: x.oat, qnh: x.qnh, cond: OPX[x.cond] || 'Medium/Poor', flap: R.in.flap, flex: R.atm ?? '', n1: (R.atm != null ? R.n1r : R.n1).toFixed(1), v1: R.v1, vr: R.vr, v2: R.v2, rtow: R.lim }); x.sent = 1; save(); opSync(); toast(e ? 'Take-off data released' : 'Take-off data sent to the flight');
};
act.opTab = e => { U.opt = e.dataset.k === 'TKO All Engine' ? 'all' : ''; render(); };
act.opLdg = e => { U.ldg = e.dataset.k === 'LDG Dispatch' ? 'dis' : 'enr'; page === 'landing' ? render() : go('landing'); };
act.opInfo = () => {
  const f = F(), x = opX(f), a = tkAirport(f), l = tkRunways(f);
  dialog(`${a.icao}${a.iata ? ' / ' + a.iata : ''} ${a.name}`, `<p>Elevation ${n0(a.elev)} ft</p><div class="tw"><table><tr><th>Runway</th><th class="r">Length</th><th class="r">Width</th><th class="r">Slope</th></tr>${l.map(r => `<tr><td><b>${esc(r.id)}</b>${r.own ? ' · own entry' : ''}</td><td class="r">${n0(r.len)} m</td><td class="r">${r.wid ? r.wid + ' m' : '–'}</td><td class="r">${r.sb ? r.slope + ' %' : '–'}</td></tr>`).join('')}</table></div>${f.closed ? '' : `<h3 style="margin-top:14px">Add or change a runway</h3><div class="form">${field('Runway', 'id', '', 'maxlength="3" placeholder="25R"')}${field('Length (m)', 'len', '', 'inputmode="numeric"')}</div><p id="opie" class="bad sm"></p>`}`,
    f.closed ? [['Close', 'p']] : [['Close'], ['Save runway', 'p', v => { const len = num(v.len), id = v.id.toUpperCase().replace(/^(\d)(?!\d)/, '0$1'); if (!/^(0[1-9]|[12]\d|3[0-6])[LRC]?$/.test(id) || len < 1200 || len > 6000) { $('#opie').textContent = 'Enter a runway such as 25R and a length from 1200 to 6000 m.'; return false; } ((x.own ??= {})[x.apt] ??= {})[id] = len; x.rwy = id; delete x.shift; opChanged(f); }]]);
};
act.opEo = () => { const f = F(); dialog('Engine-out procedure', `<label class="f">Procedure for this runway<textarea name="t" rows="5" ${f.closed ? 'disabled' : ''}>${esc(f.to.eo || '')}</textarea></label>`, f.closed ? [['Close', 'p']] : [['Cancel'], ['Save', 'p', v => { f.to.eo = v.t; }]]); };
act.opHand = () => {
  const f = F(), t = f.to, k = 'inputmode="numeric"';
  dialog('Take-off data', `<p class="mu sm">Use this for figures from the FMC or another performance tool.</p><div class="form">${isB777(f) ? pick('Rating', 'rtg', B777.RT, t.rtg || 'TO') : ''}${pick('Flaps', 'flap', isB777(f) ? ['5', '15', '20'] : B738.FLAPS, t.flap || '5')}${field('Assumed temperature (°C)', 'flex', t.flex, k)}${field('N1 (%)', 'n1', t.n1)}${field('V1 (kt)', 'v1', t.v1, k)}${field('VR (kt)', 'vr', t.vr, k)}${field('V2 (kt)', 'v2', t.v2, k)}${field('Performance limit (kg)', 'rtow', t.rtow, k)}</div><p id="ophe" class="bad sm"></p>`,
    [['Cancel'], ['Save', 'p', v => { const [a, b, c] = [v.v1, v.vr, v.v2].map(num); if (!(a >= 80 && a <= b && b < c && c <= 200)) { $('#ophe').textContent = 'Check the speeds: V1 ≤ VR < V2, from 80 to 200 kt.'; return false; } Object.assign(t, v, { rwy: f.tk.rwy || t.rwy, hand: Date.now() }); f.tk.sent = 0; }]]);
};
const takeoffRest = PAGES.takeoff;
// The B737 shows the performance page and the take-off data card side by side, one below the other on narrow screens
PAGES.takeoff = f => isB738(f) ? `<div class="tk2 c37"><section>${opPage(f)}</section><section>${cardPage(f)}</section></div>` : takeoffRest(f);
document.addEventListener('focusin', ev => { if (ev.target.matches?.('.op input')) ev.target.select(); }); // typing replaces the old value
