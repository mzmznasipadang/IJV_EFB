// Load sheet: input on the left, the printed load sheet on the right. Weights come from load() in perf.js.
// Balance of the B737-800, also used for the B737-8 because its loading data is not available: a simple index model for simulation (reference 658.3 in, 36 800 kg.in per index unit, 45 at the reference).
// The arms are our own estimates, set so that the model agrees with a sample load sheet. Not for real flight.
'use strict';
const LSB = {
  K: 45, C: 36800, ref: 658.3, le: 627.1, mac: 155.8, bi: 42.9, hold: [300, 460, 802, 985], zone: [252, 533, 921.7], wing: 7703, ctr: 619.3,
  pantry: [600, 2.5], add: [['SIC HLD12', 12, -0.1], ['POTABLE WATER', 237, 3.0]]
};
const LSCFG = { B738: { v: '12C150Y', c: [12, 78, 72], taxi: 227 }, A320: { v: '180Y', c: [60, 60, 60], taxi: 216 }, B38M: { v: '12C150Y', c: [12, 78, 72], taxi: 227 }, A333: { v: '36C251Y', c: [36, 251], taxi: 900 }, A339: { v: '24C277Y', c: [24, 277], taxi: 900 }, A345: { v: '5F26C25Y', c: [31, 25], taxi: 875 }, B77W: { v: '26C367Y', c: [26, 367], taxi: 907 } };
const LSH = { B738: [0.13, 0.361, 0.509, 0], A320: [0.4, 0.25, 0.25, 0.1], other: [0.22, 0.23, 0.25, 0.25, 0.05] };
const filled = v => v !== undefined && v !== null && String(v).trim() !== '';

// The OFP is the plan, the load sheet the actual load (user, 2026-12-27): the ZFW differs by up to 1000 kg from the OFP, 60 % lower (late passengers, cargo left behind), 40 % higher (more cargo).
// Once for each flight and the same on every device, because it follows the id of the flight. Not when the load was typed in, signed or flown; never above a structural limit.
function lsActual(f) {
  const o = f.o, s = f.ls; if (govOf(f.reg, f.callsign)) return; /* its ZFW is fixed */ if (!o || !s || s.act || s.sign || f.sign || f.closed || f.t.out || !/^(SimBrief|OFP PDF)$/.test(o.src) || !num(o.wt?.zfw)) return;
  const adl = num(s.adl), cargo = num(s.cargo), bw = num(s.bag) ? num(o.bw) : 0; if (adl !== num(o.px ? o.px[0] : o.pax) || cargo !== Math.round(num(o.cargo)) || !adl && !cargo) return;
  const l = load(f), T = l.T, base = l.zfw - o.wt.zfw, r = rng('Z' + f.id), per = l.pw + bw, room = Math.min(T.mzfw - l.zfw, (rtowF(f)?.w || T.mtow) - l.tow, T.mlw - l.law); if (Math.abs(base) > 1000) return; // another DOW than the plan: enough difference
  const low = r() < .6 || room < 50, kg = Math.round((low ? -1 : 1) * (50 + r() * 950) - base); let n = 0, c = 0;
  if (kg < 0) { n = Math.min(adl, Math.floor(-kg / per), Math.floor(r() * 7)); c = Math.min(cargo, Math.round(-kg - n * per)); n = -Math.min(adl, n + Math.floor((-kg - n * per - c) / per)); c = -c; }
  else if (cargo) c = Math.floor(Math.min(kg, room)); else n = Math.max(0, Math.min(T.seats ? T.seats - adl - num(s.chd) : 0, Math.floor(Math.min(kg, room) / per)));
  s.act = { n, c }; if (n) { s.adl = adl + n; if (bw) s.bag = Math.max(0, num(s.bag) + Math.round(n * bw)); if (o.bags && !filled(s.pcs)) s.pcs = Math.max(0, Math.round(o.bags * (adl + n) / adl)); } if (c) s.cargo = cargo + c;
}
const lsWhy = a => [a.n && `${Math.abs(a.n)} passenger${Math.abs(a.n) > 1 ? 's' : ''} ${a.n < 0 ? 'less' : 'more'}`, a.c && `${n0(Math.abs(a.c))} kg cargo ${a.c < 0 ? 'less' : 'more'}`].filter(Boolean).join(', ');

