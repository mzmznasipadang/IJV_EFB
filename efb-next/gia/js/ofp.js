// Flight plan: SimBrief import, quick estimate, fuel and time progress.
'use strict';
const arr = x => x == null || x === '' ? [] : Array.isArray(x) ? x : typeof x === 'object' && !Object.keys(x).length ? [] : [x];
const txt = x => x == null || typeof x === 'object' ? '' : String(x);

try { localStorage.removeItem('vgia-mora'); } catch (e) { /* table of an earlier version */ }

// ETOPS/EDTO minutes written in the ATC flight plan, e.g. "RMK/ETOPS 180" or "EDTO/120"
const fplEtops = s => (txt(s).match(/\b(?:ETOPS|EDTO)[\s\/-]*(\d{2,3})\b/i) || [])[1] || '';

// The B737-800 never flies under ETOPS here. When its SimBrief plan has ETOPS switched on, that is only to get the equal
// time points for the crew, so diversion time, enroute alternates, validity windows, entry and exit are dropped (etops.js).
const etpOnly = f => f.type === 'B738' || f.type === 'B38M';

// Take-off part of SimBrief's runway analysis, one entry per runway (lengths come in feet)
function tlrOf(t, kg) {
  const c = t?.conditions, m = v => Math.round(num(v) * 0.3048), rw = arr(t?.runway).filter(r => txt(r.identifier)); if (!c || !rw.length) return null;
  const q = num(c.altimeter);
  return { icao: txt(c.airport_icao), rwy: txt(c.planned_runway), tow: kg(c.planned_weight), wd: num(c.wind_direction), ws: num(c.wind_speed), oat: num(c.temperature), qnh: Math.round(q > 0 && q < 40 ? q * 33.8639 : q), cond: txt(c.surface_condition).toLowerCase(),
    rw: rw.map(r => ({ id: txt(r.identifier), tora: m(r.length_tora) || m(r.length), asda: m(r.length_asda), elev: num(r.elevation), slope: num(r.gradient), crs: num(r.magnetic_course), hw: num(r.headwind_component), conf: txt(r.flap_setting), thr: txt(r.thrust_setting), bleed: txt(r.bleed_setting), ice: txt(r.anti_ice_setting), flex: num(r.flex_temperature), mtow: kg(r.max_weight), lim: txt(r.limit_code), v1: num(r.speeds_v1), vr: num(r.speeds_vr), v2: num(r.speeds_v2), gd: /GREEN/i.test(txt(r.speeds_other_id)) ? num(r.speeds_other) : 0, dv1: m(r.distance_decide), asd: m(r.distance_reject), tod: m(r.distance_continue) })) };
}
// SimBrief's cargo figure includes the checked baggage. The load sheet has its own baggage line, so only the rest is cargo.
const freight = o => { const r = Math.round(o.payload - o.pax * o.pw - (o.bags || 0) * (o.bw || 0)); return r < 5 ? 0 : Math.min(r, Math.round(o.cargo)); };
function fixCargo(f) { // flights saved before this was corrected counted the baggage twice
  const o = f.o; if (!o || o.src !== 'SimBrief' || o.frt || f.closed || f.ls?.sign) return;
  const old = Math.round(o.cargo); o.cargo = freight(o); o.frt = 1; if (num(f.ls.cargo) === old) f.ls.cargo = o.cargo || '';
}
// NOTAMs of the FIRs in 250 kB, because the flight is kept in the browser. Every FIR gets its turn, significant ones of the time of the flight first; before v200 the first FIRs of a long route took all the room and the rest looked empty (user, 2026-12-27)
function firFit(firs, std, sta) {
  const rank = n => bpValid(n, std - 36e5, sta + 72e5) ? bpImp(n) ? 0 : 1 : 2, q = Object.keys(firs).map(k => [k, [...firs[k]].sort((a, b) => rank(a) - rank(b))]), out = Object.fromEntries(q.map(([k]) => [k, []])); let size = 0, cut = 0;
  for (let i = 0; q.some(([, l]) => l[i]); i++) for (const [k, l] of q) if (l[i]) { const s = l[i].text.length + 60; if (size + s < 25e4) { size += s; out[k].push(l[i]); } else cut++; }
  return { firs: out, cut };
}
// For the briefing package (briefpkg.js): take-off and enroute alternates with their reports, NOTAMs of the FIRs along the route. Limited in size, because the flight is kept in the browser.
function pkOf(j, apt, ntm, o) {
  const own = [o.from, o.to, ...o.altns].map(a => a.icao), all = arr(j.notams?.notamdrec || j.notams), at = n => txt(n.icao_id || n.location_icao || n.account_id).toUpperCase(), of = i => { const l = all.filter(n => at(n) === i); return l.length ? ntm({ notam: l }) : null; };
  const ap = a => { const p = apt(a), n = p.notams.length ? p.notams : of(p.icao); return { icao: p.icao, iata: p.iata, name: p.name, rwy: p.rwy, metar: p.metar, taf: p.taf, notams: n }; }, toa = arr(j.takeoff_altn).filter(a => txt(a.icao_code) && !own.includes(txt(a.icao_code))).map(ap), era = [];
  for (const a of [...arr(j.enroute_altn), ...arr(j.etops?.suitable_airport)]) { const i = txt(a.icao_code); if (!i || own.includes(i)) continue; const p = ap(a), q = era.find(x => x.icao === i); if (!q) era.push(p); else { q.metar ||= p.metar; q.taf ||= p.taf; q.iata ||= p.iata; q.notams ??= p.notams; } }
  const ids = [...new Set([...o.wps.flatMap(w => [w.fir, ...(w.fx || []).map(x => x[0])]), ...arr(j.atc?.fir_enroute).map(txt)].filter(x => /^[A-Z]{4}$/.test(x)))], firs = {};
  for (const i of ids) { const l = of(i); if (l) firs[i] = l; }
  return { toa, era, ...firFit(firs, o.std, o.sta) };
}
// Route with SID and STAR, also when SimBrief gives them apart from the route
const rteFull = g => { const r = txt(g.route).split(/\s+/).filter(Boolean), [a, b] = [txt(g.sid_ident), txt(g.star_ident)]; if (/\d/.test(a) && !r.some(x => x.split('.')[0] === a)) r.unshift(a); if (/\d/.test(b) && !r.some(x => x.split('.').includes(b))) r.push(b); return r.join(' '); };
function parseSimbrief(j) {
  if (!j || !j.origin || !j.destination || !j.navlog || !j.fuel) throw new Error('SimBrief did not return a complete flight plan.');
  const lb = /lb/i.test(txt(j.params?.units)) ? 0.45359237 : 1, kg = v => num(v) * lb, g = j.general || {}, w = j.weights || {}, t = j.times || {}, fu = j.fuel, ac = j.aircraft || {};
  const ntm = p => arr(p?.notam?.notamdrec || p?.notam).map(n => ({ id: txt(n.notam_id || n.id), text: txt(n.notam_text || n.notam_raw || n.text || n.notam_report), from: txt(n.date_effective || n.notam_effective_dtg), to: txt(n.date_expire || n.notam_expire_dtg) })).filter(n => n.text);
  const apt = p => ({ icao: txt(p.icao_code), iata: txt(p.iata_code), name: txt(p.name), elev: num(p.elevation), ta: num(p.trans_alt), tl: num(p.trans_level), lat: num(p.pos_lat), lon: num(p.pos_long), rwy: txt(p.plan_rwy), metar: txt(p.metar), taf: txt(p.taf), notams: ntm(p) });
  const wps = nl => { let d = 0; return arr(nl?.fix || nl).map((x, i) => { d += num(x.distance); return { id: txt(x.ident), name: txt(x.name), awy: txt(x.via_airway), type: txt(x.type), lat: num(x.pos_lat), lon: num(x.pos_long), dist: num(x.distance), dt: d, tt: num(x.track_true), mt: num(x.track_mag), tas: num(x.true_airspeed), gs: num(x.groundspeed), fl: Math.round(num(x.altitude_feet) / 100), wd: num(x.wind_dir), ws: num(x.wind_spd), oat: num(x.oat), dev: x.oat_isa_dev === undefined ? null : num(x.oat_isa_dev), trop: num(x.tropopause_feet), tleg: num(x.time_leg), ttot: num(x.time_total), used: kg(x.fuel_totalused), rem: kg(x.fuel_plan_onboard), mora: num(x.mora), stage: txt(x.stage), fir: txt(x.fir), frq: txt(x.frequency), fx: arr(x.fir_crossing?.fir || x.fir_crossing).map(q => [txt(q.fir_icao), num(q.pos_lat_entry), num(q.pos_long_entry)]).filter(q => q[0]), wl: arr(x.wind_data?.level || x.wind_data).map(l => [Math.round(num(l.altitude) / 100), num(l.wind_dir), num(l.wind_spd), num(l.oat)]) }; }); };
  const air = txt(g.icao_airline), fn = txt(g.flight_number), f = { taxi: kg(fu.taxi), trip: kg(fu.enroute_burn), cont: kg(fu.contingency), altn: kg(fu.alternate_burn), res: kg(fu.reserve), add: kg(fu.etops), hold: kg(fu.extra), block: kg(fu.plan_ramp), tkof: kg(fu.plan_takeoff), land: kg(fu.plan_landing) };
  // extra fuel by purpose, when the plan lists it: ATC = holding, WXX = additional, TANKERING, the rest = discretionary
  const bk = arr(j.fuel_extra?.bucket || j.fuel_extra).filter(b => b.label), bf = l => bk.filter(b => txt(b.label).toUpperCase() === l), bs = (l, k) => bf(l).reduce((s, b) => s + num(b[k]), 0);
  if (bk.length) { f.hold = bs('ATC', 'fuel') * lb; f.add += bs('WXX', 'fuel') * lb; }
  f.tank = bs('TANKERING', 'fuel') * lb;
  f.disc = Math.max(0, Math.round(f.tkof - f.trip - f.cont - f.altn - f.res - f.add - f.hold - f.tank)); if (f.disc < 5) f.disc = 0;
  const im = j.impacts || {}, lvl = k => im[k]?.enroute_burn ? { ci: txt(im[k].cost_index), burn: kg(im[k].enroute_burn), time: num(im[k].time_enroute), fl: num(im[k].initial_fl) } : null, bd = k => im[k]?.burn_difference === undefined ? null : Math.abs(kg(im[k].burn_difference));
  const e = j.etops, clock = s => { const n = Number(s), m = txt(s).match(/(\d\d):(\d\d)/); return n > 1e9 ? hm(n * 1000) : m ? m[1] + ':' + m[2] : '..:..'; };
  const ept = p => p && p.pos_lat_fix !== undefined ? { lat: num(p.pos_lat_fix), lon: num(p.pos_long_fix), time: num(p.elapsed_time), icao: txt(p.icao_code), alat: num(p.pos_lat_apt), alon: num(p.pos_long_apt) } : null;
  const etops = e && (num(txt(e.rule)) || arr(e.equal_time_point).length) ? { rule: txt(e.rule) || fplEtops(j.atc?.flightplan_text), alts: arr(e.suitable_airport).map(a => ({ icao: txt(a.icao_code), lat: num(a.pos_lat ?? a.pos_lat_apt), lon: num(a.pos_long ?? a.pos_long_apt), from: clock(a.suitability_start), to: clock(a.suitability_end) })), entry: ept(arr(e.entry)[0]), exit: ept(arr(e.exit).slice(-1)[0]),
    crit: e.critical_point ? { lat: num(e.critical_point.pos_lat), lon: num(e.critical_point.pos_long), type: txt(e.critical_point.fix_type), fob: kg(e.critical_point.est_fob), need: kg(e.critical_point.critical_fuel) } : null,
    etp: arr(e.equal_time_point).map(p => ({ lat: num(p.pos_lat), lon: num(p.pos_long), time: num(p.elapsed_time), fob: kg(p.est_fob), need: kg(p.critical_fuel), dt: num(p.div_time), db: kg(p.div_burn), fl: Math.round(num(p.div_altitude) / 100), apt: arr(p.div_airport).map(a => ({ icao: txt(a.icao_code), dist: num(a.distance), wc: num(a.avg_wind_comp) })) })) } : num(g.is_etops);
  const ff = txt(ac.fuelfact) || txt(ac.fuelfactor), fp = /^[PM]\d/.test(ff) ? num(ff.slice(1)) * (ff[0] === 'M' ? -1 : 1) : num(ff) > 0.5 && num(ff) < 1.5 ? (num(ff) - 1) * 100 : 0;
  const o = {
    src: 'SimBrief', gen: num(j.params?.time_generated) * 1000 || Date.now(), airac: txt(j.params?.airac), release: txt(g.release) || '1',
    from: apt(j.origin), to: apt(j.destination), altns: arr(j.alternate).filter(a => a.icao_code).map(a => ({ ...apt(a), burn: kg(a.burn), time: num(a.ete), dist: num(a.distance), ttk: a.track_true === undefined ? null : num(a.track_true), wc: a.avg_wind_comp === undefined ? null : num(a.avg_wind_comp), route: txt(a.route_ifps) || txt(a.route), fl: Math.round(num(a.cruise_altitude) / 100), wps: [] })),
    sid: txt(g.sid_ident), star: txt(g.star_ident), route: rteFull(g), fl: Math.round(num(g.initial_altitude) / 100), steps: txt(g.stepclimb_string), ci: txt(g.costindex), mach: txt(g.cruise_mach), dist: num(g.route_distance), gc: num(g.gc_distance), wc: num(g.avg_wind_comp), tas: num(g.cruise_tas),
    std: num(t.sched_out || t.est_out) * 1000, sta: num(t.sched_in || t.est_in) * 1000, ete: num(t.est_time_enroute), taxi: num(t.taxi_out),
    pax: num(w.pax_count_actual || w.pax_count), bags: num(w.bag_count), cargo: kg(w.cargo), payload: kg(w.payload), pw: kg(w.pax_weight), bw: kg(w.bag_weight),
    f, ft: { cont: num(t.contfuel_time), res: num(t.reserve_time), add: num(t.etopsfuel_time), hold: num(t.extrafuel_time), end: num(t.endurance) },
    wt: { dow: kg(w.oew), zfw: kg(w.est_zfw), mzfw: kg(w.max_zfw), tow: kg(w.est_tow), mtow: kg(w.max_tow_struct || w.max_tow), lw: kg(w.est_ldw), mlw: kg(w.max_ldw) },
    wps: wps(j.navlog), etops, era: arr(j.enroute_altn).map(a => txt(a.icao_code)).filter(Boolean), tlr: tlrOf(j.tlr?.takeoff, kg), rid: txt(j.params?.request_id), perf: Math.round(fp * 10) / 10, lvls: [lvl('plus_2000ft'), lvl('minus_2000ft'), lvl('minus_4000ft')], corr: [bd('zfw_plus_1000'), bd('zfw_minus_1000')], eta: num(t.est_in) * 1000, blk: num(t.est_block), rmk: arr(g.dx_rmk).map(txt).filter(Boolean).join(' '), prof: g.climb_profile ? [txt(g.climb_profile), txt(g.cruise_profile), txt(g.descent_profile)] : null, fpl: txt(j.atc?.flightplan_text), dx: txt(j.crew?.dx), cpt: txt(j.crew?.cpt)
  };
  if (bk.length) { o.ft.hold = bs('ATC', 'time'); o.ft.add += bs('WXX', 'time'); }
  o.ft.tank = bs('TANKERING', 'time'); o.ft.altn = o.altns[0]?.time || 0;
  o.ft.disc = f.disc ? Math.max(0, o.ft.end - o.ete - o.ft.cont - o.ft.res - o.ft.add - o.ft.hold - o.ft.tank - o.ft.altn) : 0;
  const an = arr(j.alternate_navlog); // one log per alternate: {fix: [...]} or a plain list of fixes
  (an[0]?.ident ? [an] : an).forEach((n, i) => { if (o.altns[i]) o.altns[i].wps = wps(n); });
  const call = txt(j.atc?.callsign) || air + fn; if (govOf(txt(ac.reg), call) === '3791') { f.tank += f.disc + f.hold; o.ft.tank += o.ft.disc + o.ft.hold; f.disc = f.hold = o.ft.disc = o.ft.hold = 0; } // GIA3791 tankers (user, 2026-12-27)
  if (!o.wps.length || !o.std) throw new Error('The flight plan has no navigation log or departure time.');
  o.cargo = freight(o); o.frt = 1; o.pk = pkOf(j, apt, ntm, o);
  return { no: air + fn, callsign: txt(j.atc?.callsign) || air + fn, type: txt(ac.icaocode || ac.icao_code), reg: txt(ac.reg).replace(/^(PK)(?=\w)/, 'PK-') || '–', o };
}

