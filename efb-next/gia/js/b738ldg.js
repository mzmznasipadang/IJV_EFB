// Landing of the B737-800 and B737-8: Boeing OPT style page and Landing Data Card. Input code is shared with b738.js, the card frame with b738card.js.
// The distance comes from our own braking model (drag, reverse thrust, wheel brakes, autobrake as a target deceleration).
// Its constants were tuned on this computer; the file holds no manufacturer tables.
'use strict';
const land738 = (M, P) => {
  const G = 9.80665, KT = 0.514444, { S, CD, CL, REV, IDLE, MU, AUTO, AIR, STDL, STDD } = P;
  const vref = (w, i) => vrefAt(M.type, w, i.flap, i.sfp !== false);
  // unfactored distance from 50 ft over the threshold to standstill: half of a headwind, one and a half times a tailwind
  function dist(i, o) {
    const m = o.w, sq = 1 / Math.sqrt(M.sigma(i.k, o.t)), h = i.hw * KT * (i.hw > 0 ? 0.5 : 1.5), va = (vref(m, i) + o.add) * KT * sq, g0 = vref(65000, i) * KT, rho = 1.225 / sq / sq, tg = AUTO[o.brk], [m0, m1] = MU[o.cond], n = 40;
    let v = AIR[0] * va, d = 305 * (1 - AIR[1] * ((va - h) / g0 - 1)) + (v - h) * (tg ? AIR[2] : AIR[3]); const dv = (v - h) / n, gs = G * (o.slope || 0) / 100; v -= dv / 2;
    for (let j = 0; j < n; j++, v -= dv) {
      const cas = v / sq / KT, q = 0.5 * rho * v * v * S, a0 = (q * CD[i.flap] + REV[o.rev] * (cas > 60 ? 1 : 0.52446) - IDLE * (2 - o.rev) / 2) / m, full = a0 + (m0 - m1 * cas) * Math.max(0, G - q * CL / m);
      d += (v - h) * dv / Math.max(0.15, tg ? Math.max(a0 + gs, Math.min(full + gs, tg)) : full + gs);
    }
    return (o.brk === 'MAX' && o.cond === 'Good' ? d * P.wetMax : d) * (i.sfp === false ? STDL[i.flap] : 1);
  }
  const enr = (i, w, brk = i.brk) => dist(i, { w, t: i.oat, add: i.add, cond: i.cond, brk, rev: i.rev, slope: i.slope }) + (i.air || 0);
  function dis(i, w) { // planning: dry, manual braking, no reverse, over 60 %; 15 % more when wet; slippery at least 115 % of the actual distance
    const t = 15 - 1.98 * i.k, dry = dist(i, { w, t, add: 0, cond: 'Dry', brk: 'MAN', rev: 0 }) / 0.6 * P.dis[0] * (w / 65000) ** P.dis[1] * (i.sfp === false ? STDD : 1); if (i.cond === 'Dry') return dry;
    return i.cond === 'Good' ? dry * 1.15 : Math.max(dry * 1.15, 1.15 * dist(i, { w, t, add: 0, cond: i.cond, brk: 'MAN', rev: 2 }));
  }
  // i: rating, flap, elev, qnh, oat, hw (tailwind negative), len, slope (%), cond, brk, rev 0-2, ac, ai, w (kg or 0), add (kt), mlw
  return q => {
    const k = Math.max(-1, (q.elev + (1013.25 - q.qnh) * 27.3) / 1000), i = { ...q, k };
    if (k > 10) return { error: 'The pressure altitude is above 10 000 ft.' }; if (i.oat > 54 - 2 * k) return { error: `The temperature is above the limit of ${Math.floor(54 - 2 * k)} °C for this altitude.` };
    const cl = P.climb(i), out = { k, clb: Math.floor(cl), n1: M.n1Max(i, k, i.oat) + P.ga(i, k) };
    const limit = need => { const top = Math.min(cl, i.mlw), by = cl < i.mlw ? 'CLIMB' : 'STRUCTURAL'; if (need(top) <= i.len) return { lim: Math.floor(top), code: by }; let a = 38000, b = top; if (need(a) > i.len) return { lim: 0, code: 'FIELD' }; while (b - a > 20) { const m = (a + b) / 2; if (need(m) <= i.len) a = m; else b = m; } return { lim: Math.floor(a), code: 'FIELD' }; };
    out.enr = limit(w => enr(i, w) * 1.15); out.dis = limit(w => dis(i, w));
    if (i.w) { out.vref = vref(i.w, i); out.vapp = out.vref + i.add; out.brk = Object.fromEntries(['MAN', 'MAX', '3', '2', '1'].map(b => [b, Math.round(enr(i, i.w, b))])); out.ld = out.brk[i.brk]; out.req = Math.round(out.ld * 1.15); out.rld = Math.round(dis(i, i.w)); }
    return out;
  };
};
B738.land = land738(B738, (() => {
  const CLB = { 15: [85.2, 1.22, 0.3, -0.01, 0], 30: [88.3, 2.35, 0.77, 0.045, 1.5], 40: [82.2, 2.2, 0.7, 0.042, 1.15] }, ICE = { 15: [0.3, 1.7], 30: [0.3, 1.55], 40: [0.25, 0.8] };
  return {
    S: 124.58, CD: { 15: 0.18389, 30: 0.21563, 40: 0.20958 }, CL: -0.95002, REV: [0, 29652, 58416], IDLE: -13293, AIR: [1.0377, 0.44769, 2.8798, 2.3338], wetMax: 1.02, dis: [1.009, 0.34],
    MU: { Dry: [0.47559, 0.00061222], Good: [0.14766, -0.00049586], Medium: [0.081938, 0], Poor: [0.029075, 0] }, AUTO: { MAX: 4.5454, 3: 2.6478, 2: 1.8245, 1: 1.4428 },
    STDL: { 15: 1.01, 30: 1.02, 40: 1.01 }, STDD: 1.022, // aircraft without the short field package
    climb: i => { const c = CLB[i.flap], h = Math.max(0, i.oat - (30 - 2 * i.k)), r = B738.RATE[i.rating]; return 1000 * (Math.min(86.2, (c[0] - c[1] * i.k - h * (c[2] - c[3] * i.k)) * r.c * (i.sfp === false ? 0.996 : 1)) + (i.ac === 'OFF' ? c[4] : 0) - (i.ai === 'ENG' ? ICE[i.flap][0] : i.ai === 'ENG+WING' ? ICE[i.flap][1] : 0)); },
    ga: (i, k) => Math.min(0.5, 0.15 * Math.max(0, i.oat - (30 - 2 * k)) - 0.25) // go-around N1 against take-off N1
  };
})());

