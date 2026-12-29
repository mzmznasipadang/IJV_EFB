// Landing of the Boeing 777-300ER: performance page in the look of the take-off page of b777.js, and the landing data card.
// The distance comes from our own braking model (drag, reverse thrust, wheel brakes, autobrake as a target deceleration).
// Its constants were tuned on this computer; the file holds no manufacturer tables. Input code is shared with b738.js and b738ldg.js.
'use strict';
B777.land = (() => {
  const G = 9.80665, KT = 0.514444, S = 436.8, CD = { 30: 0.20107, 25: 0.18987, 20: 0.1696 }, CL = -0.13576, REV = [0, 103550, 202930], IDLE = -7739;
  const MU = { Dry: [0.5989, 0.0011787], Good: [0.18128, -0.00020832], Medium: [0.094614, 0.000034286], Poor: [0.045276, 0.000072256] }, AUTO = { MAX: 3.5192, 4: 2.3444, 3: 1.835, 2: 1.5356, 1: 1.2465 };
  const sigma = (k, t) => Math.pow(1 - 6.8756e-3 * k, 5.2559) * 288.15 / (t + 273.15), vr = (w, flap) => vrefAt('B77W', w, flap, true, 1), hot = i => Math.max(0, i.oat - (30 - 2 * i.k));
  // unfactored distance from 50 ft over the threshold to standstill: half of a headwind, one and a half times a tailwind
  function dist(i, o) {
    const sg = sigma(i.k, o.t), sq = 1 / Math.sqrt(sg), h = i.hw * KT * (i.hw > 0 ? 0.5 : 1.5), va = (vr(o.w, i.flap) + o.add) * KT * sq, rho = 1.225 * sg, tg = AUTO[o.brk], [m0, m1] = MU[o.cond], n = 36, gs = G * (o.slope || 0) / 100;
    let v = 0.98321 * va, d = 305 * (1 - 0.33589 * ((va - h) / 80 - 1)) + (v - h) * (tg ? 2.9849 : 2.8889) - 0.49442 * o.add; const dv = (v - h) / n; v -= dv / 2;
    for (let j = 0; j < n; j++, v -= dv) {
      const cas = v / sq / KT, q = 0.5 * rho * v * v * S, a0 = (q * CD[i.flap] + REV[o.rev] * (cas > 60 ? 1 : 0.39864) + IDLE * (2 - o.rev) / 2) / o.w, full = a0 + Math.max(0.01, m0 - m1 * cas) * Math.max(0, G - q * CL / o.w);
      d += (v - h) * dv / Math.max(0.12, tg ? Math.max(a0 + gs, Math.min(full + gs, tg)) : full + gs);
    }
    return d;
  }
  const enr = (i, w, brk = i.brk) => dist(i, { w, t: i.oat, add: i.add, cond: i.cond, brk, rev: i.rev, slope: i.slope });
  function dis(i, w) { // planning: dry, manual braking, no reverse, over 60 %; 15 % more when wet; slippery at least 115 % of the actual distance
    const t = 15 - 1.98 * i.k, dry = dist(i, { w, t, add: 0, cond: 'Dry', brk: 'MAN', rev: 0 }) / 0.6 * 1.03; if (i.cond === 'Dry') return dry;
    return i.cond === 'Good' ? dry * 1.15 : Math.max(dry * 1.15, 1.15 * dist(i, { w, t, add: 0, cond: i.cond, brk: 'MAN', rev: 2 }));
  }
  // go-around climb gradient on one engine in %, and the weight that still reaches the required gradient
  const loss = i => 10.11 + 0.45 * i.k + 0.17 * hot(i) + (i.ai === 'ENG+WING' ? 0.7 : 0) - (i.ac === 'OFF' ? 0.2 : 0), grad = (i, w) => 4483000 / w - loss(i), climb = i => 4483000 / (Math.max(2.1, i.ga) + loss(i));
  // i: flap 30 | 25 | 20, elev, qnh, oat, hw (tailwind negative), len, slope (%), cond, brk, rev 0-2, ac, ai, ga (%), w (kg or 0), add (kt), mlw
  return q => {
    const k = Math.max(-1, (q.elev + (1013.25 - q.qnh) * 27.3) / 1000), i = { ...q, k };
    if (k > 10) return { error: 'The pressure altitude is above 10 000 ft.' }; if (i.oat > 54 - 2 * k) return { error: `The temperature is above the limit of ${Math.floor(54 - 2 * k)} °C for this altitude.` };
    const cl = climb(i), out = { k, clb: Math.floor(cl), n1: B777.n1Max(0, k, i.oat, i.ac, i.ai) };
    const limit = need => { const top = Math.min(cl, i.mlw), by = cl < i.mlw ? 'CLIMB' : 'STRUCTURAL'; if (need(top) <= i.len) return { lim: Math.floor(top), code: by }; let a = 140000, b = top; if (need(a) > i.len) return { lim: 0, code: 'FIELD' }; while (b - a > 50) { const m = (a + b) / 2; if (need(m) <= i.len) a = m; else b = m; } return { lim: Math.floor(a), code: 'FIELD' }; };
    out.enr = limit(w => enr(i, w) * 1.15); out.dis = limit(w => dis(i, w));
    if (i.w) { out.vref = Math.round(vr(i.w, i.flap)); out.vapp = out.vref + i.add; out.brk = Object.fromEntries(L7B.map(([b]) => [b, Math.round(enr(i, i.w, b))])); out.ld = out.brk[i.brk]; out.req = Math.round(out.ld * 1.15); out.rld = Math.round(dis(i, i.w)); out.grad = grad(i, i.w); }
    return out;
  };
})();