// Cruise fuel flow at a weight (own fit). Types without a reference weight use one constant value.
const ffAt = (T, w) => T.wf && w ? T.ff * Math.pow(w / T.wf, 1.28) : T.ff;
// Highest usual cruise level for the weight, own fit for the 777-300ER; the plan then climbs in steps of 2 000 ft
const stepFl = (T, w, east) => { const m = Math.min(T.fl, 340 + (280 - w / 1000) * 0.74), k = Math.floor(m / 10) * 10; return (k / 10 % 2 === 1) === east ? k : k - 10; };
// Standard weight of a passenger and of the checked baggage (OM Part A 9.9.2): domestic 71 + 13, international 80 + 20
const paxStd = (a, b) => /^W[AIR]/.test(a) && /^W[AIR]/.test(b) ? [71, 13] : [80, 20];
// Quick estimate on the great circle, without wind. Planning values from FLEET (OM Part B 14.1).
function quickPlan({ from, to, altn, type, std, pax, cargo, max = 999 }, tow = 0, pass = 0) { // max: highest level, from a hold item
  const T = { ...FLEET[type], fl: Math.min(FLEET[type].fl, max) }, D = gc(from, to), fl0 = Math.min(T.fl, Math.max(150, Math.round(D.d / 2 / 10) * 10 + 60)), east = D.t < 180;
  let fl = Math.floor(fl0 / 10) * 10; if ((fl / 10 % 2 === 1) !== east) fl -= 10;
  const [pw, bw] = paxStd(from.icao, to.icao), payload = pax * (pw + bw) + cargo, zfw = T.dow + payload, trk = T.trk || 1; tow = tow || Math.min(T.mtow, zfw * 1.3); if (T.wf) fl = Math.min(fl, stepFl(T, tow - 7000, east));
  const cd = fl * (T.wf ? 0.5 : 0.33), dd = fl * 0.32, pts = [[0, from.icao, 0], [cd, 'TOC', fl]];
  const n = Math.max(1, Math.round((D.d - cd - dd) / 110)); for (let i = 1; i < n; i++) pts.push([cd + (D.d - cd - dd) * i / n, null, 0]);
  pts.push([D.d - dd, 'TOD', fl], [D.d, to.icao, 0]);
  const cs = T.tas * 0.78, legT = (a, b) => (b[0] - a[0]) * trk / (b[1] === 'TOC' || b[1] === to.icao ? cs : T.tas) * 3600;
  const burnRate = (a, b, w) => ffAt(T, w) * (b[1] === 'TOC' ? 1.75 : b[1] === to.icao ? 0.5 : 1);
  let used = 0, tt = 0, lv = fl, prev = pts[0]; const wps = [];
  pts.slice(1).forEach(p => {
    const s = legT(prev, p) + (p[1] === to.icao ? 360 : 0); used += burnRate(prev, p, tow - used) * s / 3600; if (T.wf && p[1] !== 'TOC' && p[1] !== to.icao && D.d - p[0] > 300) lv = Math.max(lv, Math.min(fl0, stepFl(T, tow - used, east))); tt += s; const c = mid(from, to, p[0] / D.d);
    const nm = p[1] || `${String(Math.abs(Math.round(c.lat * 10))).padStart(3, '0')}${c.lat < 0 ? 'S' : 'N'}${Math.round(Math.abs(c.lon))}`;
    const crs = gc(mid(from, to, Math.max(0, prev[0] / D.d)), c).t;
    wps.push({ id: nm, name: '', awy: 'DCT', type: p[1] === to.icao ? 'apt' : 'wpt', ...c, dist: (p[0] - prev[0]) * trk, dt: p[0] * trk, tt: crs, mt: crs, tas: Math.round((p[1] === 'TOC' || p[1] === to.icao) ? cs : T.tas), gs: Math.round((p[1] === 'TOC' || p[1] === to.icao) ? cs : T.tas), fl: p[1] === to.icao ? 0 : lv, wd: 0, ws: 0, oat: Math.round(15 - 1.98 * (p[1] === to.icao ? 0 : lv) / 10), tleg: s, ttot: tt, used, rem: 0, mora: 0, stage: '', fir: '' }); prev = p;
  });
  const al = gc(to, altn).d, trip = Math.round(used), r = T.hold / 3600, fa = ffAt(T, tow - trip), f = { taxi: T.taxi || (type === 'B738' || type === 'B38M' ? 200 : 600), trip, cont: Math.round(Math.max(trip * 0.05, r * 900)), res: Math.round(r * 1800), altn: Math.round(al / (T.tas * 0.75) * fa * 1.15 + T.climb * 0.6), add: 0, hold: 0, disc: 0 };
  f.tkof = f.trip + f.cont + f.res + f.altn; f.block = f.tkof + f.taxi; f.land = f.tkof - f.trip; wps.forEach(w => w.rem = f.tkof - w.used);
  if (T.wf && pass < 12 && Math.abs(zfw + f.tkof - tow) > 50 && zfw + f.tkof < T.mtow * 1.3) return quickPlan({ from, to, altn, type, std, pax, cargo, max }, zfw + f.tkof, pass + 1);
  const a = p => ({ icao: p.icao, iata: p.iata, name: p.name, elev: p.elev, lat: p.lat, lon: p.lon, rwy: '', metar: '', taf: '', notams: [] }), atime = al / (T.tas * 0.75) * 3600 + 300;
  return { src: 'Estimate', gen: Date.now(), airac: '', release: '0', from: a(from), to: a(to), altns: [{ ...a(altn), burn: f.altn, time: atime, dist: Math.round(al), route: 'DCT', fl: 0, wps: [] }], route: 'DCT', fl, steps: '', ci: '', mach: '', dist: Math.round(D.d * trk), gc: Math.round(D.d), wc: 0, tas: T.tas, std, sta: std + (tt + 900) * 1000, ete: tt, taxi: 600, pax, bags: pax, cargo, payload, pw, bw, f, ft: { cont: f.cont / r, res: 1800, add: 0, hold: 0, altn: atime, end: tt + f.cont / r + 1800 + atime }, wt: { dow: T.dow, zfw, mzfw: T.mzfw, tow: zfw + f.tkof, mtow: T.mtow, lw: zfw + f.land, mlw: T.mlw }, wps, fpl: '', dx: '', cpt: '' };
}
const newFlight = (h, o) => ({ id: uid(), no: h.no, callsign: h.callsign || h.no, type: h.type, reg: h.reg, std: o.std, sta: o.sta, o, t: { out: 0, off: 0, on: 0, in: 0 }, log: {}, fuel: { req: '', why: '', out: '', in: '' }, ls: { adl: (o.px ? o.px[0] : o.pax) || '', chd: o.px?.[1] || '', inf: o.px?.[2] || '', bag: Math.round((o.bags || 0) * (o.bw || 0)) || '', cargo: Math.round(o.cargo) || '', cg: '', trim: '' }, to: {}, ld: {}, rvsm: [], rep: {}, sign: null, closed: 0 });

