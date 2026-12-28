// Take-off page of the Boeing 777-300ER and the drawing of both data cards; the landing page is in b777ldg.js. The page has the layout of an onboard performance tool with side keys,
// written from scratch. Input code is shared with b738.js, the card frame with b738card.js, the figures come from b777calc.js.
'use strict';
const isB777 = f => !!f && f.type === 'B77W';
Object.assign(OPX, { Good: 'Wet' });
const O7ATM = x => x.w && !B777.CONT[x.cond] ? [['MAX', 'MAXIMUM'], ['NONE', 'NONE (TOGA)'], ...Array.from({ length: 49 }, (_, i) => 30 + i).filter(t => t > (x.oat ?? 0)).map(t => [t, t + ' C'])] : [x.w ? ['NONE', 'NONE (TOGA)'] : ['MAX', 'MAXIMUM']];
function o7State(f) {
  const x = tkState(f); if (!x.o7) { Object.assign(x, { op: 1, o7: 1, rtg: '0', flap: '0', ac: 'AUTO', ai: 'OFF', atm: 'MAX', res: null }); if (!B777.COND.some(c => c[0] === x.cond)) x.cond = 'Dry'; }
  return opWt(f, x);
}
const o7Cg = f => cgOf(f) || num(f.tk.cg) /* the load sheet comes first */, o7Tw = (T, c) => T.twc?.[OPX[c] || 'Medium/Poor'] ?? T.tw;
const o7Lim = c => c === 'STRUCTURAL' ? 'STRUCT' : c; // short form for the narrow result cells
function o7Result(f) {
  const x = f.tk, R = x.res, i = R?.in, T = typeOf(f), cell = (l, v, u = '', c = '') => `<div class="${c}"><span>${l}</span><b>${v}${u ? ` <small>${u}</small>` : ''}</b></div>`;
  if (!R) { const m = opMiss(f); return { head: '', body: `<p class="o7n">${U.opm && m.length ? `ENTER ${m.join(', ')}` : 'ENTER DATA AND SELECT CALC.<br>Without a take-off weight you get the highest allowed weight for each rating.'}</p>` }; }
  const cmp = R.cmp ? `<table class="o7c"><tr><th>RATING</th><th>FLAPS</th><th>MAX WEIGHT</th><th>LIMIT</th><th>MAX SEL TEMP</th><th>%N1</th></tr>${R.cmp.map((c, r) => `<tr class="${r === i.r ? 'on' : ''}"><td>${B777.NAME[r]}</td><td>${c.flap || '–'}</td><td class="${c.bad ? 'x' : ''}">${c.lim ? n0(c.lim) : '–'}</td><td>${c.code || '–'}</td><td>${!i.w || c.bad ? '–' : c.atm == null ? 'NONE' : c.atm + ' °C'}</td><td>${c.n1 ? c.n1.toFixed(1) : '–'}</td></tr>`).join('')}</table>` : '';
  if (R.error) return { head: '', body: `<p class="o7n x">${esc(R.error)}</p>${cmp}` };
  const warn = [], tl = o7Tw(T, x.cond), xl = T.xw[OPX[x.cond] || 'Medium/Poor']; if (i.tail > tl) warn.push(`TAILWIND ${i.tail} KT IS ABOVE ${tl} KT`); if (i.gx > xl) warn.push(`CROSSWIND ${i.gx} KT IS ABOVE ${xl} KT`); if (i.w > T.mtow) warn.push(`ABOVE STRUCTURAL MAXIMUM ${n0(T.mtow)} KG`); if (B777.CONT[x.cond] && i.r) warn.push('USE FULL THRUST ON THIS RUNWAY CONDITION');
  const red = R.atm != null, v = (n, a) => `<div><span>${n}</span><b>${a || '–'}</b></div>`;
  return { head: '', body: `${warn.length ? `<p class="o7n x">${warn.join('<br>')}</p>` : ''}<div class="o7o"><div>${red ? cell('SEL TEMP', R.atm, '°C', 'big') : cell('THRUST', 'TOGA', '', 'big')}${cell('%N1 SETTING', (red ? R.n1r : R.n1).toFixed(1))}${cell(i.w ? 'TOGW' : 'MAX WEIGHT', n0(i.w || R.lim), 'KG')}</div><div>${cell('EO ACCEL HT', '1 000', 'FT AGL')}${cell('RWY / INTX', esc(i.rwy) + (i.shift ? ` ${i.ix || ''} −${i.shift} M` : ''))}${cell('LIMIT', o7Lim(R.code))}</div><div>${cell('RATING', B777.NAME[i.r])}${cell('FLAPS', R.flap)}${cell('STAB TRIM', trimOf(f) || '–')}</div><div class="o7v">${v('V1', R.v1)}${v('VR', R.vr)}${v('V2', R.v2)}${v('VREF30', i.w ? vrefAt('B77W', i.w, 30) : '')}</div></div>${cmp}${i.w ? `<p class="o7f">Shortest runway for this weight ${n0(R.need)} m, available ${n0(i.len)} m.${x.sent ? ' <b>Sent to the flight.</b>' : ''}</p>` : ''}` };
}
function o7Page(f) {
  const x = o7State(f), ro = f.closed ? 'disabled' : '', q = o7Result(f), sub = k => `<small id="ops-${k}">${opSub(f, k)}</small>`, atm = O7ATM(x);
  const inp = (k, l, at = '') => `<label for="op-${k}">${l}</label><div><input id="op-${k}" data-c="op" data-k="${k}" value="${esc(opVal(f, k))}" autocomplete="off" ${at} ${ro}>${sub(k)}</div>`, sel = (k, l, o, v) => `<label for="op-${k}">${l}</label><div><select id="op-${k}" data-c="op" data-k="${k}" ${ro || (k === 'atm' && o.length < 2 ? 'disabled' : '')}>${options(o, v)}</select>${sub(k)}</div>`;
  const key = (t, at, on = 1) => `<button ${on ? at : 'disabled ' + at}>${t}</button>`;
  return `<div class="op o7"><h2>PERFORMANCE - TAKEOFF DATA</h2><div class="o7g">
<div class="o7k">${key('RWY<br>INFO', 'data-a="opInfo"')}${key('NOTAMS', 'data-a="go" data-p="briefing" data-t="notam"')}${key('WT AND<br>BALANCE', 'data-a="go" data-p="loadsheet"')}${key('SHOW<br>LANDING', 'data-a="go" data-p="landing"')}</div>
<div class="o7m"><div class="o7t"><b>${esc(f.reg)}</b><span>777-300ER / GE90-115BL</span></div>
<div class="o7i"><div>${inp('apt', 'ARPT', 'list="op-al" maxlength="12"')}${sel('rwy', 'RWY', [['', ''], ...tkRunways(f).map(r => r.id)], x.rwy)}${inp('intx', 'INTX', 'list="op-il" title="Intersection, or metres from the runway start, for example 300"')}${sel('cond', 'COND', B777.COND, x.cond)}${inp('wind', 'WIND', 'placeholder="080/10"')}${inp('oat', 'OAT', 'placeholder="C"')}${inp('qnh', 'QNH', 'placeholder="HPa or inHg"')}</div>
<div>${sel('flap', 'FLAPS', [['0', 'OPTIMUM'], ['5', 'FLAPS 5'], ['15', 'FLAPS 15'], ['20', 'FLAPS 20']], x.flap)}${sel('rtg', 'RTG', B777.NAME.map((n, i) => [i, n]), x.rtg)}${sel('atm', 'ATM', atm, x.atm)}${sel('ac', 'A/C', [['AUTO', 'PACKS AUTO'], ['OFF', 'PACKS OFF']], x.ac)}${sel('ai', 'A/I', [['OFF', 'ANTI-ICE OFF'], ['ENG', 'ENG ON'], ['ENG+WING', 'ENG/WING ON']], x.ai)}${inp('cg', 'CG %', `inputmode="decimal" placeholder="MAC" ${cgOf(f) ? 'disabled title="From the load sheet"' : ''}`)}</div></div>
<div class="o7w"><label for="op-w">ATOW:</label><input id="op-w" data-c="op" data-k="w" value="${opVal(f, 'w')}" inputmode="numeric" autocomplete="off" placeholder="KG" ${ro}><button data-a="opLoad" ${ro}>LOAD SHEET ${n0(opTow(f))}</button>${sub('w')}</div>
<p id="ope" class="o7n x" role="alert"></p><div id="op-res" class="o7r" aria-live="polite">${q.body}</div><div class="o7e" id="op-eo">${opEo(f)}</div></div>
<div class="o7k">${key('CALC', 'data-a="opCalc"', !f.closed)}${key('SHOW<br>ATM / TOGA', 'data-a="o7Atm"', !f.closed)}${key('MEL', 'data-a="go" data-p="techlog" data-t="mel"')}${key('CDL', 'title="No CDL in the EFB yet"', 0)}${key('RELEASE', 'id="op-send" data-a="opSend"', opSend(f))}</div></div></div>
<datalist id="op-al">${[f.o.from, f.o.to, ...f.o.altns].map(a => `<option value="${esc(a.icao)}">${esc(a.name || '')}</option>`).join('')}</datalist>
<div class="row opn"><button class="btn s" data-a="opHand" ${ro}>Enter speeds by hand</button><span class="mu sm">vGIA estimate for flight simulation only. Hot days carry a margin; improved climb and tyre speed are not considered. A 90° runway entry is included. <span id="op-ob">${obNote(f)}</span> Intersections: © OpenStreetMap contributors.</span></div>${opIl(f)}`;
}
function o7Calc(f) {
  const x = f.tk, r = opRwy(f); if (opMiss(f).length) { U.opm = 1; x.res = null; return opSync(); }
  const w = tkWind(x, r), len = r.len - num(x.shift), T = typeOf(f), n = +x.rtg, base = { flap: +x.flap, elev: r.elev, qnh: x.qnh, oat: x.oat, hw: w.tail ? -w.tail : w.h, len, slope: r.slope || 0, ob: r.ob, cond: x.cond, ac: x.ac, ai: x.ai, w: x.w || 0, cg: o7Cg(f), mtow: T.mtow };
  const R = B777.calc({ ...base, r: n, atm: B777.CONT[x.cond] ? 'NONE' : x.atm }), all = [0, 1, 2].map(q => { const o = B777.calc({ ...base, r: q, atm: B777.CONT[x.cond] ? 'NONE' : 'MAX' }); return { flap: o.flap, lim: o.lim, code: o.code, atm: o.maxAtm ?? null, n1: o.n1, bad: !!o.error }; });
  if (x.sent) { tkDrop(f); delete f.to.n1; x.sent = 0; }
  x.res = { ...R, cmp: all.some(c => c.n1) ? all : null, at: Date.now(), in: { r: n, flap: String(R.flap || x.flap), rwy: r.id, shift: num(x.shift), ix: ixName(r, x.shift), len, w: x.w || 0, tail: w.tail, gx: w.gx, cg: base.cg } }; save(); opSync(); opAuto(f);
}
act.o7Atm = () => { const f = F(), x = f.tk, had = x.res; x.atm = x.atm === 'NONE' ? 'MAX' : 'NONE'; opChanged(f); if (had) act.opCalc(); };

