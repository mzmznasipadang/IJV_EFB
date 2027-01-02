// Hold items against the flight plan: does the OFP keep the limits of the MEL items on the Hold Item List (HIL)?
// The limits are read from the conditions of the MEL lists; the ones that stand in the operational procedure only are in HILX.
// Result: bad = the OFP breaks a limit (no acceptance; change the aircraft or revise the OFP), warn = the crew has to check it.
'use strict';
// fl = highest level, lw = highest landing weight (kg), pct / kgh / kg = extra fuel, tank = [kg at take-off, kg at landing] in one main tank, main = main tank capacity (kg), notFrom = no departure from
const HILX = {
  B738: { '21-02': { fl: 250 }, '22-11': { fl: 280 }, '36-03-02A': { fl: 250 }, '36-05-02': { fl: 250 }, '36-08': { fl: 250 }, '24-01-02': { kgh: 50 }, '30-03-03B': { pct: 1.3 }, '28-01-03-01': { tank: [3402, 1134] }, '28-01-03-02': { tank: [2177, 817] }, '34-25': { notFrom: ['WIII', 'WADD'] } },
  B38M: { '21-51-01A': { pct: 0.4 }, '21-51-02': { pct: 0.4 }, '21-51-07': { pct: 0.4 }, '21-51-09': { pct: 0.2 }, '22-11-11': { notFrom: ['WIII', 'WADD'] }, '24-11-01': { pct: 0.9, kgh: 45 }, '26-18-01B': { kg: 730 }, '26-23-01': { noCargo: true }, '27-51-01': { lw: 62000 }, '28-22-01 AFT': { tank: [3402, 1134] }, '28-22-01 FWD': { tank: [2177, 817] }, '28-22-04B': { tank: [2177, 817] }, '32-32-02': { kg: 90 }, '32-41-02': { kg: 90 }, '36-11-05B': { fl: 170 }, '36-12-01-01': { pct: 0.5 }, '49-15-01A': { pct: 1.2 }, '49-15-01C': { pct: 1.2 }, '75-23-02': { pct: 1.1 }, '75-24-01-01': { pct: 1.8 } },
  A330: { '24-22-01A': { kgh: 65 }, '28-21-01A': { kg: 2000, pct: 1 }, '28-21-01B': { kg: 2000, pct: 1 }, '28-07-02-05A': { pct: 1 }, '28-07-02-08A': { pct: 1 }, '28-26-02E': { pct: 1 }, '30-11-01B': { pct: 5.5 }, '30-21-01B': { pct: 0.5 }, '73-20-04A': { pct: 1 } },
  A345: { '21-31-02A': { fl: 100 }, '21-52-01C': { fl: 100 }, '26-23-01B': { noCargo: true }, '28-27-01A': { pct: 1 }, '28-42-01D': { pct: 1 }, '30-11-01B': { pct: 5 }, '30-21-01B': { pct: 0.5 } },
  A320: { '24-22-01A': { kgh: 50 }, '26-23-01A': { noCargo: true }, '30-11-01A': { pct: 2.5 }, '30-21-01B': { pct: 2.5 }, '33-40-04A': { pct: 1 } },
  B77W: { '21-25-01-01': { pct: 0.7 }, '21-52-05A': { pct: 0.7 }, '24-11-01': { pct: 2.5, kgh: 90 }, '24-31-01A': { pct: 2.5, kgh: 90 }, '24-31-02A': { pct: 2.5, kgh: 90 }, '26-23-01-01': { noCargo: true }, '28-22-02B': { main: 62600 }, '28-22-04': { kg: 1225 }, '32-44-02': { kg: 860 }, '32-72-01-02': { pct: 1 }, '34-16-01': { notFrom: ['WIII'] }, '35-21-01': { fl: 250 }, '49-15-01A': { pct: 2.5 }, '73-21-01': { kg: 125 } }
};
const hilX = p => (HILX[/^A33/.test(p.type) ? 'A330' : p.type] || {})[p.mel] || {};
// Elevation of the sun in degrees (low precision, better than 0.1)
function sunEl(ms, lat, lon) {
  const d = ms / 864e5 - 10957.5, g = rad(357.529 + 0.98560028 * d), L = rad(280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)), e = rad(23.439);
  const ra = deg(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))), dec = Math.asin(Math.sin(e) * Math.sin(L)), h = rad((18.697374558 + 24.06570982441908 * d) % 24 * 15 + lon - ra);
  return deg(Math.asin(Math.sin(rad(lat)) * Math.sin(dec) + Math.cos(rad(lat)) * Math.cos(dec) * Math.cos(h)));
}
const hilTrack = f => { const o = f.o, t0 = f.std + (o.taxi || 0) * 1000; return [{ ...o.from, t: f.std }, ...o.wps.map(w => ({ lat: w.lat, lon: w.lon, t: t0 + w.ttot * 1000 })), { ...o.to, t: f.sta }].filter(p => p.lat || p.lon); };
const hilFl = o => Math.max(o.fl || 0, ...o.wps.map(w => w.fl || 0), ...flSteps(o).map(s => s[1]));
const nearAp = p => Math.min(...AIRPORTS.map(a => gc(p, a).d)); // NM to the closest aerodrome of the EFB
const hilFar = o => { let m = 0; for (let i = 0; i < o.wps.length; i++) { const a = i ? o.wps[i - 1] : o.from, b = o.wps[i], n = Math.max(1, Math.ceil(gc(a, b).d / 60)); for (let k = 1; k <= n; k++) m = Math.max(m, nearAp(mid(a, b, k / n))); } return m; };
// Cold and wet weather in the reports of the plan
const wxAll = f => [f.o.from, f.o.to, ...f.o.altns].map(a => ({ icao: a.icao, m: a.metar || '', t: [a.metar, a.taf].filter(Boolean).join(' ') }));
const wxT = m => { const x = m.match(/\s(M?\d\d)\/(?:M?\d\d)?(?=\s|$)/); return x ? +x[1].replace('M', '-') : null; };
const wxIce = a => /(?:^|\s)[+-]?(?:VC)?(?:(?:SH|TS|BL|DR)?(?:SN|PL|SG|GS)|FZ(?:RA|DZ|FG))\w*(?=\s|$)/.test(a.t) || wxT(a.m) != null && wxT(a.m) <= 10 && wxWet(a);
const wxWet = a => /(?:^|\s)[+-]?(?:VC)?(?:MI|BC|PR|SH|TS|FZ|BL)?(?:RA|DZ|SN|PL|SG|GS|GR|FG|BR)\w*(?=\s|$)/.test(a.t);
const wxLow = a => { const c = [...a.t.matchAll(/\b(?:BKN|OVC|VV)(\d{3})/g)].map(m => +m[1] * 100), v = [...a.t.matchAll(/(?:^|\s)(\d{4})(?:NDV)?(?=\s|$)/g)].map(m => +m[1]); return { c: Math.min(99999, ...c), v: Math.min(9999, ...v) }; };