const LDB = [['MAN', 'MAX MANUAL'], ['MAX', 'AUTO MAX'], ['3', 'AUTO 3'], ['2', 'AUTO 2'], ['1', 'AUTO 1']], LDC = [['Dry', 'DRY'], ['Good', 'WET / GOOD'], ['Medium', 'MEDIUM'], ['Poor', 'POOR']], ldXw = c => c === 'Good' ? 'Wet' : c;
function ldState(f) {
  const x = lkState(f); if (!x.op) { const c = x.cond; Object.assign(x, { op: 1, flap: '30', brk: '2', rev: '2', ac: 'AUTO', ai: 'OFF', at: 'ON', cond: c === '5' ? 'Good' : 'Dry' }); delete x.res; }
  return x;
}
const ldAdd = (f, x, w) => x.at === 'ON' ? 5 : Math.min(15, Math.max(5, Math.round(Math.max(0, w.h) / 2 + Math.max(0, num(x.wg) - num(x.ws))))); // half the headwind plus the gust when the autothrottle is off, at most 15 kt (user, 2026-12-29)
function ldResult(f) {
  if (isB777(f)) return l7Result(f);
  const x = f.lk, R = x.res, i = R?.in, T = opT(f), dis = U.ldg === 'dis', cell = (l, v, u = '') => `<div><span>${l}</span><b>${v}${u ? ` <small>${u}</small>` : ''}</b></div>`;
  const head = `<div class="oph"><b id="op-eng">${opEng(f)}</b><button data-a="ldCalc" ${f.closed ? 'disabled' : ''}>Calculate</button></div>`;
  if (!R) { const m = opMiss(f); return { head, body: `<p class="opm">${U.opm && m.length ? `Enter ${m.join(', ')} first.` : 'Leave the landing weight empty for the highest allowed weight, or enter a weight for speeds and distances.'}</p>` }; }
  if (R.error) return { head, body: `<p class="opm x">${esc(R.error)}</p>` };
  const L = dis ? R.dis : R.enr, need = dis ? R.rld : R.req, left = i.len - need, warn = [], xl = T.xw[ldXw(x.cond)], neg = v => (v < 0 ? '−' : '') + n0(Math.abs(v));
  if (i.w && left < 0) warn.push(`The required distance is ${n0(-left)} m longer than the runway.`); if (i.w > R.clb) warn.push(`The weight is above the climb limit of ${n0(R.clb)} kg.`); if (i.w > T.mlw) warn.push(`The weight is above the structural maximum of ${n0(T.mlw)} kg.`); if (!L.lim) warn.push('The runway is too short for these conditions.');
  if (i.tail > T.tw) warn.push(`Tailwind ${i.tail} kt is above ${T.tw} kt.`); if (i.gx > xl) warn.push(`Crosswind ${i.gx} kt is above ${xl} kt.`);
  const v = (n, a) => `<div><b>${a}</b><span>${n}</span></div>`;
  const body = `<div class="opg"><div>${cell('FLAP', i.flap)}${cell('RWY', esc(i.rwy))}${cell('LDG WT', i.w ? opKg(i.w) : '–', 'KG')}</div><div>${i.w ? (dis ? cell('REQUIRED LENGTH', n0(need), 'M') : cell('LDG DISTANCE', n0(R.ld), 'M') + cell('WITH 15 %', n0(need), 'M')) + cell('MARGIN', neg(left), 'M') : cell('AVAILABLE', n0(i.len), 'M')}</div><div>${cell('GA N1', R.n1.toFixed(1))}${cell('LIMIT', L.code)}${cell('MAX WEIGHT', opKg(L.lim), 'KG')}</div><div class="opv">${i.w ? v('VREF', R.vref) + v('VAPP', R.vapp) : ''}</div></div>`
    + (i.w && !dis ? `<table class="lbr"><tr>${LDB.map(([k, n]) => `<th class="${k === i.brk ? 'on' : ''}">${n}</th>`).join('')}</tr><tr>${LDB.map(([k]) => { const m = Math.round(R.brk[k] * 1.15); return `<td class="${k === i.brk ? 'on' : ''}${m > i.len ? ' x' : ''}">${n0(m)} m</td>`; }).join('')}</tr></table>` : '')
    + `<p class="opf">${dis ? 'Planning distance: dry distance divided by 0.6, plus 15 % on a wet runway. Autobrake and reverse are not used.' : i.w ? 'Distances with 15 % margin for each brake setting.' : 'Highest weight for the selected brake setting, with 15 % margin.'} Runway length ${n0(i.len)} m.${x.sent ? ' <b>Sent to the flight.</b>' : ''}</p>`;
  return { head, body: (warn.length ? `<p class="opm x">${warn.join(' ')}</p>` : '') + (warn.length ? body.replace(/<p class="opf">.*?<\/p>/, '') : body) };
}
const ldSend = f => !f.closed && f.lk.res && !f.lk.res.error && f.lk.res.in.w && opMine(f, f.lk.res);
function ldPage(f) {
  const x = ldState(f), ro = f.closed ? 'disabled' : '', dis = U.ldg === 'dis', q = ldResult(f), sub = k => `<small id="ops-${k}">${opSub(f, k)}</small>`;
  const inp = (k, l, at = '') => `<label for="op-${k}">${l}</label><div><input id="op-${k}" data-c="op" data-k="${k}" value="${esc(opVal(f, k))}" autocomplete="off" ${at} ${ro}>${sub(k)}</div>`, sel = (k, l, o, v) => `<label for="op-${k}">${l}</label><div><select id="op-${k}" data-c="op" data-k="${k}" ${ro}>${options(o, v)}</select>${sub(k)}</div>`;
  const rsel = (k, l, o) => `<div><select id="op-${k}" data-c="op" data-k="${k}" ${ro}>${options(o, x[k])}</select></div><label for="op-${k}">${l}</label>`, tab = (t, a, on) => `<button data-a="${a}" data-p="takeoff" aria-pressed="${!!on}" data-k="${t}">${t}</button>`;
  return `<div class="op"><h2>BOEING OPT - LANDING</h2><div class="ops">
<div class="opp ac">${opAc(f, ro)}</div><p id="op-nt" class="opm x">${opAcNote(f)}</p>
<div class="opb"><button data-a="opInfo">ARPT Info</button><button data-a="go" data-p="briefing" data-t="notam">NOTAM</button><button data-a="go" data-p="techlog" data-t="mel">MEL</button><button disabled title="No CDL in the EFB yet">CDL</button><button id="op-send" data-a="ldSend" ${ldSend(f) ? '' : 'disabled'}>Release</button></div>
<div class="opi"><div class="opl">${inp('apt', 'ARPT', 'list="op-al" maxlength="12"')}${sel('rwy', 'RWY', [['', ''], ...tkRunways(f).map(r => r.id)], x.rwy)}${sel('cond', 'COND', LDC, x.cond)}${inp('wind', 'WIND', 'placeholder="080/10"')}${inp('oat', 'OAT', 'placeholder="C"')}${inp('qnh', 'QNH', 'placeholder="HPa or inHg"')}</div>
<div class="opr">${rsel('flap', 'FLAP', ['15', '30', '40'])}${rsel('brk', 'BRK', LDB)}${rsel('rev', 'REV', [['2', 'BOTH'], ['1', 'ONE'], ['0', 'NONE']])}${rsel('at', 'A/T', ['ON', 'OFF'])}${rsel('ac', 'A/C', ['AUTO', 'OFF'])}${rsel('ai', 'A/I', ['OFF', 'ENG', ['ENG+WING', 'ENG + WING']])}</div></div>
<div class="opw"><label for="op-w">Landing Weight:</label><div><i>KG</i><input id="op-w" data-c="op" data-k="w" value="${opVal(f, 'w')}" inputmode="numeric" autocomplete="off" ${ro}></div><button data-a="opLoad" ${ro}>Planned ${n0(opTow(f))}</button>${sub('w')}</div><p id="ope" class="opm x" role="alert"></p>
<div id="op-head">${q.head}</div><div id="op-res" class="opx ldx" aria-live="polite">${q.body}</div></div>
<div class="opt"><div>${tab('TKO Dispatch', 'go')}</div><div>${tab('LDG Dispatch', 'opLdg', dis)}${tab('LDG Enroute', 'opLdg', !dis)}</div></div></div>
<datalist id="op-al">${[f.o.to, ...f.o.altns, f.o.from].map(a => `<option value="${esc(a.icao)}">${esc(a.name || '')}</option>`).join('')}</datalist>
<div class="row opn"><button class="btn s" data-a="ldHand" ${ro}>Enter figures by hand</button><button class="btn s" data-a="vpt">Open VPT beside the EFB</button><span class="mu sm">vGIA estimate for flight simulation only. The full runway length is used, so check the LDA on your chart.</span></div>`;
}
function ldSync() {
  const f = F(), x = f.lk, q = ldResult(f), set = (id, h) => { const e = $(id); if (e) e.innerHTML = h; };
  for (const k of ['apt', 'wind', 'oat', 'qnh', 'w']) { const e = $('#op-' + k); if (e) e.value = opVal(f, k); }
  for (const k of ['rwy', 'wind', 'oat', 'qnh', 'w']) set('#ops-' + k, opSub(f, k));
  set('#op-rwy', options([['', ''], ...tkRunways(f).map(r => r.id)], x.rwy)); $('#op-send').disabled = !ldSend(f); set('#op-res', q.body); if (isB738(f)) opAcSync(f); cardSync(f);
}
const LDOUT = ['flap', 'vref', 'vapp', 'law', 'ab', 'n1', 'req'];
function ldChanged(f) { const x = f.lk; if (x.sent) LDOUT.forEach(k => delete f.ld[k]); x.res = null; x.sent = 0; U.opm = 0; $('#ope').textContent = ''; save(); ldSync(); }
act.ldCalc = () => {
  if (isB777(F())) return l7Calc(F());
  const f = F(), x = f.lk, r = opRwy(f); if (opMiss(f).length) { U.opm = 1; x.res = null; return ldSync(); }
  const w = tkWind(x, r), T = opT(f), M = P38(f), ac = opReg(f), R = M.land({ rating: M.rating(ac), sfp: M.sfp(ac), air: M.air(ac), flap: +x.flap, elev: r.elev, qnh: x.qnh, oat: x.oat, hw: w.tail ? -w.tail : w.h, len: r.len, slope: r.slope || 0, cond: x.cond, brk: x.brk, rev: +x.rev, ac: x.ac, ai: x.ai, w: x.w || 0, add: ldAdd(f, x, w), mlw: T.mlw });
  if (x.sent) { LDOUT.forEach(k => delete f.ld[k]); x.sent = 0; }
  x.res = { ...R, at: Date.now(), in: { flap: x.flap, rwy: r.id, len: r.len, w: x.w || 0, tail: w.tail, gx: w.gx, brk: x.brk, cond: x.cond, reg: ac } }; save(); ldSync(); ldAuto(f);
};
const ldAuto = f => { if (f.lk.apt === f.o.to.icao) act.ldSend(); }; // like opAuto of the take-off page
act.ldSend = e => {
  const f = F(), x = f.lk, R = x.res; if (!ldSend(f)) return;
  Object.assign(f.ld, { init: 1, rwy: R.in.rwy, len: R.in.len, wd: x.wd, ws: x.ws, wg: x.wg || '', oat: x.oat, qnh: x.qnh, cond: ldXw(x.cond), flap: R.in.flap, vref: R.vref, vapp: R.vapp, law: R.in.w, ab: R.in.brk, n1: R.n1.toFixed(1), req: R.req }); x.sent = 1; save(); ldSync(); toast(e ? 'Landing data released' : 'Landing data sent to the flight');
};
act.ldHand = () => {
  const f = F(), t = f.ld, k = 'inputmode="numeric"';
  dialog('Landing data', `<p class="mu sm">Use this for figures from the FMC or another performance tool.</p><div class="form">${pick('Flaps', 'flap', isB777(f) ? ['20', '25', '30'] : ['15', '30', '40'], t.flap || '30')}${pick('Brakes', 'ab', isB777(f) ? L7B : LDB, t.ab || '2')}${field('VREF (kt)', 'vref', t.vref, k)}${field('VAPP (kt)', 'vapp', t.vapp, k)}${field('Go-around N1 (%)', 'n1', t.n1)}${field('Landing weight (kg)', 'law', t.law, k)}${field('Required distance (m)', 'req', t.req, k)}</div><p id="ldhe" class="bad sm"></p>`,
    [['Cancel'], ['Save', 'p', v => { const a = num(v.vref), b = num(v.vapp); if (!(a >= 90 && a <= b && b <= 200)) { $('#ldhe').textContent = 'Check the speeds: VREF ≤ VAPP, from 90 to 200 kt.'; return false; } Object.assign(t, v, { rwy: f.lk.rwy || t.rwy, hand: Date.now() }); f.lk.sent = 0; }]]);
};