// ---- data cards ----
const c7 = k => { // a cell: small title on top, value below
  const Y = v => +(v * k).toFixed(1), box = (x, y, w, h, t = 1.5, c = '') => `<rect x="${x}" y="${Y(y)}" width="${w}" height="${Y(h)}" class="${c}" style="stroke-width:${t}"/>`;
  const txt = (s, x, y, c = 'm') => `<text class="${c}" x="${x}" y="${Y(y)}">${s}</text>`, val = (s, x, y, w, size = 28) => { s = String(s ?? ''); return s ? `<text class="v" x="${x}" y="${Y(y)}" font-size="${Math.min(size, w / Math.max(1, s.length * 0.64)).toFixed(1)}">${esc(s)}</text>` : ''; };
  const cell = (t, v, x, y, w, h, size) => box(x, y, w, h) + `<text class="m" x="${x + w / 2}" y="${(Y(y) + 27).toFixed(1)}">${t}</text>` + val(v, x + w / 2, y + h - 15, w - 12, size);
  const opts = (l, on, x, y, w) => l.map((o, i) => { const cx = x + w * (i + 0.5) / l.length, cy = Y(y); return `<text class="m o" x="${cx}" y="${cy}">${o}</text>${o === on ? `<ellipse cx="${cx}" cy="${cy - 7}" rx="${String(o).length > 2 ? 30 : 21}" ry="17" class="ring"/>` : ''}`; }).join('');
  const lines = (s, x, y, n, c, step = 20) => String(s || '').split('\n').flatMap(p => p.match(new RegExp(`.{1,${c}}(?:\\s|$)|.{1,${c}}`, 'g')) || ['']).slice(0, n).map((r, i) => `<text class="p" x="${x}" y="${(Y(y) + i * step).toFixed(1)}">${esc(r.trim())}</text>`).join('');
  const head = (t, h) => box(0, 0, 435, h, 3) + box(435, 0, 445, h / 2, 3) + box(435, h / 2, 445, h / 2, 3, 'g') + `<svg x="145" y="${Y(14)}" width="150" height="${Y(h) - Y(28)}" viewBox="0 2860 6700 2490">${LOGO().replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg><text class="m h7" x="657" y="${(Y(h / 4) + 10).toFixed(1)}">B 777 - 300 ER</text><text class="m h7" x="657" y="${(Y(h * 3 / 4) + 10).toFixed(1)}">${t}</text>`;
  const msa = (v, x, y, r) => `<text class="m" x="${x}" y="${(Y(y) - r - 14).toFixed(1)}">MSA</text><circle cx="${x}" cy="${Y(y)}" r="${r}" class="circ"/>${v ? `<text class="v" x="${x}" y="${Y(y) + 10}" font-size="30">${esc(v)}</text>` : ''}`;
  return { Y, box, txt, val, cell, opts, lines, head, msa };
};
const c7Svg = (h, k, body, name) => `<svg class="tdc c7" viewBox="-2 -2 884 ${+(h * k).toFixed(1) + 4}" role="group" aria-label="${name}"><rect class="pg" x="-1" y="-1" width="882" height="${+(h * k).toFixed(1) + 2}"/>${body}</svg>`;
function c7Data(f) {
  const x = o7State(f), c = f.card || {}, l = load(f), a = tkAirport(f), R = x.res && !x.res.error && x.res.in.w ? x.res : null, t = f.to, hand = t.v1 && !x.sent && (!R || num(t.hand) > num(R.at)), u = fuelOf(f), cg = o7Cg(f);
  const auto = { ...cardWx(a.icao === f.o.from.icao ? f.o.from.metar : ''), ta: f.o.from.icao === a.icao && f.o.from.ta || AP[a.icao]?.ta || '' }, kg = v => num(v) ? n0(v) : '', red = hand ? num(t.flex) : R?.atm, sh = R && !hand ? R.in.shift : num(x.shift), wind = x.ws === undefined ? '' : x.ws ? `${z(x.wd, 3)}/${z(x.ws, 2)}${x.wg ? 'G' + x.wg : ''} KT` : 'CALM';
  return {
    auto, R, hand, ls: l.tow, date: dmy(f.std), reg: f.reg, flt: f.callsign || f.no, stand: c.stand || f.o.from.gate || '', apt: a.icao, rwy: ((hand ? t.rwy : R ? R.in.rwy : x.rwy) || '') + (sh ? ` −${sh}` : ''), est: kg(f.o.wt.tow || l.tow), lim: kg(hand ? t.rtow : R?.lim), block: kg(l.u.block), zfw: kg(l.zfw), tow: kg(hand || !R ? l.tow : R.in.w), mac: cg ? cg.toFixed(1) + ' %' : '',
    trim: hand ? f.ls.trim || '' : trimOf(f), flap: String(hand ? t.flap : R ? R.flap : ''), nadp: c.nadp || '', acc: '1 000 FT', rtg: hand ? t.rtg || '' : R ? B777.RT[R.in.r] : '', at: red ? red + ' °C' : hand || R ? 'TOGA' : '', tob: l.pax ? l.pax + crewNo(f) : '', n1: hand ? num(t.n1) ? num(t.n1).toFixed(1) : '' : R ? (red ? R.n1r : R.n1).toFixed(1) : '', v1: hand ? t.v1 : R?.v1, vr: hand ? t.vr : R?.vr, v2: hand ? t.v2 : R?.v2, clr: c.clr, grad: c.grad, msa: c.msa, eo: t.eo || '',
    atis: [c.info && 'INFO ' + c.info, wind, c.vis || auto.vis, ...(c.cloud || auto.cloud || '').split(' '), x.oat === undefined ? '' : x.oat + ' °C', x.qnh ? 'QNH ' + Math.floor(x.qnh) : '', (c.ta || auto.ta) && 'TA ' + (c.ta || n0(auto.ta))].filter(Boolean)
  };
}
function c7Take(d, k = 1) {
  const { Y, box, txt, val, cell, opts, lines, head, msa } = c7(k), X = [0, 221, 435, 652, 880], W = [221, 214, 217, 228], row = (y, l) => l.map(([t, v, s], i) => cell(t, v, X[i], y, W[i], 94, s)).join('');
  const sp = (n, v, y) => box(221, y, 214, 97) + `<text class="m vv" x="328" y="${(Y(y + 48) + 15).toFixed(1)}">${n}</text>` + box(435, y, 217, 97) + `<text class="v" x="543" y="${(Y(y + 48) + 14).toFixed(1)}" font-size="42">${esc(v || '')}</text>`;
  return c7Svg(1284, k, `${head('TAKE OFF DATA', 112)}${row(112, [['DATE', d.date], ['REGISTRATION', d.reg], ['FLIGHT NO', d.flt], ['PRKG STAND', d.stand]])}${row(206, [['AIRPORT', d.apt], ['RUNWAY', d.rwy], ['EST TOW', d.est], ['PERF LIMIT TOW', d.lim]])}${row(300, [['BLOCK FUEL', d.block], ['ACT ZFW', d.zfw], ['ACT TOW', d.tow], ['MAC TOW', d.mac]])}
${row(394, [['STAB TRIM', d.trim], ['FLAPS', ''], ['NADP', ''], ['ACCEL HT', d.acc]])}${opts(['5', '15', '20'], d.flap, 221, 474, 214)}${opts(['NO', '1', '2'], d.nadp, 435, 474, 217)}
${box(0, 488, 221, 482, 3)}${txt('ATIS', 110, 515)}${d.atis.slice(0, 9).map((s, i) => val(s, 110, 560 + i * 45, 200, 25)).join('')}
${box(221, 488, 214, 95)}${opts(['TO', 'TO1', 'TO2'], d.rtg, 221, 545, 214)}${cell('SEL TEMP', d.at, 435, 488, 217, 95)}${cell('TOB', d.tob, 652, 488, 228, 95)}
${box(221, 583, 214, 96)}${txt('N1:', 236, 640, 's')}${val(d.n1, 350, 642, 130, 32)}${box(435, 583, 217, 96)}${txt('OPT SPEED', 543, 640)}${box(652, 583, 228, 387, 3)}${txt('CLEARANCE', 766, 612)}${lines(d.clr, 664, 650, 12, 21, 24)}
${sp('V1', d.v1, 679)}${sp('VR', d.vr, 776)}${sp('V2', d.v2, 873)}
<g data-a="opEo" class="eo">${box(0, 970, 880, 314, 3)}${txt('SID MINIMUM CLIMB GRADIENT', 10, 1000, 's')}${val(d.grad, 420, 1001, 150, 24)}${txt('ENGINE FAILURE PROCEDURE', 10, 1050, 's')}${lines(d.eo, 12, 1080, Math.floor((1280 - 1080) * k / 20), 64)}</g>${msa(d.msa, 765, 1142, 88)}`, 'Take-off data card');
}
const c7Note = d => !d.R && !d.hand ? '<div class="note">N1, limit weight and speeds are empty. Enter a take-off weight on the performance page and press CALC.</div>' : d.R && !d.hand && Math.abs(d.R.in.w - d.ls) > 1000 ? `<div class="note x">The performance page was calculated for ${n0(d.R.in.w)} kg, but the load sheet gives ${n0(d.ls)} kg. Calculate again.</div>` : '';
const c7Page = f => { const d = c7Data(f); return `<div class="tdw"><div class="tdb"><h2>TAKEOFF DATA CARD</h2><div id="tdc">${c7Take(d)}</div></div><div class="row"><button class="btn s" data-a="c7Edit" ${f.closed ? 'disabled' : ''}>Edit ATIS and chart data</button><button class="btn s" data-a="opEo">Engine failure procedure</button></div><div id="tdn">${c7Note(d)}</div></div>`; };
act.c7Edit = () => {
  const f = F(), a = c7Data(f).auto, c = f.card || {}, k = 'autocomplete="off" ', q = (l, n, m, p = '') => field(l, n, c[n], `${k}maxlength="${m}" placeholder="${esc(p)}"`);
  dialog('ATIS and chart data', `<p class="mu sm">Leave a field empty to use the automatic value shown in grey.</p><div class="form">${q('Parking stand', 'stand', 8)}${q('ATIS information', 'info', 8)}${q('Visibility', 'vis', 12, a.vis)}${q('Cloud', 'cloud', 22, a.cloud)}${q('Transition altitude (ft)', 'ta', 8, a.ta)}${pick('NADP', 'nadp', [['', '–'], 'NO', '1', '2'], c.nadp)}${q('SID minimum climb gradient', 'grad', 14)}${q('MSA (ft)', 'msa', 8)}${q('Clearance', 'clr', 120)}</div>`,
    [['Cancel'], ['Save', 'p', v => { for (const n in v) v[n] = v[n].toUpperCase(); f.card = v; }]]);
};