function lsCalc(f) {
  const l = load(f), s = f.ls, a20 = f.type === 'A320', b7 = isB738(f) || a20, cfg = LSCFG[f.type], adl = num(s.adl), chd = num(s.chd), inf = num(s.inf), seated = adl + chd, wl = l.bag + num(s.cargo), pw = adl * (l.pw - l.inc) + chd * 35 + inf * 10;
  // holds: what is entered stays, the rest of the load goes to the empty fields
  const sh = a20 ? l.T.seats === 162 ? [.42, .27, .27, .04] : LSH.A320 : b7 ? LSH.B738 : LSH.other, own = sh.map((_, i) => filled(s['c' + (i + 1)]) ? Math.round(num(s['c' + (i + 1)])) : null), free = sh.map((v, i) => own[i] == null ? v : 0), left = Math.max(0, wl - own.reduce((a, v) => a + (v || 0), 0)), fs = free.reduce((a, v) => a + v, 0);
  const hold = own.map((v, i) => v ?? (fs ? Math.round(left * free[i] / fs) : 0)), big = free.indexOf(Math.max(...free)); if (fs) hold[big] += Math.round(left) - hold.reduce((a, v, i) => a + (own[i] == null ? v : 0), 0);
  // cabin: business class, then the economy zones
  const cb = l.T.cab, c = a20 ? l.T.seats === 162 ? [12, 72, 78] : cfg.c : cb ? b7 ? [cb[0], Math.round(cb[1] * 0.52), cb[1] - Math.round(cb[1] * 0.52)] : cb : cfg?.c || [0, 1], tot = c.reduce((a, v) => a + v, 0), za = filled(s.za) ? Math.min(seated, num(s.za)) : Math.min(c[0], Math.max(seated - (tot - c[0]), Math.round(seated * c[0] / tot))), y = seated - za, zb = !b7 ? y : filled(s.zb) ? Math.min(y, num(s.zb)) : Math.round(y * c[1] / (c[1] + c[2])), zone = b7 ? [za, zb, y - zb] : [za, y];
  const crew = [2 + crewOf(f).rp.length, crewOf(f).fa.length], cw = crew[0] * 85 + crew[1] * 68, lims = [l.T.mzfw - l.zfw, l.T.mtow - l.tow, l.T.mlw - l.law], under = Math.min(...lims), R = { l, adl, chd, inf, seated, wl, pw, hold, holdSum: hold.reduce((a, v) => a + v, 0), zone, crew, cw, lims, under, lim: lims.indexOf(under), cg: num(s.cg) || 0, trim: s.trim || '' };
  if (a20) return lsBal20(R, f); // pas.js
  if (!b7) { // B777: the trim for the CG and weight of now, with the flaps and rating of the take-off calculation
    const q = f.type === 'B77W' && f.tk?.res, cg = R.cg || num(f.tk?.cg); if (q && !q.error && q.in?.w && cg >= 7.5 && cg <= 44) { R.autoTrim = B777.trim(q.in.r, q.flap, l.tow / 1000, cg).toFixed(2); R.trim ||= R.autoTrim; } return R;
  }
  const B = LSB, ix = (w, arm) => w * (arm - B.ref) / B.C, mac = (li, w) => w > 0 ? ((li - B.K) * B.C / w + B.ref - B.le) / B.mac * 100 : 0, per = seated ? pw / seated : 0;
  const fuel = q => { const w = Math.min(q, B.wing), ctr = Math.max(0, q - B.wing); return ix(w, 660 + w / 7228 * 35) + ix(ctr, B.ctr); };
  R.crewIx = -2 * cw / 510; R.bw = l.dow - B.pantry[0] - cw - B.add.reduce((a, x) => a + x[1], 0); R.doi = B.bi + B.pantry[1] + R.crewIx + B.add.reduce((a, x) => a + x[2], 0);
  R.dli = R.doi + hold.reduce((a, w, i) => a + ix(w, B.hold[i]), 0); R.lizfw = R.dli + zone.reduce((a, n, i) => a + ix(n * per, B.zone[i]), 0); R.litow = R.lizfw + fuel(l.u.tkof); R.lilaw = R.lizfw + fuel(l.u.land);
  R.mzfw = mac(R.lizfw, l.zfw); R.mtow = mac(R.litow, l.tow); R.mlaw = mac(R.lilaw, l.law); R.auto = Math.round(R.mtow * 10) / 10;
  if (R.cg) { R.mtow = R.cg; R.litow = B.K + l.tow * (B.le + R.cg / 100 * B.mac - B.ref) / B.C; } else R.cg = R.auto;
  const flap = num(f.tk?.flap || 5), a = (l.tow / 1000 - 65) / 10, b = (R.cg - 20) / 10, k = P38(f).TRIM[flap <= 5 ? 0 : 1];
  R.flap = flap <= 5 ? '1/5' : '10/25'; R.autoTrim = Math.min(8.5, Math.max(2.75, k[0] + k[1] * a + k[2] * b + k[3] * a * b + k[4] * b * b + k[5] * a * a + (f.type === 'B738' ? 0.15 : 0))).toFixed(1); R.trim ||= R.autoTrim;
  return R;
}
// The one stabiliser trim of a flight: load sheet, calculator and data card all show this value, so that they agree after a change of the load sheet (user, 2026-12-28)
const cgOf = f => lsCalc(f).cg, trimOf = f => lsCalc(f).trim;