const L7B = [['MAN', 'MAX MANUAL'], ['MAX', 'AUTO MAX'], ['4', 'AUTO 4'], ['3', 'AUTO 3'], ['2', 'AUTO 2'], ['1', 'AUTO 1']];
function l7State(f) {
  const x = lkState(f); if (!x.l7) { const c = x.cond; Object.assign(x, { op: 1, l7: 1, flap: '30', brk: '2', rev: '2', ac: 'AUTO', ai: 'OFF', ga: '2.5', add: '5', cond: LDC.some(q => q[0] === c) ? c : c === '5' ? 'Good' : 'Dry' }); delete x.res; }
  return x;
}
const l7Add = (x, w) => x.add === 'W' ? Math.min(15, Math.max(5, Math.round(Math.max(0, w.h) / 2 + Math.max(0, num(x.wg) - num(x.ws))))) : Math.min(15, +x.add); // at most 15 kt (FCOM; user, 2026-12-29); half the headwind plus the gust when the autothrottle is off
function l7Result(f) {
  const x = f.lk, R = x.res, i = R?.in, T = typeOf(f), cell = (l, v, u = '', c = '') => `<div class="${c}"><span>${l}</span><b>${v}${u ? ` <small>${u}</small>` : ''}</b></div>`, neg = v => (v < 0 ? '−' : '') + n0(Math.abs(v));
  if (!R) { const m = opMiss(f); return { head: '', body: `<p class="o7n">${U.opm && m.length ? `ENTER ${m.join(', ')}` : 'ENTER DATA AND SELECT CALC.<br>Without a landing weight you get the highest allowed weight.'}</p>` }; }
  if (R.error) return { head: '', body: `<p class="o7n x">${esc(R.error)}</p>` };
  const warn = [], c = ldXw(x.cond), xl = T.xw[c], tl = T.twc?.[c] ?? T.tw;
  if (i.w && R.req > i.len) warn.push(`REQUIRED DISTANCE IS ${n0(R.req - i.len)} M LONGER THAN THE RUNWAY`); else if (i.w && R.rld > i.len) warn.push(`DISPATCH DISTANCE IS ${n0(R.rld - i.len)} M LONGER THAN THE RUNWAY`);
  if (i.w > R.clb) warn.push(`ABOVE THE GO-AROUND CLIMB LIMIT ${n0(R.clb)} KG`); if (i.w > T.mlw) warn.push(`ABOVE STRUCTURAL MAXIMUM ${n0(T.mlw)} KG`); if (!R.enr.lim) warn.push('THE RUNWAY IS TOO SHORT FOR THESE CONDITIONS'); if (i.tail > tl) warn.push(`TAILWIND ${i.tail} KT IS ABOVE ${tl} KT`); if (i.gx > xl) warn.push(`CROSSWIND ${i.gx} KT IS ABOVE ${xl} KT`);
  const v = (n, a) => `<div><span>${n}</span><b>${a || '–'}</b></div>`, on = k => k === i.brk ? 'on' : '';
  const top = `<div class="o7o"><div>${i.w ? cell('LDG DIST + 15 %', n0(R.req), 'M', 'big') + cell('LDG DISTANCE', n0(R.ld), 'M') + cell('MARGIN', neg(i.len - R.req), 'M') : cell('MAX WEIGHT', n0(R.enr.lim), 'KG', 'big') + cell('LIMIT', o7Lim(R.enr.code)) + cell('AVAILABLE', n0(i.len), 'M')}</div><div>${i.w ? cell('MAX WEIGHT', n0(R.enr.lim), 'KG') + cell('LIMIT', o7Lim(R.enr.code)) + cell('AVAILABLE', n0(i.len), 'M') : cell('DISPATCH MAX WT', n0(R.dis.lim), 'KG') + cell('DISPATCH LIMIT', o7Lim(R.dis.code))}</div><div>${cell('FLAPS', i.flap)}${cell('GA %N1', R.n1.toFixed(1))}${cell('G/A GRADIENT', i.w ? R.grad.toFixed(1) : i.ga, '%')}</div><div class="o7v">${v('VREF', R.vref)}${v('ADD', i.w ? '+' + i.add : '')}${v('VAPP', R.vapp)}</div></div>`;
  const tab = i.w ? `<table class="o7c"><tr><th>METRES</th>${L7B.map(([k, n]) => `<th class="${on(k)}">${n}</th>`).join('')}</tr><tr><td>DISTANCE</td>${L7B.map(([k]) => `<td>${n0(R.brk[k])}</td>`).join('')}</tr><tr class="l7r"><td>+ 15 %</td>${L7B.map(([k]) => { const m = Math.round(R.brk[k] * 1.15); return `<td class="${m > i.len ? 'x' : ''} ${on(k) ? 'sel' : ''}">${n0(m)}</td>`; }).join('')}</tr></table><p class="o7f">Dispatch distance ${n0(R.rld)} m, highest weight for dispatch ${n0(R.dis.lim)} kg (${R.dis.code}).${x.sent ? ' <b>Sent to the flight.</b>' : ''}</p>` : '<p class="o7f">Highest weight for the selected brake setting with 15 % margin, and for dispatch.</p>';
  return { head: '', body: `${warn.length ? `<p class="o7n x">${warn.join('<br>')}</p>` : ''}${top}${tab}` };
}
function l7Page(f) {
  const x = l7State(f), ro = f.closed ? 'disabled' : '', q = l7Result(f), sub = k => `<small id="ops-${k}">${opSub(f, k)}</small>`;
  const inp = (k, l, at = '') => `<label for="op-${k}">${l}</label><div><input id="op-${k}" data-c="op" data-k="${k}" value="${esc(opVal(f, k))}" autocomplete="off" ${at} ${ro}>${sub(k)}</div>`, sel = (k, l, o, s = '') => `<label for="op-${k}">${l}</label><div><select id="op-${k}" data-c="op" data-k="${k}" ${ro}>${options(o, x[k])}</select>${s}</div>`;
  const key = (t, at, on = 1) => `<button ${on ? at : 'disabled ' + at}>${t}</button>`;
  return `<div class="op o7"><h2>PERFORMANCE - LANDING DATA</h2><div class="o7g">
<div class="o7k">${key('RWY<br>INFO', 'data-a="opInfo"')}${key('NOTAMS', 'data-a="go" data-p="briefing" data-t="notam"')}${key('WT AND<br>BALANCE', 'data-a="go" data-p="loadsheet"')}${key('SHOW<br>TAKEOFF', 'data-a="go" data-p="takeoff"')}</div>
<div class="o7m"><div class="o7t"><b>${esc(f.reg)}</b><span>777-300ER / GE90-115BL</span></div>
<div class="o7i"><div>${inp('apt', 'ARPT', 'list="op-al" maxlength="12"')}${sel('rwy', 'RWY', [['', ''], ...tkRunways(f).map(r => r.id)], sub('rwy'))}${sel('cond', 'COND', LDC)}${inp('wind', 'WIND', 'placeholder="080/10"')}${inp('oat', 'OAT', 'placeholder="C"')}${inp('qnh', 'QNH', 'placeholder="HPa or inHg"')}</div>
<div>${sel('flap', 'FLAPS', [['30', 'FLAPS 30'], ['25', 'FLAPS 25'], ['20', 'FLAPS 20']])}${sel('brk', 'BRKS', L7B)}${sel('rev', 'REV', [['2', 'BOTH'], ['1', 'ONE'], ['0', 'NONE']])}${sel('add', 'VREF ADD', [['5', '5 KT'], ['W', 'WIND + GUST'], ['10', '10 KT'], ['15', '15 KT']])}${sel('ac', 'A/C', [['AUTO', 'PACKS AUTO'], ['OFF', 'PACKS OFF']])}${sel('ai', 'A/I', [['OFF', 'ANTI-ICE OFF'], ['ENG', 'ENG ON'], ['ENG+WING', 'ENG/WING ON']])}${sel('ga', 'G/A %', ['2.1', '2.5', '3.0', '3.5', '4.0', '5.0', '6.0'])}</div></div>
<div class="o7w"><label for="op-w">LANDING WT:</label><input id="op-w" data-c="op" data-k="w" value="${opVal(f, 'w')}" inputmode="numeric" autocomplete="off" placeholder="KG" ${ro}><button data-a="opLoad" ${ro}>PLANNED ${n0(opTow(f))}</button>${sub('w')}</div>
<p id="ope" class="o7n x" role="alert"></p><div id="op-res" class="o7r" aria-live="polite">${q.body}</div></div>
<div class="o7k">${key('CALC', 'data-a="ldCalc"', !f.closed)}${key('MEL', 'data-a="go" data-p="techlog" data-t="mel"')}${key('CDL', 'title="No CDL in the EFB yet"', 0)}${key('RELEASE', 'id="op-send" data-a="ldSend"', ldSend(f))}</div></div></div>
<datalist id="op-al">${[f.o.to, ...f.o.altns, f.o.from].map(a => `<option value="${esc(a.icao)}">${esc(a.name || '')}</option>`).join('')}</datalist>
<div class="row opn"><button class="btn s" data-a="ldHand" ${ro}>Enter figures by hand</button><span class="mu sm">vGIA estimate for flight simulation only. Normal configuration only. The full runway length is used, so check the LDA on your chart.</span></div>`;
}
function l7Calc(f) {
  const x = f.lk, r = opRwy(f); if (opMiss(f).length) { U.opm = 1; x.res = null; return ldSync(); }
  const w = tkWind(x, r), T = typeOf(f), add = l7Add(x, w), R = B777.land({ flap: +x.flap, elev: r.elev, qnh: x.qnh, oat: x.oat, hw: w.tail ? -w.tail : w.h, len: r.len, slope: r.slope || 0, cond: x.cond, brk: x.brk, rev: +x.rev, ac: x.ac, ai: x.ai, ga: +x.ga, w: x.w || 0, add, mlw: T.mlw });
  if (x.sent) { LDOUT.forEach(k => delete f.ld[k]); x.sent = 0; }
  x.res = { ...R, at: Date.now(), in: { flap: x.flap, rwy: r.id, len: r.len, w: x.w || 0, tail: w.tail, gx: w.gx, brk: x.brk, cond: x.cond, add, ga: x.ga } }; save(); ldSync(); ldAuto(f);
}

