// Take-off Data Card of the B737-800 and B737-8, filled from the flight plan, load sheet, METAR and the Boeing OPT page.
// What the EFB cannot know (ATIS letter, MSA, clearance) is entered by hand and kept in f.card. An empty entry goes back to the automatic value.
'use strict';
function cardWx(metar) { // visibility and the two lowest cloud layers, always with CB or TCU
  const met = (metar || '').split(/\s(?:TEMPO|BECMG|NOSIG|RMK)\b/)[0], cav = /\bCAVOK\b/.test(met), vm = met.match(/\s(\d{4})(?:NDV)?(?=\s)/), vs = met.match(/\s((?:\d+ )?\d+(?:\/\d+)?)SM\b/), cl = met.match(/\b(?:FEW|SCT|BKN|OVC|VV)\d{3}(?:CB|TCU)?/g) || [], cb = cl.find(k => /CB|TCU/.test(k)), low = cl.slice(0, 2);
  if (cb && !low.includes(cb)) low[low.length - 1] = cb;
  return { vis: cav ? 'CAVOK' : vm ? vm[1] === '9999' ? '10 KM' : +vm[1] + ' M' : vs ? vs[1] + ' SM' : '', cloud: cav ? 'CAVOK' : low.join(' ') || (met.match(/\b(NSC|SKC|NCD|CLR)\b/) || [''])[0] };
}
const cardQfe = (q, elev) => q ? String(Math.floor(q * (1 - 0.0065 * elev * 0.3048 / 288.15) ** 5.2559)) : '';
function cardData(f) {
  const x = opState(f), c = f.card || {}, l = load(f), a = tkAirport(f), R = x.res && !x.res.error && x.res.in.w && opMine(f, x.res) ? x.res : null, t = f.to;
  const hand = t.v1 && !x.sent && (!R || num(t.hand) > num(R.at)), wx = cardWx(a.icao === f.o.from.icao ? f.o.from.metar : '');
  const auto = { ...wx, ta: f.o.from.icao === a.icao && f.o.from.ta || AP[a.icao]?.ta || '' };
  const cg = cgOf(f), pax = l.pax, mora = f.o.wps.find(w => w.mora)?.mora, kg = v => num(v) ? n0(v) : '', n1 = v => num(v) ? num(v).toFixed(1) : '';
  const red = hand ? num(t.flex) : R?.atm, rwy = hand ? t.rwy : R ? R.in.rwy : x.rwy, sh = R && !hand ? R.in.shift : num(x.shift);
  return {
    auto, R, hand, oth: opMine(f, x.res) ? '' : x.res.in.reg, tow: hand || !R ? l.tow : R.in.w, ls: l.tow, reg: f.reg, pob: pax ? pax + crewNo(f) : '', date: dmy(f.std), flt: f.callsign || f.no, apt: `${a.icao} / ${Math.round(a.elev)}`, info: c.info, rwy: (rwy || '') + (sh ? ' ' + ixOf(f, rwy, sh) : ''),
    wind: x.ws === undefined ? '' : x.ws ? `${z(x.wd, 3)}/${z(x.ws, 2)}${x.wg ? 'G' + x.wg : ''}` : 'CALM', vis: c.vis || auto.vis, cloud: c.cloud || auto.cloud, oat: x.oat === undefined ? '' : x.oat + ' °C', qnh: x.qnh ? String(Math.floor(x.qnh)) : '', qfe: cardQfe(x.qnh, a.elev),
    ta: c.ta || (auto.ta ? n0(auto.ta) : ''), msa: c.msa, mora: mora ? n0(mora) : '', n1: hand ? red ? '' : n1(t.n1) : n1(R?.n1), at: red ? red + ' °C' : '', n1r: red ? n1(hand ? t.n1 : R.n1r) : '', lim: kg(hand ? t.rtow : R?.lim), v1: hand ? t.v1 : R?.v1, vr: hand ? t.vr : R?.vr, v2: hand ? t.v2 : R?.v2,
    flap: hand ? t.flap : R ? R.in.flap : x.flap, cg: cg ? cg.toFixed(1) : '', trim: trimOf(f), clr: c.clr, acc: '800 AGL', eo: t.eo || ''
  };
}
function cardKit(k) {
  const Y = v => +(v * k).toFixed(1);
  // value centred on its line, made smaller when it is too long
  const val = (s, x, y, w, size = 23) => { s = String(s ?? ''); const q = Math.min(size, w / Math.max(1, s.length * 0.67)); return s ? `<text class="v" x="${x}" y="${Y(y)}" font-size="${q.toFixed(1)}">${esc(s)}</text>` : ''; };
  const lab = (s, x, y, c = '') => `<text class="${c}" x="${x}" y="${Y(y)}">${s}</text>`, ln = (a, b, y) => `<path d="M${a} ${Y(y)}H${b}"/>`, on = (s, x, y, a, b, v) => lab(s, x, y) + ln(a, b, y + 4) + val(v, (a + b) / 2, y - 1, b - a - 4);
  return { Y, val, lab, ln, on };
}
function cardSvg(d, k = 1) { // k stretches the rows, not the letters
  const { Y, val, lab, ln, on } = cardKit(k);
  const rows = []; for (const p of d.eo.split('\n')) { let r = ''; for (const w of p.split(/\s+/)) { if ((r + ' ' + w).length > 84) { rows.push(r); r = w; } else r = r ? r + ' ' + w : w; } rows.push(r); } const most = Math.floor((103 * k - 26) / 18); if (rows.length > most) { rows.length = most; rows[most - 1] = rows[most - 1].slice(0, 80) + ' …'; }
  return `<svg class="tdc" viewBox="0 0 890 ${Y(984)}" role="group" aria-label="Take-off Data Card">
<rect class="pg" x="1" y="1" width="888" height="${Y(984) - 2}"/><text class="h" x="16" y="${Y(42)}">B737 / ${esc(d.reg)}</text><svg x="397" y="${Y(48) - 19}" width="102" height="38" viewBox="0 2860 6700 2490">${LOGO().replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>
<rect x="683" y="${Y(12)}" width="197" height="${Y(48)}"/>${lab('POB', 690, 44)}${val(d.pob, 805, 45, 120, 27)}
${on('DATE', 16, 86, 72, 180, d.date)}${on('FLT NO.', 16, 130, 95, 200, d.flt)}
${on('A/PORT / ELEV', 16, 198, 160, 318, d.apt)}${on('INFO', 332, 198, 382, 480, d.info)}${on('RWY', 494, 198, 542, 660, d.rwy)}${on('WIND', 674, 198, 732, 874, d.wind)}
${on('VIS', 16, 266, 54, 160, d.vis)}${on('CLOUD', 174, 266, 246, 440, d.cloud)}${on('OAT', 454, 266, 502, 596, d.oat)}${on('QNH/QFE', 610, 266, 706, 782, d.qnh)}${lab('/', 784, 266)}${ln(792, 874, 270)}${val(d.qfe, 833, 265, 78)}
${on('TRANS ALT', 16, 334, 124, 262, d.ta)}${on('MSA / GRID MORA', 372, 334, 542, 640, d.msa)}${lab('/', 643, 334)}${ln(652, 752, 338)}${val(d.mora, 702, 333, 96)}
<path class="t" d="M26 ${Y(355)}H857V${Y(497)}H579V${Y(821)}H306V${Y(497)}H26Z"/>
${lab('N1', 66, 428, 'l')}${ln(98, 234, 431)}${val(d.n1, 166, 426, 130, 28)}${lab('%', 236, 428, 'l')}${lab('MAX &amp; GA', 166, 454, 'm')}
<rect x="363" y="${Y(373)}" width="157" height="${Y(72)}"/>${val(d.at, 441, 420, 145, 32)}${lab('ASS. TEMP', 441, 474, 'm')}
${lab('N1', 612, 428, 'l')}${ln(645, 781, 431)}${val(d.n1r, 713, 426, 130, 28)}${lab('%', 783, 428, 'l')}${lab('REDUCED', 713, 454, 'm')}
${ln(328, 557, 559)}${val(d.lim, 442, 553, 200, 28)}${lab('LIMIT WEIGHT', 442, 580, 'm')}
${[['1', d.v1, 650], ['R', d.vr, 727], ['2', d.v2, 804]].map(([n, v, y]) => `<text class="l" x="330" y="${Y(y)}">V<tspan font-size="19">${n}</tspan></text>${ln(362, 530, y + 3)}${val(v, 446, y - 3, 160, 34)}`).join('')}${lab('*', 536, 650, 'l')}
${ln(90, 248, 596)}${val(d.flap, 169, 590, 150, 28)}${lab('FLAPS', 169, 618, 'm')}
${ln(40, 288, 733)}${val(d.cg, 92, 727, 80, 26)}${lab('% /', 138, 726)}${val(d.trim, 206, 727, 70, 26)}${lab('unit', 252, 726)}${lab('STAB TRIM', 164, 755, 'm')}
${ln(40, 288, 836)}${val(d.tow ? n0(d.tow) : '', 164, 830, 230, 28)}${lab('TOW', 164, 858, 'm')}
${ln(604, 852, 733)}${val(d.clr, 728, 727, 240, 24)}${lab('CLEARANCE', 728, 755, 'm')}
${ln(604, 852, 836)}${val(d.acc, 728, 830, 240, 28)}${lab('ACCEL ALT', 728, 858, 'm')}
${lab('*Minimum wet V1 must not be less than Vmcg', 442, 856, 'm n')}
<g data-a="opEo" class="eo"><rect class="w" x="11" y="${Y(870)}" width="869" height="${Y(103)}"/><text class="m b" x="445" y="${Y(870) + 21}">ENG FAILURE PROCEDURE</text>${rows.map((r, i) => `<text class="p" x="24" y="${Y(870) + 41 + i * 18}">${esc(r)}</text>`).join('')}</g></svg>`;
}
const cardOth = d => `<div class="note">This card is for ${esc(d.reg)}, the aircraft of your flight. The calculation is for ${esc(d.oth)}, so N1, weights and speeds stay empty.</div>`;
const cardNote = d => d.oth && !d.hand ? cardOth(d) : !d.R && !d.hand ? '<div class="note">N1, limit weight and speeds are empty. Enter a take-off weight in Boeing OPT and press Calculate.</div>' : d.R && !d.hand && Math.abs(d.R.in.w - d.ls) > 500 ? `<div class="note x">Boeing OPT was calculated for ${n0(d.R.in.w)} kg, but the load sheet gives ${n0(d.ls)} kg. Calculate again.</div>` : '';
const cardPage = f => { const d = cardData(f); return `<div class="tdw"><div class="tdb"><h2>TAKEOFF DATA CARD</h2><div id="tdc">${cardSvg(d)}</div></div><div class="row"><button class="btn s" data-a="cardEdit" ${f.closed ? 'disabled' : ''}>Edit ATIS and chart data</button><button class="btn s" data-a="opEo">Engine failure procedure</button></div><div id="tdn">${cardNote(d)}</div></div>`; };
const cardNow = () => isB777(F()) ? page === 'landing' ? { data: l7Data, svg: c7Land, note: l7Note } : { data: c7Data, svg: c7Take, note: c7Note } : page === 'landing' ? { data: ldCard, svg: ldSvg, note: ldNote } : { data: cardData, svg: cardSvg, note: cardNote };
const cardDraw = f => { const n = cardNow(), d = n.data(f); $('#tdc').innerHTML = n.svg(d); return n.note(d); };
function cardSync(f) { if (!$('#tdc')) return; $('#tdn').innerHTML = cardDraw(f); }
act.cardEdit = () => {
  const f = F(), d = cardData(f), c = f.card || {}, a = d.auto, k = 'autocomplete="off" ';
  dialog('ATIS and chart data', `<p class="mu sm">Leave a field empty to use the automatic value shown in grey.</p><div class="form">${field('ATIS information', 'info', c.info, k + 'maxlength="8"')}${field('Visibility', 'vis', c.vis, `${k}maxlength="12" placeholder="${esc(a.vis)}"`)}${field('Cloud', 'cloud', c.cloud, `${k}maxlength="22" placeholder="${esc(a.cloud)}"`)}${field('Transition altitude (ft)', 'ta', c.ta, `${k}maxlength="8" placeholder="${esc(a.ta)}"`)}${field('MSA (ft)', 'msa', c.msa, k + 'maxlength="8"')}${field('Clearance', 'clr', c.clr, k + 'maxlength="30"')}</div>`,
    [['Cancel'], ['Save', 'p', v => { for (const q in v) v[q] = v[q].toUpperCase(); f.card = v; }]]);
};