function lsText(f, R) {
  const { l } = R, s = f.ls, T = l.T, o = f.o, u = l.u, b7 = isB738(f), out = [], sg = s.sign, up = v => String(v || '').toUpperCase(), i0 = v => String(Math.round(v)), d1 = v => v.toFixed(1), neg = v => Math.abs(v).toFixed(1).replace(/\.0$/, '') + (v < 0 ? ' -' : '');
  // [column, text] writes from the column, [text, column] ends before it
  const P = (...c) => { let r = ''; for (const [a, b] of c) { const t = String(typeof a === 'number' ? b : a), at = typeof a === 'number' ? a : b - t.length; r = r.padEnd(at).slice(0, Math.max(at, r.length)) + (r.length > at ? ' ' : '') + t; } out.push(r.trimEnd()); };
  const des = o.to.iata || o.to.icao, at = sg ? sg.at : Date.now(), chk = up(s.chk || crewOf(f).dx.name).slice(0, 34), tm = hm(at).replace(':', ''), day = dmy(f.std), h = R.hold, wt = (n, act, v, max, i) => P([0, n], ...(act ? [[17, 'ACTUAL']] : []), [i0(v), 30], ...(max ? [[31, 'MAX'], [i0(max), 41], ...(R.lim === i ? [[43, 'L']] : []), [47, 'ADJ']] : []));
  P([0, 'L O A D S H E E T'], [27, 'CHECKED'], [43, 'APPROVED'], [58, 'EDNO']); P([0, 'ALL WEIGHTS IN KILOGRAMS'], [27, chk.slice(0, 15)], [43, sg ? up(sg.name).slice(0, 14) : ''], [60, z(s.ed || 1, 2)]); P();
  P([11, 'CAPTAINS NAME'], [27, up(cptOf(f)).slice(0, 34)]); P([0, 'FROM/TO FLIGHT'], [20, 'A/C REG'], [29, 'VERSION'], [42, 'CREW'], [51, 'DATE'], [58, 'TIME']);
  P([0, `${o.from.iata || o.from.icao} ${des} ${up(f.callsign || f.no).replace(/^GIA/, 'GA')}/${day.slice(0, 2)}`], [20, f.reg], [29, up(s.ver || T.ver || LSCFG[f.type]?.v || (T.seats ? T.seats + 'Y' : '')).slice(0, 12)], [42, `${R.crew[0]}/${R.crew[1]}/0`], [50, day], [58, tm]); P();
  P([24, 'WEIGHT'], [41, 'DISTRIBUTION']); P([0, 'LOAD IN COMPARTMENTS'], [i0(R.wl), 30], [35, '1/'], [i0(h[0]), 43], [44, '2/'], [i0(h[1]), 52], [53, '3/'], [i0(h[2]), 61]); P([35, '4/'], [i0(h[3]), 43], [44, h.length > 4 ? '5/' : '0/'], [i0(h[4] || 0), 52]); P();
  P([0, 'PASSENGER/CABIN BAG'], [i0(R.pw), 30], [31, `${R.adl}/`], [`${R.chd}/`, 39], [i0(R.inf), 42], [47, `TTL ${l.pax} CAB 0`]); P([31, `TOB ${l.pax + R.crew[0] + R.crew[1]}`]); P([31, 'PAX'], [`${R.zone[0]}/${R.seated - R.zone[0]}`, 42], [47, 'SOC   0/  0']); P([31, 'BLKD 0']);
  wt('TOTAL TRAFFIC LOAD', 0, l.pld); wt('DRY OPERATING WEIGHT', 0, l.dow); wt('ZERO FUEL WEIGHT', 1, l.zfw, T.mzfw, 0); wt('TAKE OFF FUEL', 0, u.tkof); wt('TAKE OFF WEIGHT', 1, l.tow, T.mtow, 1); wt('TRIP FUEL', 0, u.trip); wt('LANDING WEIGHT', 1, l.law, T.mlw, 2); P();
  P([0, 'BALANCE AND SEATING CONDITIONS'], [31, '.'], [38, 'LAST MINUTE CHANGES']);
  const bal = (a, x, b, y, e) => P([0, a], ...(x == null ? [] : [[d1(x), 13]]), ...(b ? [[17, b]] : []), ...(y == null || !b ? [] : [[d1(y), 30]]), [31, '.' + (e || '')]);
  bal('BI', b7 ? LSB.bi : null, 'DOI', R.doi, 'DEST  SPEC    CL/CPT : - WEIGHT'); bal('DLI', R.dli, 'LIZFW', R.lizfw); bal('MACZFW', R.mzfw); bal('LITOW', R.litow, 'MACTOW', b7 ? R.mtow : R.cg || null); bal('LILAW', R.lilaw, 'MACLAW', R.mlaw);
  P([0, b7 ? `STAB:${P38(f).rating(f.reg)} FLAP ${R.flap}` : 'STAB'], ...(R.trim ? [[25, `${R.trim} UP`]] : []), [31, '.']); P([0, R.zone.map((n, i) => 'ABC'[i] + n).join('.')], [31, '.']); P([0, 'SEATROW TRIM'], [31, '.']); P([31, '.']);
  P([0, 'UNDERLOAD BEFORE LMC'], [i0(R.under), 30], [31, '.'], [43, 'LMC TOTAL']); P([0, 'LOADMESSAGE AND CAPTAINS INFORMATION BEFORE LMC']); P();
  P([0, `TAXI FUEL ${String(i0(u.block - u.tkof)).padStart(4)} TAXI WGT`], [i0(l.tow + u.block - u.tkof), 30], ...(LSCFG[f.type] ? [[31, 'MAX'], [i0(T.mtow + LSCFG[f.type].taxi), 42]] : [])); P();
  P([0, `-${des}.${R.adl}/${R.chd}/${R.inf}.0.T${i0(R.wl)}${h.map((v, i) => v ? `.${i + 1}/${v}` : '').join('')}`]); P([0, `.PAX/${R.zone[0]}/${R.seated - R.zone[0]}.PAD/0/0`]); P();
  if (b7) {
    P([0, `SI BW  ${i0(R.bw)}`]); P([0, `PANTRY EFFECT  ${LSB.pantry[0]} / ${neg(LSB.pantry[1])}`]); P([0, `CREW EFFECT  ${R.cw} / ${neg(R.crewIx)}`]); P([0, 'SERVICE WEIGHT ADJUSTMENT WEIGHT/INDEX']); P([0, 'ADD']);
    for (const [n, w, x] of LSB.add) P([0, `${des} ${n}`], [String(w), 48], [Math.abs(x).toFixed(1) + (x < 0 ? '-' : ' '), 57]); P([0, 'DEDUCTIONS']); P([0, 'NIL']);
  }
  const pc = Math.round(num(filled(s.pcs) ? s.pcs : o.bags || (l.inc ? R.adl : 0))), pcC = R.seated ? Math.round(pc * R.zone[0] / R.seated) : 0;
  P([0, `DOW ${i0(l.dow)}`]); if (b7) P([0, 'PANTRY CODE  D']); P([0, `PAX WEIGHTS USED A${i0(l.pw - l.inc)} C35 I10`]); P([0, `CHECKED BAGGAGE PIECES ${des} 1/C/${pcC} 2/Y/${pc - pcC}`]); P([0, `NOTOC: ${s.notoc === 'YES' ? 'YES' : 'NO'}`]); P([0, `FUEL IN TANKS ${i0(u.block)}`]); P([0, `CHECKED BY ${chk}`]);
  P([0, 'DRY OPERATING WEIGHT IS LOADING AND WEIGHT INDEX DOW ADJUSTED']); P([0, 'WITH CREW COMPOSITION, CREW CHECKED BAGGAGE (REFER TO OM-A) AND']); P([0, 'SERVICE WEIGHT ADJUSTMENT']); P();
  if (b7) { P([0, 'FUEL DENSITY  0.79 KG/L']); P([0, 'CENTRE'], [i0(Math.max(0, u.block - LSB.wing)), 13]); P([0, 'WINGS'], [i0(Math.min(u.block, LSB.wing)), 13]); }
  P([0, 'AUTHORISED WEIGHTS USED FOR PASSENGERS CREW AND BAGGAGE']); P(); P([0, des], [7, 'FRE'], [i0(num(s.cargo)), 18], [22, 'POS'], ['0', 34], [38, 'BAG'], [i0(l.bag), 49], [53, 'TRA'], ['0', 62]);
  return out.join('\n');
}