function l7Data(f) {
  const x = l7State(f), c = f.lcard || {}, a = tkAirport(f), R = x.res && !x.res.error && x.res.in.w ? x.res : null, t = f.ld, hand = t.vref && t.hand && !x.sent && (!R || num(t.hand) > num(R.at)), u = fuelOf(f), dest = a.icao === f.o.to.icao, ap = [f.o.to, ...f.o.altns, f.o.from].find(p => p.icao === a.icao), r = opRwy(f);
  const auto = { ...cardWx(ap?.metar), star: dest && f.o.star || '', tl: ap?.tl ? 'FL' + z(Math.round(ap.tl / 100), 3) : '' }, lw = hand ? num(t.law) || lkLw(f) : R ? R.in.w : x.w || lkLw(f), vref = hand ? num(t.vref) : R?.vref, vapp = hand ? num(t.vapp) : R?.vapp, brk = hand ? t.ab : x.brk, req = hand ? num(t.req) : R?.req, m = v => v ? n0(v) + ' M' : '';
  return {
    auto, R, hand, plan: lkLw(f), apt: a.icao, elev: Math.round(a.elev) + ' FT', star: c.star || auto.star, app: c.app, rwy: (hand ? t.rwy : x.rwy) || '', ba: LDC.find(q => q[0] === x.cond)?.[1] || '', init: c.init, min: c.min, flap: String((hand ? t.flap : x.flap) || ''), ab: brk === 'MAN' ? 'MANUAL' : brk || '', law: lw ? n0(lw) : '', vref, add: vref ? '+' + (vapp - vref) : '', fas: vapp, old: m(req), lda: m(r?.len), maa: c.maa, mag: c.mag || (R && num(x.ga) > 2.5 ? x.ga + ' %' : ''), alt: f.o.altns[0]?.icao || '', res: u.min ? n0(u.min) : '', eoti: c.eoti, stand: c.stand || dest && f.o.to.gate || '', miss: c.miss, msa: c.msa,
    atis: [c.info && 'INFO ' + c.info, x.ws === undefined ? '' : x.ws ? `${z(x.wd, 3)}/${z(x.ws, 2)}${x.wg ? 'G' + x.wg : ''} KT` : 'CALM', c.vis || auto.vis, c.cloud || auto.cloud, x.oat === undefined ? '' : x.oat + ' °C', x.qnh ? 'QNH ' + Math.floor(x.qnh) : '', c.tl || auto.tl ? 'TL ' + (c.tl || auto.tl) : ''].filter(Boolean)
  };
}
const l7Note = d => !d.R && !d.hand ? '<div class="note">Speeds and distance are empty. Enter a landing weight on the performance page and press CALC.</div>' : d.R && !d.hand && Math.abs(d.R.in.w - d.plan) > 1000 ? `<div class="note x">The performance page was calculated for ${n0(d.R.in.w)} kg, but the planned landing weight is ${n0(d.plan)} kg. Calculate again.</div>` : '';
const l7Card = f => { const d = l7Data(f); return `<div class="tdw"><div class="tdb"><h2>LANDING DATA CARD</h2><div id="tdc">${c7Land(d)}</div></div><div class="row"><button class="btn s" data-a="l7Edit" ${f.closed ? 'disabled' : ''}>Edit ATIS and chart data</button></div><div id="tdn">${l7Note(d)}</div></div>`; };
act.l7Edit = () => {
  const f = F(), a = l7Data(f).auto, c = f.lcard || {}, k = 'autocomplete="off" ', q = (l, n, m, p = '') => field(l, n, c[n], `${k}maxlength="${m}" placeholder="${esc(p)}"`);
  dialog('ATIS and chart data', `<p class="mu sm">Leave a field empty to use the automatic value shown in grey.</p><div class="form">${q('ATIS information', 'info', 8)}${q('Visibility', 'vis', 12, a.vis)}${q('Cloud', 'cloud', 22, a.cloud)}${q('Transition level', 'tl', 8, a.tl)}${q('STAR', 'star', 12, a.star)}${q('Approach type', 'app', 12)}${q('Minima', 'min', 12)}${q('Initial approach altitude (ft)', 'init', 8)}${q('Missed approach altitude (ft)', 'maa', 8)}${q('Missed approach climb gradient', 'mag', 8)}${q('EOTI', 'eoti', 10)}${q('Parking stand', 'stand', 8)}${q('MSA (ft)', 'msa', 8)}${q('Missed approach procedure', 'miss', 300)}</div>`,
    [['Cancel'], ['Save', 'p', v => { for (const n in v) v[n] = v[n].toUpperCase(); f.lcard = v; }]]);
};
const landingRest7 = PAGES.landing;
PAGES.landing = f => isB777(f) ? `<div class="tk2"><section>${l7Page(f)}</section><section>${l7Card(f)}</section></div>` : landingRest7(f);