// l: items to check (default: the HIL of the aircraft). Each result: k (bad/warn), p (item), t (text for the crew), ask (line for the dispatcher)
function hilCheck(f, reg = f.reg, l = amlPages(reg, 'hil')) {
  const o = f.o, out = [], fl = hilFl(o), et = etpOnly(f) ? null : etopsOf(f), rule = etopsOn(f) ? num(et?.rule) || num(fplEtops(o.fpl)) || 180 : 0, wx = wxAll(f), noWx = !o.from.metar && !o.to.metar && !o.from.taf && !o.to.taf, pax = Math.max(o.pax || 0, num(f.ls.adl) + num(f.ls.chd)), trk = hilTrack(f), ends = wx.slice(0, 2); let far = null;
  const dark = lim => trk.find(p => sunEl(p.t, p.lat, p.lon) < lim), names = a => a.map(x => x.icao).join(', ');
  for (const p of l) {
    const c = p.cond || '', op = melOp(p.type, p.mel), x = hilX(p), add = (k, t, ask = '') => out.push({ k, p, t, ask });
    // level
    const m = c.match(/Maximum level FL(\d+)/), a = c.match(/Maximum altitude (\d\d) ?(\d)00 ft/), lim = Math.min(m ? +m[1] : 999, a ? +(a[1] + a[2]) : 999, x.fl || 999, /No RVSM airspace/.test(c) ? 280 : 999);
    if (fl > lim) add('bad', `Maximum level FL${lim}${lim === 280 ? ' (no RVSM airspace)' : ''}. The OFP plans FL${z(fl, 3)}.`, `MAXIMUM CRUISE LEVEL FL${lim}`);
    // ETOPS and distance from a suitable aerodrome; the 737 never flies under ETOPS here
    if (!etpOnly(f)) {
      const e = /No ETOPS\./.test(c) ? 60 : +(c.match(/No ETOPS beyond (\d+)/) || c.match(/ETOPS (\d+) minutes at most/) || c.match(/Max (\d+) min from/) || [])[1] || 0;
      if (e && rule > e) add('bad', `${e === 60 ? 'No ETOPS' : `ETOPS ${e} minutes at most`}. The OFP is planned with ETOPS ${rule}.`, e === 60 ? 'NO ETOPS, ROUTE WITHIN 60 MINUTES OF AN ADEQUATE AERODROME' : `ETOPS ${e} MINUTES AT MOST`);
      else if (e && !rule && (et || o.etops === undefined || o.etops === 1) && (far ??= hilFar(o)) > e * 7) add('warn', `${e === 60 ? 'No ETOPS' : `At most ${e} minutes from a suitable aerodrome`}. The plan does not give the ETOPS time, and the route goes far from the aerodromes known to the EFB.`);
      if (/No ETOPS that needs/.test(c) && (rule || et)) add('warn', 'Not for an ETOPS diversion that needs this aid. Check the enroute alternates.');
    }
    const sea = /180 NM from the shore/.test(c) ? 180 : /or 400 NM from land/.test(c) ? 400 : 0; if (sea && (far ??= hilFar(o)) > sea) add('warn', `Not farther than ${sea} NM from land. The route goes ${n0(far)} NM from the closest aerodrome.`, `ROUTE WITHIN ${sea} NM OF LAND`);
    // daylight
    const day = /sunset to sunrise/.test(c) ? -0.83 : /Daylight|No night operations/.test(c) ? -6 : null, dk = day != null && dark(day); if (dk) add('bad', `Daylight only. The flight is in darkness at ${hm(dk.t)} UTC.`, 'DEPARTURE AND ARRIVAL IN DAYLIGHT');
    // weather of the plan
    if (/known or forecast icing|moisture or icing/.test(c)) { const b = wx.filter(wxIce); if (b.length) add('bad', `No known or forecast icing. The reports show icing conditions at ${names(b)}.`, 'ROUTE AND ALTERNATES WITHOUT ICING CONDITIONS'); else add('warn', `No known or forecast icing. ${noWx ? 'The plan has no weather.' : 'No icing in the reports of the aerodromes.'} Check SIGWX and SIGMET for the route.`); }
    if (/VMC|visible moisture/.test(c)) { const b = ends.filter(q => q.t && (wxWet(q) || wxLow(q).v < 5000 || wxLow(q).c < 1500)); if (b.length) add('bad', `No visible moisture${/VMC/.test(c) ? ', VMC only' : ''}. The reports do not allow it at ${names(b)}.`, 'DEPARTURE TIME WITH VMC AND NO PRECIPITATION'); else add('warn', 'No flight in cloud or precipitation. Check the weather of the whole route.'); }
    if (/known or forecast windshear/.test(c)) { const b = ends.filter(q => /\b(WS|LLWS|WS\d{3})\b|\bWS\d/.test(q.t)), ts = ends.filter(q => /\bTS|\bCB\b|\+?TSRA/.test(q.t)); if (b.length) add('bad', `No known or forecast windshear. It is reported at ${names(b)}.`, 'DEPARTURE TIME WITHOUT WINDSHEAR'); else if (ts.length || noWx) add('warn', noWx ? 'No known or forecast windshear. The plan has no weather.' : `Thunderstorms at ${names(ts)}: windshear is possible.`); }
    if (/OAT below 38/.test(c) && ends.some(q => wxT(q.m) >= 38)) add('bad', 'OAT must be below 38 °C.', 'DEPARTURE AND ARRIVAL WITH OAT BELOW 38 C');
    const cat = +(op.match(/CAT ([12]) at most/) || [])[1]; if (cat) { const w = wxLow(wx[1]); if (wx[1].t && (w.v < (cat === 1 ? 550 : 300) || w.c < (cat === 1 ? 200 : 100))) add('warn', `Landing CAT ${cat} at most. The weather of ${o.to.icao} can be below that.`); }
    // load
    const np = /No passengers on board/.test(c) ? 0 : (c.match(/Not more than (\d+) passengers/) || [])[1]; if (np !== undefined && pax > +np) add('bad', `${+np ? `Not more than ${np} passengers` : 'No passengers'}. The flight has ${pax}.`, +np ? `MAXIMUM ${np} PASSENGERS` : 'FERRY FLIGHT WITHOUT PASSENGERS');
    if (x.noCargo && (num(o.cargo) || num(f.ls.cargo) || num(f.ls.bag))) add('bad', 'All lower holds stay empty. The flight has baggage or cargo.', 'NO BAGGAGE AND NO CARGO');
    const tw = +(c.match(/Take-off weight (\d+) t at most/) || [])[1] * 1000; if (tw && load(f).tow > tw) add('bad', `Take-off weight ${n0(tw)} kg at most. Planned: ${n0(load(f).tow)} kg.`, `MAXIMUM TAKE-OFF WEIGHT ${tw} KG`);
    // vPAS: a limit for the named aircraft only, and seats lost by a failed exit
    const tp = c.match(/(PK-PW[^:]*): take-off weight ([\d.]+) t at most( with pair 4 failed)?/), tl = tp && tp[1].includes(reg.slice(-3)) ? Math.round(tp[2] * 1000) : 0; if (tl && load(f).tow > tl) add(tp[3] ? 'warn' : 'bad', `Take-off weight ${n0(tl)} kg at most${tp[3] ? ' when spoilers 4 are failed' : ''}. Planned: ${n0(load(f).tow)} kg.`, `MAXIMUM TAKE-OFF WEIGHT ${tl} KG`);
    const less = +(c.match(/(\d+) passengers fewer than seats/) || [])[1]; if (less && pax > typeOf(f).seats - less) add('bad', `Not more than ${typeOf(f).seats - less} passengers. The flight has ${pax}.`, `MAXIMUM ${typeOf(f).seats - less} PASSENGERS`);
    if (x.lw && load(f).law > x.lw) add('bad', `Landing weight ${n0(x.lw)} kg at most. Planned: ${n0(load(f).law)} kg.`, `MAXIMUM LANDING WEIGHT ${x.lw} KG`);
    if (x.notFrom?.includes(o.from.icao)) add('bad', `No departure from ${o.from.icao}, where it can be repaired.`);
    const mo = c.match(/minimum altitude above 14,000/) && Math.max(0, ...o.wps.map(w => w.mora || 0)); if (mo > 14000) add('bad', `No route with a minimum altitude above 14,000 ft. The highest one is ${n0(mo)} ft.`, 'ROUTE WITH MINIMUM ALTITUDES OF 14000 FT OR LESS');
    if (/AFM gear down limits|Flight with the gear down/.test(c) && !/GEAR ?DOWN/i.test(o.rmk || '')) add('bad', 'The gear stays down for the whole flight. The OFP is not marked as a gear-down plan.', 'GEAR-DOWN PLAN: SPEED, LEVEL AND FUEL WITH GEAR EXTENDED. WRITE GEAR DOWN IN THE DISPATCH REMARKS');
    // fuel
    const u = fuelOf(f); if (x.tank) { if (u.tkof / 2 < x.tank[0] || u.land / 2 < x.tank[1]) add('bad', `That main tank needs ${n0(x.tank[0])} kg at take-off and ${n0(x.tank[1])} kg at landing. Planned about ${n0(u.tkof / 2)} and ${n0(u.land / 2)} kg.`, `TAKE-OFF FUEL ${2 * x.tank[0]} KG AND LANDING FUEL ${2 * x.tank[1]} KG OR MORE`); }
    if (x.main && u.tkof > x.main) add('bad', `Fuel of the centre tank cannot be used. The main tanks hold about ${n0(x.main)} kg, the take-off fuel is ${n0(u.tkof)} kg.`, `MAIN TANK FUEL ONLY, ABOUT ${x.main} KG`);
    const n = Math.round(((x.pct || 0) / 100 * o.f.trip + (x.kgh || 0) * o.ete / 3600 + (x.kg || 0)) / 10) * 10, have = Math.max(0, picExtra(f)) + (o.f.disc || 0) + (o.f.tank || 0); if (n && have < n) add('warn', `Needs about ${n0(n)} kg more fuel. The plan has ${n0(have)} kg of discretionary fuel.`, `${n} KG EXTRA FUEL`);
  }
  return out.sort((a, b) => (a.k === 'bad' ? 0 : 1) - (b.k === 'bad' ? 0 : 1));
}
const hilRef = p => p.mel || 'ATA ' + p.ata;
// Line of the flight acceptance
function hilRow(f) {
  const n = amlPages(f.reg, 'hil').length; if (!n) return []; const r = hilCheck(f), b = r.filter(x => x.k === 'bad');
  return [[b.length ? 'bad' : r.length ? 'warn' : 'ok', 'Hold items and OFP', b.length ? `The OFP breaks ${b.length} limit${b.length > 1 ? 's' : ''}: ${b.map(x => hilRef(x.p)).join(', ')}` : r.length ? `${r.length} point${r.length > 1 ? 's' : ''} to check` : 'The OFP keeps the limits', 'techlog', 'overview']];
}
const hilLine = r => `<div class="chk" style="align-items:flex-start"><i class="dot ${r.k}" style="margin-top:6px"></i><div style="flex:1"><b>${esc(hilRef(r.p))}</b> ${esc(r.p.eq || r.p.text)}<div class="sm ${r.k === 'bad' ? 'bad' : 'mu'}">${esc(r.t)}</div></div></div>`;
// Card on the AML page, before the flight only
function hilCard(f) {
  if (!amlPreOk(f)) return ''; const st = acStatus(f.reg), hil = amlPages(f.reg, 'hil'), r = hilCheck(f), bad = r.some(x => x.k === 'bad'), ask = r.some(x => x.ask), v = f.rev; if (st.k !== 'bad' && !hil.length) return '';
  const note = v && ask ? v.gen === f.o.gen ? `<p class="sm warn" style="margin:10px 0 0">Revised OFP requested at ${hm(v.at)} UTC. ${f.o.src === 'SimBrief' ? 'The new plan is loaded by itself after it is generated in SimBrief.' : ''}</p>` : '<p class="sm warn" style="margin:10px 0 0">The new OFP still does not keep all limits.</p>' : '';
  return `<div class="card"><h2>Hold items and flight plan</h2>${st.k === 'bad' ? `<div class="chk"><i class="dot bad"></i><div><b>${esc(f.reg)} cannot fly.</b> ${esc(st.t)}.</div></div>` : ''}${r.map(hilLine).join('') || (hil.length ? `<div class="chk"><i class="dot ok"></i><div>The OFP keeps the limits of ${hil.length > 1 ? `all ${hil.length} hold items` : 'the hold item'}.</div></div>` : '')}${note}${st.k === 'bad' || bad || ask ? `<div class="row" style="justify-content:start;margin-top:12px">${st.k === 'bad' || bad ? '<button class="btn p" data-a="acSwap">Change aircraft</button>' : ''}${ask ? '<button class="btn" data-a="ofpAsk">Ask dispatcher to revise the OFP</button>' : ''}</div>` : ''}</div>`;
}