// What the pilot has to do before the load sheet can be released; empty when it can be.
function lsTodo(f, R) {
  const { l } = R, T = l.T, a = [], w = [['Zero fuel weight', l.zfw, T.mzfw], ['Take-off weight', l.tow, T.mtow], ['Landing weight', l.law, T.mlw]];
  if (f.closed) return ['This flight is closed. The load sheet can no longer be released.'];
  for (const [i, [n, v, m]] of w.entries()) if (v > m) a.push(`${n} is ${n0(v - m)} kg above the maximum of ${n0(m)} kg. Reduce passengers, baggage or cargo${i ? ', or the fuel' : ''}.`);
  if (T.seats && R.seated > T.seats) a.push(`${R.seated} passengers are entered, but the aircraft has ${T.seats} seats. Reduce adults or children.`);
  if (Math.abs(R.holdSum - R.wl) > 1) a.push(`The compartments add up to ${n0(R.holdSum)} kg, but baggage and cargo are ${n0(R.wl)} kg. Correct the CPT fields, or clear them to fill them automatically.`);
  if (!R.cg) a.push('MACTOW is empty. Enter MACTOW (%) under Weight and balance.');
  else if ((l => l && (R.cg < l[0] || R.cg > l[1]))(isB738(f) ? [6, 36] : f.type === 'A320' ? [17, 40] : null)) a.push(`MACTOW is ${R.cg.toFixed(1)} %, outside ${f.type === 'A320' ? '17 to 40' : '6 to 36'} %. Correct MACTOW or move load between the compartments.`);
  return a;
}