// Level changes in cruise as [waypoint, FL], without the initial level. Taken from the step climb text of SimBrief
// ("WIII/0290/RIXEN/0310", also "RIXEN/N0480F310" or metric "S1010"; speeds are left out), else from the navigation log.
function flSteps(o) {
  const out = [], lv = t => { const m = t.match(/^(?:[NKM]\d{3,4})?(FL|F|S)?(\d{3,5})$/i); if (!m) return 0; const n = +m[2]; return /S/i.test(m[1] || '') || m[2].length === 4 && n > 600 ? Math.round(n / 3.048 / 10) * 10 : n >= 10000 ? Math.round(n / 100) : n; };
  let last = o.fl, id = '', any = false; const add = (w, f) => { if (f !== last) out.push([w, f]); last = f; };
  for (const t of String(o.steps || '').toUpperCase().split(/[\/\s]+/).filter(Boolean)) { const f = lv(t); if (!f) { id = t; continue; } if (id) { if (id === o.from.icao || !any && f === o.fl) last = f; else add(id, f); any = true; } id = ''; }
  if (any) return out;
  const w = o.wps || [], a = w.findIndex(x => /TOC/.test(x.id)), b = w.findIndex(x => /TOD/.test(x.id)); last = a < 0 ? o.fl : w[a].fl;
  for (let i = a + 1; a >= 0 && i < b; i++) if (w[i].fl && w[i].fl !== last) add(w[i - 1].id, w[i].fl);
  return out;
}
// Fuel of the flight plan, as computed. Discretionary fuel is the figure of the plan only.
const planFuel = o => { const p = o.f; return { ...p, dsc: p.disc, req: p.trip + p.cont + p.altn + p.res + p.add + p.hold, min: p.altn + p.res }; };
// Difference between the block fuel requested by the PIC after the briefing (a total) and the planned block fuel
function picExtra(f) {
  const q = f.fuel, b = f.o.f.block, old = num(q.disc);
  if (old && !num(q.req)) q.req = String(Math.round(old >= b / 2 ? old : b + old)); // flights saved when this field held an extra amount
  delete q.disc; return num(q.req) > 0 ? num(q.req) - b : 0;
}
function fuelOf(f) { const d = picExtra(f), p = planFuel(f.o); return { ...p, tkof: p.tkof + d, block: p.block + d, land: p.land + d }; }
// Progress: revised times and fuel from the last logged waypoint
function nav(f) {
  const o = f.o, w = o.wps, fu = fuelOf(f), extra = picExtra(f), dep = f.t.off || (f.t.out ? f.t.out + o.taxi * 1000 : f.std + o.taxi * 1000); let lt = -1, lf = -1;
  w.forEach((x, i) => { const l = f.log[i]; if (l?.ata) lt = i; if (l?.afob !== undefined && l.afob !== '') lf = i; });
  const base = lt >= 0 ? f.log[lt].ata - w[lt].ttot * 1000 : dep, df = lf >= 0 ? num(f.log[lf].afob) - (w[lf].rem + extra) : 0, end = w.length - 1;
  const rows = w.map((x, i) => ({ pta: f.std + (o.taxi + x.ttot) * 1000, eta: base + x.ttot * 1000, pfob: x.rem + extra, efob: x.rem + extra + df }));
  const dest = f.log[end]?.afob ? num(f.log[end].afob) : rows[end].efob, state = dest < fu.res ? 'bad' : dest < fu.min ? 'warn' : 'ok';
  return { rows, last: Math.max(lt, lf), eta: rows[end].eta, pta: rows[end].pta, dest, df, state, started: !!(f.t.off || f.t.out || lt >= 0) };
}
// Fuel check at least once every hour (OM-A 13.6.1; user, 2026-12-26): the hour starts at airborne and again at each entry (AFOB). For each hour still to come the last waypoint within it is
// marked, or the next one when a leg is longer; also the waypoint nearest to the ETOPS critical point. Returns { index: text }, passed waypoints are never marked
function fuelPts(f, n = nav(f)) {
  const w = f.o.wps, end = w.length - 1, r = {}, t = i => f.log[i]?.ata || n.rows[i].eta, has = i => (f.log[i]?.afob ?? '') !== ''; if (end < 0) return r;
  let last = f.t.off || n.rows[0].eta - w[0].ttot * 1000, i = n.last; for (let k = 0; k <= end; k++) if (has(k)) last = t(k);
  while (i < end && t(end) - last > 36e5) { const due = last + 36e5; let j = i + 1; while (j < end && t(j + 1) <= due) j++; if (j === end) break; r[j] = 'Fuel check by ' + hm(due); last = t(j); i = j; }
  const e = etopsOf(f), c = e?.crit || [...e?.etp || []].sort((x, y) => (x.fob - x.need) - (y.fob - y.need))[0];
  if (c?.lat != null) { let k = 0; for (let q = 1; q < end; q++) if (gc(w[q], c).d < gc(w[k], c).d) k = q; if (k > n.last && !has(k)) r[k] = 'ETOPS critical point'; }
  return r;
}
Object.values(S.flights).forEach(fixCargo);