function ldCard(f) {
  const x = ldState(f), c = f.lcard || {}, a = tkAirport(f), R = x.res && !x.res.error && x.res.in.w && opMine(f, x.res) ? x.res : null, t = f.ld, hand = t.vref && t.hand && !x.sent && (!R || num(t.hand) > num(R.at)), l = load(f), o = f.o, u = fuelOf(f), dest = a.icao === o.to.icao;
  const ap = [o.to, ...o.altns, o.from].find(p => p.icao === a.icao), ta = ap?.ta || AP[a.icao]?.ta, tl = ap?.tl || (ta === 11000 && /^W[AIR]/.test(a.icao) ? 13000 : 0), auto = { ...cardWx(ap?.metar), tl: tl ? 'FL' + z(Math.round(tl / 100), 3) : '' };
  const mora = o.wps.filter(w => w.mora).pop()?.mora, n1 = v => num(v) ? num(v).toFixed(1) : '', spare = Math.max(0, nav(f).dest - u.min), alt = o.altns[0], lw = hand ? num(t.law) || lkLw(f) : R ? R.in.w : x.w || lkLw(f), hold = Math.round(spare / (typeOf(f).hold || 2240) * 60);
  return {
    auto, R, hand, oth: opMine(f, x.res) ? '' : x.res.in.reg, reg: f.reg, lw, plan: lkLw(f), pob: l.pax ? l.pax + crewNo(f) : '', flt: f.callsign || f.no, apt: `${a.icao} / ${Math.round(a.elev)}`, info: c.info, rwy: hand ? t.rwy : x.rwy, wind: x.ws === undefined ? '' : x.ws ? `${z(x.wd, 3)}/${z(x.ws, 2)}${x.wg ? 'G' + x.wg : ''}` : 'CALM', vis: c.vis || auto.vis, cloud: c.cloud || auto.cloud,
    oat: x.oat === undefined ? '' : x.oat + ' °C', qnh: x.qnh ? String(Math.floor(x.qnh)) : '', qfe: cardQfe(x.qnh, a.elev), tl: c.tl || auto.tl, msa: c.msa, mora: dest && mora ? n0(mora) : '', flap: hand ? t.flap : x.flap, vref: hand ? t.vref : R?.vref, vapp: hand ? t.vapp : R?.vapp, n1: n1(hand ? t.n1 : R?.n1), clr: c.clr, gate: c.gate, next: c.next,
    alt: alt?.icao || '', fuel: dest && alt ? n0(u.min) : '', hold: dest ? `${z(Math.floor(hold / 60), 2)}:${z(hold % 60, 2)}` : '', brk: hand ? t.ab : x.brk, cond: x.cond, req: hand ? num(t.req) : R?.req
  };
}
function ldSvg(d, k = 1) {
  const { Y, val, lab, ln, on } = cardKit(k), bk = [['MAN', 'OFF'], ['1', '1'], ['2', '2'], ['3', '3'], ['MAX', 'MAX']], cd = [['Dry', 'DRY'], [d.cond === 'Dry' ? 'Good' : d.cond, d.cond === 'Medium' || d.cond === 'Poor' ? d.cond.toUpperCase() : 'WET']];
  const pickT = (l, v, y) => `<text class="m b ch" x="404" y="${Y(y)}">( ${l.map(([a, b]) => `<tspan class="${a === v ? 'on' : ''}">${b}</tspan>`).join(' / ')} )</text>`, clr = String(d.clr || '').match(/.{1,20}(?:\s|$)|.{1,20}/g) || [];
  return `<svg class="tdc" viewBox="0 0 900 ${Y(1020)}" role="group" aria-label="Landing Data Card">
<rect class="pg" x="1" y="1" width="898" height="${Y(1020) - 2}"/><text class="h" x="13" y="${Y(40)}">B737</text><svg x="397" y="${Y(48) - 19}" width="102" height="38" viewBox="0 2860 6700 2490">${LOGO().replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>
<rect x="686" y="${Y(10)}" width="200" height="${Y(48)}"/>${lab('POB', 693, 42)}${val(d.pob, 810, 43, 120, 27)}${on('FLT NO.', 13, 84, 92, 200, d.flt)}
${on('A/PORT / ELEV', 13, 186, 158, 316, d.apt)}${on('INFO', 332, 186, 382, 480, d.info)}${on('RWY', 494, 186, 542, 660, d.rwy)}${on('WIND', 674, 186, 732, 880, d.wind)}
${on('VIS', 13, 255, 50, 160, d.vis)}${on('CLOUD', 172, 255, 244, 440, d.cloud)}${on('OAT', 454, 255, 502, 600, d.oat)}${on('QNH/QFE', 614, 255, 710, 788, d.qnh)}${lab('/', 790, 255)}${ln(798, 880, 259)}${val(d.qfe, 839, 254, 78)}
${on('TRANS LVL', 13, 324, 122, 262, d.tl)}${on('MSA / GRID MORA', 372, 324, 542, 640, d.msa)}${lab('/', 643, 324)}${ln(652, 752, 328)}${val(d.mora, 702, 323, 96)}
<path class="t" d="M17 ${Y(361)}H264V${Y(706)}H889V${Y(891)}H15Z"/>
${ln(58, 199, 471)}${val(d.flap, 128, 465, 130, 34)}${lab('FLAPS', 128, 494, 'm')}${ln(61, 202, 625)}${val(d.vref, 131, 619, 130, 34)}${lab('VREF', 131, 648, 'm')}<text class="l" x="68" y="${Y(839)}">V<tspan font-size="18">APP</tspan></text>${ln(118, 226, 843)}${val(d.vapp, 172, 836, 104, 34)}
${lab('N1 GA', 447, 409, 'm')}<rect x="366" y="${Y(419)}" width="161" height="${Y(69)}"/>${val(d.n1, 447, 464, 150, 32)}<rect x="326" y="${Y(488)}" width="241" height="${Y(138)}"/>${val(d.lw ? n0(d.lw) : '', 447, 570, 220, 40)}${lab('LANDING WEIGHT', 447, 650, 'm')}
<rect x="597" y="${Y(354)}" width="257" height="${Y(332)}"/>${lab('CLEARANCE', 725, 409, 'm')}${clr.slice(0, 4).map((r, i) => val(r.trim(), 725, 445 + i * 28, 240, 20)).join('')}${on('GATE No.', 611, 582, 705, 814, d.gate)}${on('NEXT OP.', 611, 651, 707, 816, d.next)}
<text class="m b" x="463" y="${Y(780)}" style="font-size:42px">15 / 1</text><ellipse cx="${d.flap == 15 ? 504 : 434}" cy="${Y(780) - 15}" rx="${d.flap == 15 ? 19 : 32}" ry="23" style="fill:none;stroke:#0b3f9e;stroke-width:3"/><text class="m b" x="438" y="${Y(835)}" style="font-size:42px">GA FLAPS</text>
${on('ALTN', 638, 752, 698, 860, d.alt)}${on('FUEL', 638, 799, 698, 860, d.fuel)}${on('HOLD TIME DEST', 583, 843, 752, 870, d.hold)}
<text class="b2" x="22" y="${Y(978)}">REQ. LANDING DISTANCE</text>${pickT(bk, d.brk, 962)}${pickT(cd, d.cond, 996)}${ln(548, 760, 981)}${val(d.req ? n0(d.req) : '', 654, 975, 200, 32)}<text class="b2" x="766" y="${Y(978)}">METERS</text></svg>`;
}
const ldNote = d => d.oth && !d.hand ? cardOth(d) : !d.R && !d.hand ? '<div class="note">N1, speeds and distance are empty. Enter a landing weight in Boeing OPT and press Calculate.</div>' : d.R && !d.hand && Math.abs(d.R.in.w - d.plan) > 1000 ? `<div class="note x">Boeing OPT was calculated for ${n0(d.R.in.w)} kg, but the planned landing weight is ${n0(d.plan)} kg. Calculate again.</div>` : '';
const ldCardPage = f => { const d = ldCard(f); return `<div class="tdw"><div class="tdb"><h2>LANDING DATA CARD</h2><div id="tdc">${ldSvg(d)}</div></div><div class="row"><button class="btn s" data-a="ldEdit" ${f.closed ? 'disabled' : ''}>Edit ATIS and chart data</button></div><div id="tdn">${ldNote(d)}</div></div>`; };
act.ldEdit = () => {
  const f = F(), a = ldCard(f).auto, c = f.lcard || {}, k = 'autocomplete="off" ', q = (l, n, m, p = '') => field(l, n, c[n], `${k}maxlength="${m}" placeholder="${esc(p)}"`);
  dialog('ATIS and chart data', `<p class="mu sm">Leave a field empty to use the automatic value shown in grey.</p><div class="form">${q('ATIS information', 'info', 8)}${q('Visibility', 'vis', 12, a.vis)}${q('Cloud', 'cloud', 22, a.cloud)}${q('Transition level', 'tl', 8, a.tl)}${q('MSA (ft)', 'msa', 8)}${q('Gate', 'gate', 8)}${q('Next operation', 'next', 10)}${q('Clearance', 'clr', 70)}</div>`,
    [['Cancel'], ['Save', 'p', v => { for (const n in v) v[n] = v[n].toUpperCase(); f.lcard = v; }]]);
};
const landingRest = PAGES.landing;
PAGES.landing = f => isB738(f) ? `<div class="tk2 c37"><section>${ldPage(f)}</section><section>${ldCardPage(f)}</section></div>` : landingRest(f);