PAGES.loadsheet = f => {
  if (!f) return needFlight();
  const R = lsCalc(f), { l } = R, T = l.T, s = f.ls, o = f.o, a20 = f.type === 'A320', b7 = isB738(f) || a20, ro = s.sign || f.closed ? 'disabled' : '', dz = l.zfw - o.wt.zfw, seats = T.seats && R.seated > T.seats, split = Math.abs(R.holdSum - R.wl) > 1, over = R.under < 0 || seats, cgL = a20 ? [17, 40] : [6, 36], far = R.cg && b7 && (R.cg < cgL[0] || R.cg > cgL[1]), todo = lsTodo(f, R);
  const inp = (t, k, ph = '', at = 'inputmode="decimal"') => `<label>${t}<input data-b="f.ls.${k}" value="${esc(s[k] ?? '')}" placeholder="${esc(ph)}" autocomplete="off" ${at} ${ro}></label>`;
  const row = (n, v, m) => `<tr class="${m ? 'm' : ''}"><td>${n}</td><td>${n0(v)}</td><td>${m ? n0(m) : ''}</td><td class="${m && v > m ? 'x' : 'k'}">${m ? n0(m - v) : ''}</td></tr>`, msg = [];
  if (over) msg.push(['x', 'A weight or seat limit is exceeded. The load sheet cannot be released.']); if (split) msg.push(['x', `The compartments add up to ${n0(R.holdSum)} kg, but baggage and cargo are ${n0(R.wl)} kg.`]); if (far) msg.push(['x', `The centre of gravity is outside ${cgL[0]} to ${cgL[1]} % MAC.`]);
  if (Math.abs(dz) > T.zfwTol) msg.push(['x', `ZFW differs by ${n0(dz)} kg from the OFP. The limit is ${n0(T.zfwTol)} kg, so a new OFP is needed.`]); if (!R.cg) msg.push(['', 'Enter MACTOW before the release.']);
  const rt = rtowF(f, true); if (rt && l.tow > rt.w && l.tow <= T.mtow) msg.push(['x', `Take-off weight is ${n0(l.tow - rt.w)} kg above the ${rtowTxt(f, rt)}. Reduce cargo or passengers, or wait for better conditions.`]);
  const act1 = s.act && Math.round(dz) ? `Actual ZFW ${n0(l.zfw)} kg, ${n0(Math.abs(dz))} kg ${dz < 0 ? 'below' : 'above'} the OFP (${n0(o.wt.zfw)} kg)${lsWhy(s.act) ? ': ' + lsWhy(s.act) : ''}. Set this ZFW in the simulator.` : '';
  const left = `<div class="op lsi"><h2>LOADSHEET INPUT</h2><div class="ops"><div class="opp"><span>TYPE</span> ${esc(T.name)} <span>TAIL</span> ${esc(f.reg)}</div>
<h3>Passengers</h3><div class="lsg">${inp('Adults', 'adl')}${inp('Children', 'chd', '0')}${inp('Infants', 'inf', '0')}${inp(a20 ? 'Zone A passengers' : 'Business class', 'za', R.zone[0])}</div>
<h3>Baggage and cargo (kg)</h3><div class="lsg">${inp('Baggage', 'bag', Math.round(l.bag))}${inp('Baggage pieces', 'pcs', o.bags || (l.inc ? num(s.adl) : 0))}${inp('Cargo and mail', 'cargo', '0')}<label>NOTOC<select data-b="f.ls.notoc" ${ro}>${options(['NO', 'YES'], s.notoc || 'NO')}</select></label></div>
<h3>Compartments (kg)</h3><div class="lsg">${R.hold.map((v, i) => inp('CPT ' + (a20 ? LSB20.cpt[i] : i + 1), 'c' + (i + 1), v)).join('')}</div>
<h3>Weight and balance</h3><div class="lsg">${inp('DOW (kg)', 'dow', Math.round(l.dow))}${b7 ? inp('Zone B passengers', 'zb', R.zone[1]) : ''}${inp('MACTOW (%)', 'cg', R.auto ? R.auto.toFixed(1) : '')}${inp('Stabiliser trim', 'trim', R.autoTrim || '', a20 ? 'maxlength="12"' : undefined)}</div>
<h3>Document</h3><div class="lsg w">${inp('Checked by', 'chk', crewOf(f).dx.name, 'maxlength="30"')}${inp('Version', 'ver', T.ver || LSCFG[f.type]?.v || '', 'maxlength="12"')}</div>
${act1 ? `<p class="opf"><b>${act1}</b></p>` : ''}<p class="opf">Grey values are filled in automatically. Type a value to replace it, clear it to go back.</p>
<table class="lst"><tr><th></th><th>Actual</th><th>Maximum</th><th>Margin</th></tr>${row('Dry operating weight', l.dow)}${row('Traffic load', l.pld)}${row('Zero fuel weight', l.zfw, T.mzfw)}${row('Take-off fuel', l.u.tkof)}${row('Take-off weight', l.tow, T.mtow)}${rt && rt.w < T.mtow ? row('Take-off weight, RTOW', l.tow, rt.w) : ''}${row('Trip fuel', l.u.trip)}${row('Landing weight', l.law, T.mlw)}</table>
<div class="lsm">${msg.map(m => `<p class="${m[0]}">${m[1]}</p>`).join('')}</div></div>
<div class="opt"><div>${s.sign ? `<span>Released by ${esc(s.sign.name)}, ${hm(s.sign.at)} UTC</span>` : (b => todo.length ? `<div class="why" tabindex="0" aria-describedby="ls-why">${b}<div class="tip" id="ls-why" role="tooltip"><b>Not ready to release</b><ul>${todo.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div></div>` : b)(`<button data-a="lsSign" aria-pressed="true" ${todo.length ? 'disabled' : ''}>Release and sign</button>`)}</div><div>${s.sign && !f.closed && !f.t.out ? (!s.tx || s.tx.st === 'err' ? '<button data-a="lsSend">Send by ACARS</button>' : '') + '<button data-a="lsOpen">Change load sheet</button>' : ''}</div></div></div>`;
  return `<div class="tk2 ls2"><section>${left}</section><section><div class="tdb${a20 ? ' mlc' : ''}"><h2>LOADSHEET</h2>${a20 ? `<div class="mlw"><div class="mll">${LOGO()}</div>${lsPas(f, R)}<div class="lsf">FLIGHT SIMULATION ONLY</div></div>` : `<div class="lsp"><div class="lsl">${LOGO()}</div><pre>${esc(lsText(f, R))}</pre><div class="lsf">FLIGHT SIMULATION ONLY</div></div>`}</div></section></div>`;
};
act.lsSign = () => { const f = F(); dialog('Release the load sheet', field('Name', 'n', cptOf(f)), [['Cancel'], ['Release', 'p', v => { if (!v.n) return false; f.ls.sign = { name: v.n, at: Date.now() }; act.lsSend(); }]]); };
act.lsOpen = () => { const f = F(); f.ls.sign = null; f.sign = null; f.ls.ed = (f.ls.ed || 1) + 1; save(); render(); toast('Load sheet open. The flight must be accepted again.'); lsSync(); };

// ACARS (user, 2026-12-26): the signed load sheet goes to the server (loadsheet in worker.js), which sends it to the aircraft 30 to 50 s later, before the pushback. f.ls.tx = state of the message; the pilot does not see it, OCC has the log (user)
const lsSig = f => f.ls.sign ? `${f.ls.sign.at} ${f.callsign}` : '';
function lsMsg(f) {
  const R = lsCalc(f), { l } = R, o = f.o, a20 = f.type === 'A320', b7 = isB738(f) || a20, des = p => String(p.iata || p.icao || '').toUpperCase(), mt = b7 ? R.mtow : R.cg;
  return { id: f.id, cs: f.callsign.toUpperCase().replace(/\s/g, ''), dep: o.from.icao, flt: `${f.callsign.toUpperCase().replace(/\s/g, '').replace(/^GIA/, 'GA').replace(/^PAS0*(?=\d)/, 'IP')}/${dmy(f.std).slice(0, 2)}`, fr: des(o.from), to: des(o.to), ed: f.ls.ed || 1, sig: f.ls.sign.at, tob: l.pax + R.crew[0] + R.crew[1], zfw: Math.round(l.zfw), mz: b7 ? R.mzfw : null, mt, stab: R.trim ? a20 ? `STAB TO ${String(R.trim).toUpperCase()}` : `STAB:${b7 ? `${P38(f).rating(f.reg)} FLAP ${R.flap}` : 'ALL'} ${R.trim} UP` : '' };
}
async function lsAsk(q, body) { // the state of the message, or null = ask again later
  try {
    const key = typeof VA !== 'undefined' && VA.linked() ? await VA.key() : '', r = await fetch(`${HOME}api/loadsheet${q}`, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { ...(key ? { Authorization: 'Bearer ' + key } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => null);
    if (r.ok) return j; if (r.status === 404 || r.status === 503) return { st: 'err', why: 'works in the online EFB only' }; return r.status < 500 ? { st: 'err', why: j?.error || 'not accepted' } : null;
  } catch (e) { return null; }
}
let lsBusy = false, lsMore = false;
async function lsSync() {
  if (lsBusy) { lsMore = true; return; } lsBusy = true; let ch = false;
  try {
    for (const f of Object.values(S.flights)) {
      const x = f.ls?.tx; if (x?.st !== 'wait') continue; const sig = lsSig(f), off = !sig || f.closed || f.t.out; let j;
      if (off) j = await lsAsk('', { id: f.id, off: true, out: !!(sig && f.t.out) });
      else { if (x.sig === sig) j = await lsAsk('?id=' + encodeURIComponent(f.id)); if (x.sig !== sig || j?.st === 'none') { j = await lsAsk('', lsMsg(f)); if (j && lsSig(f) === sig) x.sig = sig; } }
      if (f.ls.tx !== x || !off && lsSig(f) !== sig) { lsMore = true; continue; } const was = x.st + x.why;
      if (!j) x.why = 'no connection to the server'; else if (off && j.st === 'none') { if (sig) Object.assign(x, { st: 'late', why: 'The aircraft had left the block' }); else delete f.ls.tx; } else Object.assign(x, { st: j.st === 'send' ? 'wait' : j.st, why: j.why || '', at: j.at || 0, net: j.net || '' });
      if (f.ls.tx !== x || was !== x.st + x.why) ch = true;
    }
  } finally { lsBusy = false; }
  if (ch) { save(); if (page === 'loadsheet' && !typing()) render(); } if (lsMore) { lsMore = false; lsSync(); }
}
act.lsSend = () => { const f = F(); if (!f.ls.sign || f.closed || f.t.out) return; f.ls.tx = { sig: '', st: 'wait', why: '' }; save(); render(); lsSync(); };
setInterval(lsSync, 15000);
