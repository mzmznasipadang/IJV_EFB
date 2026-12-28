// Take Off and Landing Data cards of the A330 family (-200, -300, -900), beside the performance pages of a330.js and a330ldg.js.
// Filled from the flight plan, load sheet, METAR and the computed results. ATIS code and remarks are entered by hand and kept in f.card.
// F and S speeds stay blank: the EFB has no figures for them, the aircraft shows them.
'use strict';
function a3Data(f) {
  const x = tkState(f), c = f.card || {}, l = load(f), a = tkAirport(f), R = x.res && !x.res.error ? x.res : null, own = a.icao === f.o.from.icao, met = own ? f.o.from.metar || '' : '', t = v => num(v) ? (num(v) / 1000).toFixed(1) + ' T' : '';
  const auto = { ...cardWx(met), ta: own && f.o.from.ta || AP[a.icao]?.ta || '' }, dp = met.match(/\s(M?\d\d)\/(M?\d\d)(?=\s|$)/), n = s => +s.replace('M', '-'), el = R ? R.in.elev : 0, alt = h => R ? n0(el + h) : '', d = new Date(f.std);
  return {
    ac: f.type === 'A345' ? 'A340' : 'A330', auto, R, ls: l.tow, flt: f.callsign || f.no, apt: a.icao, date: `${z(d.getUTCDate(), 2)}/${z(d.getUTCMonth() + 1, 2)}/${d.getUTCFullYear()}`, info: c.info, rwy: x.rwy ? x.rwy + (num(x.shift) ? ' ' + ixOf(f, x.rwy, x.shift) : '') : '',
    wind: x.ws === undefined ? '' : x.ws ? `${z(x.wd, 3)}/${z(x.ws, 2)}${x.wg ? 'G' + x.wg : ''}` : 'CALM', vis: c.vis || auto.vis, cloud: c.cloud || auto.cloud, temp: x.oat === undefined ? '' : x.oat + (dp && n(dp[1]) === num(x.oat) ? '/' + n(dp[2]) : ''),
    qnh: x.qnh ? `${Math.floor(x.qnh)}/${cardQfe(x.qnh, a.elev)}` : '', ta: c.ta || (auto.ta ? n0(auto.ta) : ''), sob: l.pax ? l.pax + crewNo(f) : '', block: t(l.u.block),
    rtow: t(R?.mtow), atow: t(R ? R.in.tow : l.tow), flap: R?.conf || '', ths: f.ls.trim || '', flx: R ? R.flex != null ? R.flex + ' °C' : 'TOGA' : '', v1: R?.v1, vr: R?.vr, v2: R?.v2, o: R && num(R.gd) ? R.gd : '',
    thr: alt(1500), acc: alt(1000), max: R?.maxalt ? n0(Math.round((el + R.maxalt) / 10) * 10) : '', rem: c.rem, eo: f.to.eo || ''
  };
}
function a3Svg(d) {
  const top = 84, H = 40, X = [0, 236, 324, 440, 492, 574, 780], Y = r => top + r * H, box = (a, b, r, n = 1) => `<rect x="${X[a]}" y="${Y(r)}" width="${X[b] - X[a]}" height="${n * H}"/>`;
  const lab = (s, x, r, n = 1) => `<text x="${x}" y="${Y(r) + n * H / 2 + 7}">${s}</text>`;
  const val = (s, x, w, r, n = 1, size = 24) => { s = String(s ?? ''); return s ? `<text class="v" x="${x + w / 2}" y="${Y(r) + n * H / 2 + 8}" font-size="${Math.min(size, w / (s.length * 0.62)).toFixed(1)}">${esc(s)}</text>` : ''; };
  const left = (s, v, r, at) => box(0, 1, r) + lab(s, 8, r) + val(v, at, 230 - at, r), mid = (s, v, r) => box(1, 2, r) + lab(s, 244, r) + box(2, 3, r) + val(v, 326, 112, r), spd = (s, v, r, n) => box(3, 4, r, n) + lab(s, 450, r, n) + box(4, 5, r, n) + val(v, 494, 78, r, n, n > 1 ? 32 : 24), right = (s, v, r) => box(5, 6, r) + lab(s, 582, r) + val(v, 676, 100, r);
  const wrap = (s, x, r, c, n) => { const o = String(s || '').split('\n').flatMap(p => p.match(new RegExp(`.{1,${c}}(?:\\s|$)|.{1,${c}}`, 'g')) || ['']); if (o.length > n) { o.length = n; o[n - 1] = o[n - 1].slice(0, c - 2) + ' …'; } return o.map((q, i) => `<text class="p" x="${x}" y="${Y(r) + 56 + i * 24}">${esc(q.trim())}</text>`).join(''); };
  return `<svg class="tdc a3" viewBox="-18 0 816 ${Y(11) + 18}" role="group" aria-label="${d.ac} Take Off Data card"><rect class="pg" x="-17" y="1" width="814" height="${Y(11) + 16}"/>
<svg x="4" y="24" width="112" height="42" viewBox="0 2860 6700 2490">${LOGO().replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg><text class="h" x="390" y="57" text-anchor="middle">${d.ac} TAKE OFF DATA</text>
${box(0, 1, 0)}${lab('FLTNBR', 8, 0)}${val(d.flt, 88, 144, 0)}<rect x="236" y="${Y(0)}" width="256" height="${H}"/>${lab('AIRPORT', 244, 0)}${val(d.apt, 336, 150, 0)}${box(4, 6, 0)}${lab('DATE', 512, 0)}${val(d.date, 574, 200, 0)}
${left('ATIS CODE', d.info, 1, 112)}${left('RWY', d.rwy, 2, 60)}${left('WIND', d.wind, 3, 68)}${left('VIS/RVR', d.vis, 4, 92)}${left('CLOUD', d.cloud, 5, 84)}${left('TEMP', d.temp, 6, 70)}${left('QNH/QFE', d.qnh, 7, 100)}${left('TRANS ALT', d.ta, 8, 112)}${left('SOB', d.sob, 9, 60)}${left('BLOCK FUEL', d.block, 10, 122)}
${mid('RTOW', d.rtow, 1)}${mid('ATOW', d.atow, 2)}${mid('FLAPS', d.flap, 3)}${mid('THS', d.ths, 4)}${mid('FLX', d.flx, 5)}${box(1, 3, 6, 5)}${lab('REMARKS', 244, 6)}${wrap(d.rem, 246, 6, 16, 6)}
${box(3, 5, 1)}<text class="m" x="507" y="${Y(1) + 27}">SPEED</text>${spd('V1', d.v1, 2, 2)}${spd('VR', d.vr, 4, 2)}${spd('V2', d.v2, 6, 2)}${spd('F', '', 8, 1)}${spd('S', '', 9, 1)}${spd('O', d.o, 10, 1)}
<g data-a="opEo" class="eo"><rect class="w" x="574" y="${Y(1)}" width="206" height="${7 * H}"/>${lab('EOSID', 582, 1)}${wrap(d.eo, 584, 1, 16, 9)}</g>${right('THR RED', d.thr, 8)}${right('EO ACC', d.acc, 9)}${right('MAX EO', d.max, 10)}
<rect class="fr" x="0" y="${Y(0)}" width="780" height="${11 * H}"/></svg>`;
}
const a3Note = d => !d.R ? '<div class="note">RTOW, FLAPS, FLX and speeds are empty until you press COMPUTE.</div>' : Math.abs(d.R.in.tow - d.ls) > 500 ? `<div class="note x">The take-off was computed for ${n0(d.R.in.tow)} kg, but the load sheet gives ${n0(d.ls)} kg. Select MODIFY and compute again.</div>` : '';
act.a3Edit = () => {
  const f = F(), a = a3Data(f).auto, c = f.card || {}, q = (l, n, m, p = '') => field(l, n, c[n], `autocomplete="off" maxlength="${m}" placeholder="${esc(p)}"`);
  dialog('ATIS and remarks', `<p class="mu sm">Leave a field empty to use the automatic value shown in grey.</p><div class="form">${q('ATIS code and time', 'info', 10, 'Q 04:00')}${q('Visibility or RVR', 'vis', 12, a.vis)}${q('Cloud', 'cloud', 22, a.cloud)}${q('Transition altitude (ft)', 'ta', 8, a.ta)}</div><label class="f">Remarks<textarea name="rem" rows="4" maxlength="120" placeholder="Clearance, stand, squawk">${esc(c.rem || '')}</textarea></label>`,
    [['Cancel'], ['Save', 'p', v => { for (const n in v) v[n] = v[n].toUpperCase(); f.card = { ...f.card, ...v }; }]]);
};
const takeoffRest3 = PAGES.takeoff;
PAGES.takeoff = f => isA330(f) ? a3Page(f) : takeoffRest3(f);
// Landing Data card of the A330 family, after the paper card of the user. FUEL = minimum fuel at the destination to reach the alternate, FLD = distance with the 15 % margin (RLD in dispatch mode),
// GA GRAD = gradient required on the approach, RLW = lower of the performance and the structural limit. EOTI, F and S and all chart data are entered by hand or stay blank. Kept in f.lcard.
function a3LData(f) {
  const x = lkState(f), c = f.lcard || {}, a = tkAirport(f), R = x.res && !x.res.error ? x.res : null, o = f.o, ap = [o.to, ...o.altns, o.from].find(p => p.icao === a.icao), dest = a.icao === o.to.icao, t = v => num(v) ? (num(v) / 1000).toFixed(1) + ' T' : '';
  const ta = ap?.ta || AP[a.icao]?.ta, tl = ap?.tl || (ta === 11000 && /^W[AIR]/.test(a.icao) ? 13000 : 0), auto = { ...cardWx(ap?.metar), tl: tl ? 'FL' + z(Math.round(tl / 100), 3) : '', min: f.ld.min || '' }, dp = (ap?.metar || '').match(/\s(M?\d\d)\/(M?\d\d)(?=\s|$)/), n = s => +s.replace('M', '-'), lw = R ? R.in.lw : lkLw(f), el = R ? R.in.elev : a.elev, alt = o.altns[0];
  return {
    ac: f.type === 'A345' ? 'A340' : 'A330', auto, R, plan: lkLw(f), dest: a.icao, alt: dest && alt?.icao || '', fuel: dest && alt ? t(fuelOf(f).min) : '', info: c.info, rwy: x.rwy, wind: x.ws === undefined ? '' : x.ws ? `${z(x.wd, 3)}/${z(x.ws, 2)}${x.wg ? 'G' + x.wg : ''}` : 'CALM', vis: c.vis || auto.vis, cloud: c.cloud || auto.cloud,
    temp: x.oat === undefined ? '' : x.oat + (dp && n(dp[1]) === num(x.oat) ? '/' + n(dp[2]) : ''), qnh: x.qnh ? `${Math.floor(x.qnh)}/${cardQfe(x.qnh, a.elev)}` : '', tl: c.tl || auto.tl, mt: c.mt, min: c.min || auto.min,
    rlw: R ? t(R.mlw ? Math.min(R.mlw, typeOf(f).mlw) : '') : '', alw: t(lw), conf: R?.conf || '', fld: R ? n0(R.fld) + ' M' : '', eoti: c.eoti, miss: c.miss, grad: R ? lkMin(x).toFixed(1) : '', thr: R ? n0(el + 1500) : '', acc: R ? n0(el + 1000) : '',
    cor: R ? R.cor ?? (R.vls ? R.vapp - R.vls : '') : '', vls: R?.vls || '', vapp: R?.vapp, o: R ? A330.greenDot(lw, f.type) : '', rem: c.rem
  };
}
function a3LSvg(d) {
  const top = 84, H = 40, X = [0, 250, 402, 560, 664, 780], Y = r => top + r * H, W = X[5], box = (a, b, r, n = 1) => `<rect x="${X[a]}" y="${Y(r)}" width="${X[b] - X[a]}" height="${n * H}"/>`, lab = (s, x, r) => `<text x="${x}" y="${Y(r) + 27}">${s}</text>`;
  const val = (s, x, w, r, size = 24, y = 28) => { s = String(s ?? ''); return s ? `<text class="v" x="${x + w / 2}" y="${Y(r) + y}" font-size="${Math.min(size, w / (s.length * 0.62)).toFixed(1)}">${esc(s)}</text>` : ''; };
  const left = (s, v, r, at) => box(0, 1, r) + lab(s, 8, r) + val(v, at, 244 - at, r), mid = (s, v, r) => box(1, 2, r) + lab(s, 258, r) + box(2, 3, r) + val(v, 404, 154, r), spd = (s, v, r) => box(3, 4, r) + lab(s, 568, r) + box(4, 5, r) + val(v, 666, 112, r);
  const wrap = (s, x, y, c, n, st, size) => { const o = String(s || '').split('\n').flatMap(p => p.match(new RegExp(`.{1,${c}}(?:\\s|$)|.{1,${c}}`, 'g')) || ['']); if (o.length > n) { o.length = n; o[n - 1] = o[n - 1].slice(0, c - 2) + ' …'; } return o.map((q, i) => `<text class="p" x="${x}" y="${y + i * st}" font-size="${size}" style="font-size:${size}px">${esc(q.trim())}</text>`).join(''); };
  const on = (k, v, s) => `<tspan class="${v === k ? 'on' : ''}">${s}</tspan>`, min = (k, s, i) => `<text class="ch3" x="8" y="${Y(9) + 28 + i * 31}">${on(k, d.mt, s)}</text>`, E = Y(11.5);
  return `<svg class="tdc a3" viewBox="-18 0 816 ${E + 18}" role="group" aria-label="${d.ac} Landing Data card"><rect class="pg" x="-17" y="1" width="814" height="${E + 16}"/>
<svg x="4" y="24" width="112" height="42" viewBox="0 2860 6700 2490">${LOGO().replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg><text class="h" x="390" y="57" text-anchor="middle">${d.ac} LANDING DATA</text>
${left('DEST', d.dest, 0, 70)}${box(1, 3, 0)}${lab('ALTN', 258, 0)}${val(d.alt, 330, 220, 0)}${box(3, 5, 0)}${lab('FUEL', 568, 0)}${val(d.fuel, 630, 146, 0)}
${left('ATIS CODE', d.info, 1, 112)}${left('RWY', d.rwy, 2, 60)}${left('WIND', d.wind, 3, 68)}${left('VIS/RVR', d.vis, 4, 92)}${left('CLOUD', d.cloud, 5, 84)}${left('TEMP', d.temp, 6, 70)}${left('QNH/QFE', d.qnh, 7, 100)}${left('TRANS LVL', d.tl, 8, 112)}
${box(0, 1, 9, 2.5)}<rect x="0" y="${Y(9)}" width="100" height="${2.5 * H}"/>${min('MDA', 'MDA', 0)}${min('DA', 'DA(H)', 1)}${min('RA', 'RA', 2)}${val(d.min, 104, 142, 9, 32, 61)}
${mid('RLW', d.rlw, 1)}${mid('ALW', d.alw, 2)}${mid('LDG CONF', d.conf, 3)}${mid('FLD', d.fld, 4)}${box(1, 2, 5)}<text class="ch3" x="258" y="${Y(5) + 27}">EOTI: ${on('Y', d.eoti, 'Y')} / ${on('N', d.eoti, 'N')}</text>${box(2, 3, 5)}<path d="M478 ${Y(5)}V${Y(6)}"/>
${box(1, 3, 6, 2)}${lab('GA PROC:', 258, 6)}${wrap(d.miss, 258, Y(6) + 44, 32, 3, 16, 15)}${box(1, 3, 8)}${lab('GA GRAD:', 258, 8)}<path d="M360 ${Y(8) + 32}H466"/>${val(d.grad, 360, 106, 8)}${lab('%', 472, 8)}
${box(1, 3, 9, 2.5)}<text class="m" x="405" y="${Y(9) + 27}">THR RED / E.O ACC</text><path d="M270 ${Y(9) + 84}H392M414 ${Y(9) + 84}H540"/>${val(d.thr, 270, 122, 9, 26, 78)}<text class="m" x="403" y="${Y(9) + 80}">/</text>${val(d.acc, 414, 126, 9, 26, 78)}
${box(3, 5, 1)}<text class="m" x="670" y="${Y(1) + 27}">SPEED</text>${spd('CORR', d.cor === '' ? '' : '+' + d.cor, 2)}${spd('VLS', d.vls, 3)}${spd('VAPP', d.vapp, 4)}${spd('F', '', 5)}${spd('S', '', 6)}${spd('O', d.o, 7)}
${box(3, 5, 8, 3.5)}${lab('REMARKS', 568, 8)}${wrap(d.rem, 570, Y(8) + 54, 18, 4, 23, 18)}
<rect class="fr" x="0" y="${Y(0)}" width="${W}" height="${E - top}"/></svg>`;
}
const a3LNote = d => !d.R ? '<div class="note">RLW, LDG CONF, FLD and speeds are empty until you press COMPUTE.</div>' : Math.abs(d.R.in.lw - d.plan) > 1000 ? `<div class="note x">The landing was computed for ${n0(d.R.in.lw)} kg, but the planned landing weight is ${n0(d.plan)} kg. Select MODIFY and compute again.</div>` : '';
const a3Wrap = (f, draw, title, act, more = '') => { const inner = tkPage(f), at = $('.tka')?.scrollTop, d = draw.data(f); if (at) queueMicrotask(() => { const e = $('.tka'); if (e) e.scrollTop = at; }); return `<div class="tka">${inner}<aside class="tkcard" aria-label="Data card"><div class="tdb"><h2>${title}</h2><div id="tdc">${draw.svg(d)}</div></div><div class="row"><button class="btn s" data-a="${act}" ${f.closed ? 'disabled' : ''}>Edit ATIS and ${more ? 'remarks' : 'chart data'}</button>${more}</div><div id="tdn">${draw.note(d)}</div></aside></div>`; };
const A3L = { data: a3LData, svg: a3LSvg, note: a3LNote }, A3T = { data: a3Data, svg: a3Svg, note: a3Note };
const a3Page = f => a3Wrap(f, A3T, 'TAKEOFF DATA CARD', 'a3Edit', '<button class="btn s" data-a="opEo">Engine-out procedure</button>'), a3LPage = f => a3Wrap(f, A3L, 'LANDING DATA CARD', 'a3LEdit');
act.a3LEdit = () => {
  const f = F(), a = a3LData(f).auto, c = f.lcard || {}, q = (l, n, m, p = '') => field(l, n, c[n], `autocomplete="off" maxlength="${m}" placeholder="${esc(p)}"`), pickL = (l, n, o) => `<label class="f">${l}<select name="${n}">${options(o, c[n] || '')}</select></label>`;
  dialog('ATIS and chart data', `<p class="mu sm">Leave a field empty to use the automatic value shown in grey.</p><div class="form">${q('ATIS code and time', 'info', 10, 'Q 04:00')}${q('Visibility or RVR', 'vis', 12, a.vis)}${q('Cloud', 'cloud', 22, a.cloud)}${q('Transition level', 'tl', 8, a.tl)}${pickL('Type of minimum', 'mt', [['', '–'], ['MDA', 'MDA'], ['DA', 'DA(H)'], ['RA', 'RA']])}${q('Minimum (ft)', 'min', 12, a.min)}${pickL('EOTI', 'eoti', [['', '–'], ['Y', 'Yes'], ['N', 'No']])}</div><label class="f">Go-around procedure<textarea name="miss" rows="3" maxlength="96">${esc(c.miss || '')}</textarea></label><label class="f">Remarks<textarea name="rem" rows="3" maxlength="72" placeholder="Stand, STAR, approach">${esc(c.rem || '')}</textarea></label>`,
    [['Cancel'], ['Save', 'p', v => { for (const n in v) v[n] = v[n].toUpperCase(); f.lcard = { ...f.lcard, ...v }; }]]);
};
document.addEventListener('change', ev => { if (ev.target.closest?.('.tka') && $('#tdc .a3')) setTimeout(() => { const f = F(); if (f && isA330(f) && $('#tdc .a3')) { const k = location.hash.startsWith('#landing') ? A3L : A3T, d = k.data(f); $('#tdc').innerHTML = k.svg(d); $('#tdn').innerHTML = k.note(d); } }); }); // the approach minimum is typed on the page itself
const landingRest3 = PAGES.landing;
PAGES.landing = f => isA330(f) ? a3LPage(f) : landingRest3(f);