function c7Land(d, k = 1) {
  const { box, txt, val, cell, opts, lines, head, msa } = c7(k), X = [0, 221, 435, 650, 880], W = [221, 214, 215, 230], row = (y, h, l) => l.map(([t, v, s], i) => cell(t, v, X[i], y, W[i], h, s)).join('');
  return c7Svg(1284, k, `${head('LANDING DATA', 121)}${row(121, 99, [['AIRPORT', d.apt], ['ELEVATION', d.elev]])}${row(220, 102, [['STAR', d.star], ['APP TYPE', d.app]])}${row(322, 101, [['RUNWAY', d.rwy], ['BRAKING ACT', d.ba]])}${row(423, 102, [['INIT APP ALT', d.init], ['MINIMA', d.min]])}${row(525, 102, [['FLAPS', ''], ['AUTOBRAKE', d.ab]])}${opts(['20', '25', '30'], d.flap, 0, 607, 221)}
${box(435, 121, 445, 506, 3)}${txt('ATIS', 657, 155)}${d.atis.slice(0, 7).map((s, i) => val(s, 657, 215 + i * 60, 410, 32)).join('')}
${row(627, 102, [['LDG WEIGHT', d.law], ['VREF', d.vref, 36], ['VREF ADD', d.add, 36], ['FAS', d.fas, 36]])}${row(729, 106, [['OPR LDG DIS', d.old], ['LDG DIS AVAIL', d.lda], ['M/A ALT', d.maa], ['M/A CLB GRAD', d.mag]])}${row(835, 117, [['ALT AIRPORT', d.alt], ['RESERVES', d.res], ['EOTI', d.eoti], ['PRKG STAND', d.stand]])}
${box(0, 952, 880, 332, 3)}${txt('MISSED APPROACH PROCEDURE', 14, 980, 's')}${lines(d.miss, 16, 1012, Math.floor(260 * k / 20), 62)}${msa(d.msa, 765, 1132, 92)}`, 'Landing data card');
}
const takeoffRest7 = PAGES.takeoff;
PAGES.takeoff = f => isB777(f) ? `<div class="tk2"><section>${o7Page(f)}</section><section>${c7Page(f)}</section></div>` : takeoffRest7(f);