// ---- change of aircraft: same type, serviceable, and its own hold items fit this OFP ----
function acFree(f) {
  const w = load(f); return acDb().filter(a => a.type === f.type && (a.airline || 'GIA') === (isPas(f) ? 'PAS' : 'GIA') && a.reg !== f.reg).map(a => {
    const T = { ...typeBase(f), ...acSpec(a) }, d = num(f.ls.dow) || !a.dow ? 0 : a.dow - w.dow, st = acStatus(a.reg); // each aircraft with its own weights
    return { reg: a.reg, st, n: amlPages(a.reg, 'hil').length, ok: st.k !== 'bad' && w.tow + d <= T.mtow && w.zfw + d <= T.mzfw && w.law + d <= T.mlw && !hilCheck(f, a.reg).some(x => x.k === 'bad') };
  }).filter(a => a.ok).sort((a, b) => a.n - b.n || a.reg.localeCompare(b.reg));
}
// The aircraft is no longer flown on this flight: its items stay on its own list, category A and B go to MCC now
function acLeave(f) {
  if (f.t.out) return; const l = d => d.pages.filter(p => p.fid === f.id && p.pre && !p.wr && p.st === 'hil');
  if (l(amlDb()).length) amlEdit(d => { for (const p of l(d)) { p.fid = ''; amlAct(p, 'FLIGHT MADE WITH ANOTHER AIRCRAFT.', Date.now(), 'AUTO'); if (p.cat === 'A' || p.cat === 'B') { p.st = 'review'; p.rv = Date.now(); amlStep(p, 'review', p.rv); } } }); delete f.aml;
}
function acTo(f, reg) {
  const from = f.reg; if (reg === from) return; acLeave(f); f.swap = { from: f.swap?.from || from, at: Date.now() }; if (f.swap.from === reg) delete f.swap;
  Object.assign(f, { reg, sign: null, rev: null, to: {}, ld: {} }); for (const k of ['tk', 'lk', 'card', 'lcard']) delete f[k]; f.ls.sign = null; ac(reg, f.type); lsSync();
}
act.acSwap = () => {
  const f = F(); if (!amlPreOk(f)) return; const l = acFree(f);
  dialog('Change aircraft', l.length ? `<p class="sm">${esc(f.callsign)} · ${esc(acName(f.type))}. The list shows serviceable aircraft of this type whose hold items fit the flight plan. ${esc(f.reg)} keeps its own hold items.</p>${pick('New aircraft', 'reg', l.map(a => [a.reg, `${a.reg} · ${a.n ? `${a.n} hold item${a.n > 1 ? 's' : ''}` : 'no hold items'}`]))}<p class="sm mu">The EFB does not know where each aircraft is. Load sheet, performance and flight acceptance are done again. Change the registration in your booking and in SimBrief too, so that the OFP fits the aircraft.</p>` : '<p>No serviceable aircraft of this type fits this flight plan.</p>', l.length ? [['Cancel'], ['Change aircraft', 'p', v => { if (!l.some(a => a.reg === v.reg) || acStatus(v.reg).k === 'bad') { toast('This aircraft is not available any more'); return false; } acTo(f, v.reg); toast(`Aircraft changed to ${v.reg}. Accept the flight again.`); }]] : [['Close']]);
};
// Line of the flight acceptance after a change of aircraft
const swapRow = f => f.o.src !== 'Estimate' && f.swap && f.swap.from !== f.reg ? [['warn', 'OFP and aircraft', `The OFP was made for ${f.swap.from}. Generate it again for ${f.reg}.`, 'techlog', 'overview']] : [];

// ---- request to the dispatcher: the OFP is made in SimBrief, so the request lists what to change there ----
function askText(f) {
  const r = hilCheck(f).filter(x => x.ask), by = new Map(); for (const x of r) { if (!by.has(x.ask)) by.set(x.ask, []); by.get(x.ask).push(hilRef(x.p)); }
  return [`${f.callsign} ${dmy(f.std)} ${f.o.from.icao}-${f.o.to.icao} ${f.reg}${f.o.src !== 'Estimate' ? ' EDNO ' + p2(num(f.o.release) || 1) : ''}`, 'REQUEST REVISED OFP DUE TO MEL:', ...[...by].map(([t, m]) => `- ${t} (MEL ${m.join(', ')})`)].join('\n');
}
act.ofpAsk = () => {
  const f = F(); if (!amlPreOk(f)) return; const est = f.o.src === 'Estimate', t = askText(f), lim = +(t.match(/MAXIMUM CRUISE LEVEL FL(\d+)/g) || []).map(x => +x.slice(-3)).sort((a, b) => a - b)[0] || 0, done = () => { f.rev = { at: Date.now(), gen: f.o.gen }; };
  const can = est && lim && FLEET[f.type];
  dialog('Ask dispatcher to revise the OFP', `<label class="f">Request<textarea rows="7" readonly id="rq">${esc(t)}</textarea></label><p class="sm mu">${can ? 'This is an estimated plan of the EFB. It can be calculated again with the lower level. For all other points use SimBrief.' : 'The dispatcher makes the OFP in SimBrief. Generate the plan again with these changes. The EFB loads the new edition by itself and checks it again.'}</p>`, [['Cancel'], can ? ['Calculate again', 'p', () => {
    const o = f.o, g = o.gen, n = quickPlan({ from: o.from, to: o.to, altn: o.altns[0], type: f.type, std: f.std, pax: o.pax, cargo: o.cargo, max: lim }); f.o = { ...n, gen: Math.max(n.gen, g + 1) }; f.sta = n.sta; f.sign = null; f.log = {}; f.rev = null; toast('New estimate calculated. Accept the flight again.');
  }] : ['Copy and open SimBrief', 'p', () => { try { navigator.clipboard?.writeText(t).catch(() => { }); } catch (e) { /* the text stays readable in the dialog */ } window.open('https://dispatch.simbrief.com/', '_blank', 'noopener'); done(); toast('Request copied'); }]]);
};
