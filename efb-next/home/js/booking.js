// Booking a flight in vAMSYS from the EFB (user, 2026-12-27): from Crew Roster, from all open flights, or from an OFP PDF in vGIA (ofppdf.js).
// The booking is made in this browser with the key of the pilot. The server gives the open flights, the aircraft in service, the approved alternates and the SimBrief data of the aircraft (schedule and dispatch in worker.js).
'use strict';
const BKEY = 'ijv-book-1', B_WHY = {
  need_reply_pirep: 'vAMSYS waits for your reply on a PIREP. Answer it there first.', unread_notams: 'Read the airline NOTAMs in vAMSYS first.', invalid_route: 'vAMSYS does not offer this flight to you. Please contact staff.', invalid_aircraft: 'This aircraft is not available for this flight. Choose another one.',
  callsign_change_not_allowed: 'The call sign of this flight cannot be changed.', invalid_callsign: 'vAMSYS does not accept this call sign.', invalid_flight_number: 'vAMSYS does not accept this flight number.', passengers_change_not_allowed: 'The passengers of this flight cannot be changed. Leave the field empty.', cargo_change_not_allowed: 'The cargo of this flight cannot be changed. Leave the field empty.', cargo_weight_exceeded: 'Too much cargo for this aircraft.', cargo_volume_exceeded: 'Too much cargo for this aircraft.', duplicate_booking: 'You have already booked this flight.', booking_in_flight: 'This flight is being tracked. Stop ACARS, wait 5 minutes and try again.',
  navigraph_not_linked: 'Link your Navigraph account in vAMSYS first (your profile there), then try again.', invalid_dispatch_id: 'SimBrief has no flight plan for this booking yet. Press Generate Flight in SimBrief first.', route_mismatch: 'The flight plan is for another route than the booking.', simbrief_unavailable: 'SimBrief does not answer. Try again in a few minutes.'
};
// Longitude of aerodromes that are not in airports.js: only to know whether a flight goes east or west
const BLON = { WAHQ: 110.76, WAFF: 119.91, WAWW: 122.42, WAYY: 136.89, WICC: 107.58, WAEE: 127.38, WAGG: 113.94, WAKK: 140.42, WALS: 117.25, WAMG: 122.85, WASS: 131.29, WIJJ: 103.64, WIKK: 106.14, WILL: 105.18 };
const BK = {
  // Cruise level of domestic flights (user, 2026-12-27): the one the dispatchers of the company OFPs take, not the optimum, so that there is fuel for a lower level by ATC. At most FL350 to the east and FL360 to the west. 0 = SimBrief chooses
  level(p, r) { // p: answer of dispatch, r: route
    if (![r.from, r.to].every(i => /^W[AIR]/.test(i))) return 0; const lon = i => AIRPORTS.find(a => a.icao === i)?.lon ?? BLON[i], nm = p.route?.nm || r.nm || Math.max(0, BK.block(r) / 6e4 - 35) / 60 * 440, a = lon(r.from), b = lon(r.to);
    const l = (p.fl || []).filter(x => nm < 400 || x >= 300).sort((x, y) => x - y); if (l.length) return l[(l.length - 1) >> 1]; if (a == null || b == null || nm < 200) return 0;
    return nm < 300 ? b > a ? 250 : 260 : nm < 400 ? b > a ? 270 : 260 : b > a ? 330 : 340;
  },
  async disp(r, a, cs) { const p = await BK.api('dispatch?' + new URLSearchParams({ from: r.from, to: r.to, type: a.type, reg: a.reg, cs: cs || r.cs })), l = p.gov?.fl || BK.level(p, r); if (l && p.sb) Object.assign(p.sb, { fl: l * 100, stepclimbs: 0 }); return p; },
  d: null, at: 0, met: {},
  base: () => /\/gia\//.test(location.pathname) ? '../' : '',
  why: e => e instanceof TypeError ? 'No connection.' : B_WHY[e.why] || (e.status === 403 ? 'vAMSYS does not allow this EFB to book for you. Please contact staff.' : e.say || e.message),
  async api(p, body) { const r = await fetch(BK.base() + 'api/' + p, { cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key() }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) }), j = await r.json().catch(() => null); if (!r.ok || !j) throw new Error(j?.error || 'no answer'); return j; },
  async sched(now) { // open flights and aircraft, at most 5 min old. The first pilot after a restart of the server waits
    if (!now && BK.d && Date.now() - BK.at < 3e5) return BK.d;
    for (let i = 0; ; i++) try { BK.d = await BK.api('schedule' + (now ? '?new' : '')); BK.at = Date.now(); return BK.d; } catch (e) { if (e.message !== 'loading' || i > 20) throw new Error(e instanceof TypeError ? 'No connection.' : 'The flights of vAMSYS cannot be read now. Try again later.'); await new Promise(f => setTimeout(f, 3000)); }
  },
  day(r, t) { const d = new Date(t), s = d.toISOString().slice(0, 10); return (!r.days || r.days.includes(d.getUTCDay() || 7)) && (!r.a || r.a <= s) && (!r.z || r.z >= s); }, // does it fly on this day (UTC)?
  time: x => { const m = /^(\d{1,2}):?(\d{2})$/.exec(String(x || '').trim()); return m && +m[1] < 24 && +m[2] < 60 ? (+m[1] * 60 + +m[2]) * 6e4 : null; },
  block(r) { const a = BK.time(r.dep), b = BK.time(r.arr); if (a != null && b != null && a !== b) return (b - a + 864e5) % 864e5; // block time: vAMSYS, else the timetable of the roster, else the distance
    if (r.len) return r.len * 6e4; const on = x => rAp(x.f).c === r.from && rAp(x.t).c === r.to, l = R_LEGS.find(x => BK.same(r.cs, 'GIA' + x.no) && on(x)) || R_LEGS.find(on); if (l) return l.b * 6e4;
    const p = i => AIRPORTS.find(x => x.icao === i), [f, t] = [p(r.from), p(r.to)], q = Math.PI / 180, nm = r.nm || (f && t ? 1.06 * 3440 * Math.acos(Math.min(1, Math.sin(f.lat * q) * Math.sin(t.lat * q) + Math.cos(f.lat * q) * Math.cos(t.lat * q) * Math.cos((f.lon - t.lon) * q))) : 0); return nm ? Math.round(nm / 440 * 60 + 35) * 6e4 : 0; },
  same: (a, b) => { const n = x => String(x).toUpperCase().replace(/^([A-Z]+)0+(?=\d)/, '$1'); return n(a) === n(b); },
  find(cs, from, to, std) { // the flight in vAMSYS; when it is there more than once, the one of this day, then the nearest time
    const l = (BK.d?.r || []).filter(r => BK.same(r.cs, cs) && r.from === from && r.to === to), off = r => { const x = Math.abs((BK.time(r.dep) ?? 0) - std % 864e5); return Math.min(x, 864e5 - x); }; return l.sort((a, b) => BK.day(b, std) - BK.day(a, std) || off(a) - off(b))[0] || null;
  },
  craft: (r, at) => (BK.d?.ac || []).filter(a => r.f.includes(a.f)).sort((a, b) => (b.at === at) - (a.at === at) || (a.type < b.type ? -1 : a.type > b.type ? 1 : a.reg < b.reg ? -1 : 1)), // those standing at the departure aerodrome first
  async taf(id) { const o = BK.met[id]; if (o && Date.now() - o.at < 6e5) return o.taf; const r = await fetch(BK.base() + 'gia/wxdata?k=metar&id=' + id, { signal: AbortSignal.timeout(15000) }).catch(() => null), j = r?.ok ? await r.json().catch(() => null) : null; if (!j) return ''; BK.met[id] = { at: Date.now(), taf: j.taf || '', metar: j.metar || '' }; return j.taf || ''; },
  async altn(d, to, type, sta) { // forecast at the destination and the nearest approved alternates (OM-A 9.2.4)
    const p = i => AIRPORTS.find(a => a.icao === i), xw = FLEET[type]?.xw?.Wet || 25, l = d.altn.slice(0, 8), t = await Promise.all([to, ...l.map(x => x.i)].map(BK.taf)), dest = alLook(p(to), t[0], sta, false, xw), list = l.map((x, i) => ({ ...x, look: alLook(p(x.i), t[i + 1], sta + ((x.nm || 200) / 400 * 60 + 10) * 6e4, true, xw) }));
    return { dest, list, ...(d.gov?.altn ? { a: d.gov.altn, b: '' } : alPick(dest, list)) };
  },
  // Busy days (user, 2026-12-30): lowest and highest share of the seats. The feasts come from the calendars of the browser, so no list has to be kept; Idul Fitri can be a day away from the Indonesian date
  season(t) {
    const day = n => new Date(t + 7 * 36e5 + n * 864e5), md = day(0).toISOString().slice(5, 10), near = (cal, m, d, before, after) => { // the feast is at most so many days ahead or behind
      try { const f = new Intl.DateTimeFormat('en-u-ca-' + cal, { month: 'numeric', day: 'numeric', timeZone: 'UTC' }); for (let n = -after; n <= before; n++) { const p = f.formatToParts(day(n)), g = k => p.find(x => x.type === k)?.value; if (g('month') === String(m) && +g('day') === d) return true; } } catch (e) { /* calendar not known: a normal day */ } return false; };
    if (md >= '12-18' || md <= '01-05') return ['Year end', .92, 1]; if (near('islamic-umalqura', 10, 1, 10, 14)) return ['Idul Fitri', .92, 1]; if (near('chinese', 1, 1, 5, 5)) return ['Lunar New Year', .9, 1];
    if (near('islamic-umalqura', 12, 10, 4, 4)) return ['Idul Adha', .85, .98]; return md >= '06-15' && md <= '07-15' ? ['School holidays', .85, .98] : null;
  },
  // Load of a booking, new for every flight, within the seats and the payload of the aircraft. Busy days and umrah (95 to 100 %) have their own range. Other days: the more company OFPs the route has, the more often its own range, otherwise the spread of all OFPs of the type (l.q, values at 0, 10, 25, 50, 75, 90 and 100 %). Positioning and delivery: crew only
  load(kind, l, umrah, at, rnd = Math.random) {
    if (kind) return { pax: 0, cargo: 0 }; if (!l) return { pax: null, cargo: null }; // seats not known: by vAMSYS
    const P = [0, .1, .25, .5, .75, .9, 1], own = rnd() < (l.n || 0) / ((l.n || 0) + 2), between = (lo, hi) => lo + rnd() * (hi - lo), pick = (r, q) => { if (own || !q) return between(...r); const x = rnd(), i = Math.max(1, P.findIndex(p => x <= p)); return q[i - 1] + (x - P[i - 1]) / (P[i] - P[i - 1]) * (q[i] - q[i - 1]); }, s = BK.season(at);
    let pax = Math.min(l.seats, Math.round((umrah ? between(.95, 1) : s ? between(s[1], s[2]) : pick(l.lf, l.q?.lf)) * l.seats)); if (l.max) pax = Math.min(pax, Math.floor(l.max / l.kg)); const cargo = pick(l.cgo, l.q?.cgo); return { pax, cargo: Math.floor(Math.min(cargo, l.max ? l.max - pax * l.kg : cargo) / 10) * 10 };
  },
  umrah: r => [r.from, r.to].some(i => /^OE(JN|MA)$/.test(i)),
  // Flight type: a wide-body from Surabaya or Palembang to Jakarta or Solo flies to or from an umrah flight, so it is a positioning flight until the pilot chooses another type (user, 2026-12-27)
  kind(b) { const a = b.acs?.find(x => x.id === b.ai); return b.kind ?? (/^(WARR (WIII|WAHQ)|WIPP WIII)$/.test(b.r.from + ' ' + b.r.to) && /^(A33|B77)/.test(a?.type) ? 'pos' : ''); },
  // Load and take-off weight inside the RTOW for the latest METAR (rtow.js); SimBrief gets the RTOW as the highest take-off weight, as the company OFPs have it
  async rtow(b, a, w) {
    const l = b.d?.load; if (!l?.mtow || !l.dow) return w; await BK.taf(b.r.from); let q = null; try { q = rtowOf({ type: a.type, icao: b.r.from, metar: BK.met[b.r.from]?.metar, reg: a.reg, mtow: l.mtow }); } catch (e) { /* without RTOW the structural limit counts */ }
    if (!q || q.w >= l.mtow) return w; const ac = JSON.parse(b.d.sb.acdata || '{}'); const x = w.pax ? rtowFit({ type: a.type, w: q.w, dow: l.dow, ms: b.len, pax: w.pax, cargo: w.cargo, kg: l.kg }) : w; return { ...w, ...x, rt: q.w, sb: { ...b.d.sb, acdata: JSON.stringify({ ...ac, mtow: +(q.w * 2.2046226 / 1000).toFixed(3), ...(x.kg < l.kg ? { paxwgt: Math.round(x.kg * 2.2046226) } : {}) }) } };
  },
  async place() { const id = (await VA.get('/profile'))?.location_id; BK.loc = Object.keys(BK.d?.ap || {}).find(i => BK.d.ap[i] === id) || ''; }, // where vAMSYS has the pilot
  async book(x) { // x: route, aircraft, time, call sign, pax, cargo, network, plan route, level
    const n = v => v === '' || v == null ? undefined : Math.round(+v), body = { route_id: x.r.id, aircraft_id: x.ac.id, departure_time: new Date(x.std).toISOString().slice(0, 19) + 'Z', network: x.net || undefined, callsign: x.cs && !BK.same(x.cs, x.r.cs) ? x.cs : undefined, passengers: n(x.pax), cargo: n(x.cargo), user_route: x.route || undefined, altitude: n(x.fl) };
    for (let i = 0; ; i++) try { const j = await VA.ask('/bookings', 'POST', body), b = j.data || j; if (!b.id) throw new Error('no answer'); return b; } catch (e) { if (e.status === 403) localStorage.removeItem('ijv-write'); const k = /^(passengers|cargo)_/.exec(e.why)?.[1]; if (k && body[k] !== undefined) { delete body[k]; i--; continue; } /* vAMSYS keeps its own value */ if (e.status !== 503 || i > 1) throw e; await new Promise(f => setTimeout(f, 2500)); }
  },
  sid: id => 'IJV_' + id, // static ID of the plan in SimBrief: the same on every device
  link(b, sign) { // SimBrief with everything filled in. With sign (from the server) it makes the plan by itself, otherwise the pilot presses Generate there
    const d = new Date(b.std), bl = Math.round(b.len / 6e4), M = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' '), n = String(b.cs).replace(/^[A-Z]{3}/, '');
    const q = { ...b.sb, airline: String(b.cs).slice(0, 3), fltnum: n, callsign: b.cs, date: String(d.getUTCDate()).padStart(2, '0') + M[d.getUTCMonth()] + String(d.getUTCFullYear()).slice(2), deph: d.getUTCHours(), depm: d.getUTCMinutes(), static_id: BK.sid(b.id), omit_sids: 0, omit_stars: 0, find_sidstar: sign ? 'R' : 1, /* SID and STAR for the runways that SimBrief takes for the weather; its page wants 1, its API the letter for RNAV */ reg: String(b.reg).replace(/-/g, '') };
    if (bl) Object.assign(q, { steh: Math.floor(bl / 60), stem: bl % 60 }); if (b.route) q.route = b.route; if (b.pax != null) q.pax = b.pax; if (b.cargo != null) q.cargo = (b.cargo / 1000).toFixed(3); if (b.a) { q.altn = q.altn_1_id = b.a; q.altn_count = b.b ? 2 : 1; if (b.b) q.altn_2_id = b.b; }
    return (sign ? 'https://www.simbrief.com/ofp/ofp.loader.api.php?' : 'https://dispatch.simbrief.com/options/custom?') + new URLSearchParams({ ...q, ...sign });
  },
  mine() { try { return JSON.parse(localStorage.getItem(BKEY)) || {}; } catch (e) { return {}; } }, // bookings made here, to open SimBrief again later
  keep(b) { const l = { ...BK.mine(), [b.id]: b }; for (const k in l) if (l[k].std < Date.now() - 1728e5) delete l[k]; try { localStorage.setItem(BKEY, JSON.stringify(l)); } catch (e) { /* the booking is in vAMSYS */ } }
};

// ---- pages in Crew Roster: all open flights (tab Flights), and the booking of one flight (RV.book) ----
const B_TYPE = { B738: 'Boeing 737-800', B38M: 'Boeing 737-8', A332: 'Airbus A330-200', A333: 'Airbus A330-300', A339: 'Airbus A330-900', A345: 'Airbus A340-500', B77W: 'Boeing 777-300ER' }, B_KIND = [['', 'Regular / commercial'], ['pos', 'Positioning flight'], ['del', 'Delivery flight']], bType = x => B_TYPE[x] || x, bOpt = (l, v) => l.map(([a, x]) => `<option value="${esc(a)}"${String(a) === String(v) ? ' selected' : ''}>${esc(x)}</option>`).join(''), bAc = a => a.reg + (a.at ? ' · at ' + rAp(a.at).i : ''),
  bOld = r => /\dH$/.test(r.cs), bIso = t => new Date(t).toISOString().slice(0, 10), bName = i => CITIES[i] || CITIES[rAp(i).i] || rAp(i).n || i, bCity = i => esc(bName(i)), bPlus = (i, t, d) => { const n = Math.floor((t + rOff(i, t) * 6e4) / 864e5) - d / 864e5; return n > 0 ? ' +' + n : n < 0 ? ' −' + -n : ''; }, bF = { q: '', day: '', ac: '', reg: '', from: '', to: '', at: 0 };
const bGo = () => { if (!$('#roster').hidden) rDraw(); };
function bLoad() { // once per visit of the page
  if (BK.busy || BK.d && Date.now() - BK.at < 3e5 || !VA.linked()) return; BK.busy = true; BK.err = '';
  BK.sched().then(() => BK.place().then(() => { if (BK.loc && bF.at === 1) bF.from = BK.loc; }, () => { /* location not known */ })).catch(e => { BK.err = e.message; }).finally(() => { BK.busy = false; if ($('#roster').hidden) return; const b = RV.book; if (b && !b.acs && !b.seat) bStart(b); else if (b?.seat || RV.tab === 'fly' && !b) bGo(); });
}
const bAt = m => { const l = [...m.R.log, ...m.R.book, ...(m.R.seat || [])].filter(x => x.to && x.std).sort((a, b) => b.std - a.std)[0]; return l ? rAp(l.to).c : ''; }; // where the pilot is
const bOne = () => bF.ac && bF.ac !== 'H', bNow = () => { const m = new Map(BK.d.ac.map(a => [a.f, a.type])); return new Set(BK.d.r.filter(r => !bOld(r)).flatMap(r => r.f.map(f => m.get(f)).filter(Boolean))); }; // one type chosen; types of the present network, all others fly heritage flights only
function bRows() {
  if (!VA.linked()) return '<p class="rn">Not available in test mode. Sign in with vAMSYS to see the flights.</p>'; if (!BK.d) return `<p class="rn" role="status">${esc(BK.err || 'Reading the flights of vAMSYS…')}</p>`;
  const day = Date.parse(bF.day + 'T00:00Z'), q = bF.q.trim().toUpperCase().replace(/^BALI$/, 'DENPASAR'), n = q.replace(/^GA ?(?=\d)/, 'GIA'), types = new Map(); for (const a of BK.d.ac) types.set(a.f, a.type); if (isNaN(day)) return '<p class="rn">Choose a date.</p>';
  const now = bNow(), fl = bF.reg ? new Set(BK.d.ac.filter(a => a.reg === bF.reg && (!bOne() || a.type === bF.ac)).map(a => a.f)) : null;
  const l = BK.d.r.filter(r => BK.day(r, day) && (!bF.from || r.from === bF.from) && (!bF.to || r.to === bF.to) && bOld(r) === (bF.ac === 'H' || !!bF.ac && !now.has(bF.ac)) && (!bOne() || r.f.some(f => types.get(f) === bF.ac)) && (!fl || r.f.some(f => fl.has(f))) && (!q || r.cs.includes(n) || [r.from, r.to].some(i => i === q || rAp(i).i === q || (bName(i) + ' ' + rAp(i).n).toUpperCase().includes(q)))).sort((a, b) => a.dep < b.dep ? -1 : 1);
  return `<p class="rn" role="status">${l.length} ${l.length === 1 ? 'flight' : 'flights'}, local times${l.length > 80 ? ', the first 80 are shown. Search to see fewer.' : ''}</p>` + (l.length ? `<div class="rc">${l.slice(0, 80).map(r => { const s = day + (BK.time(r.dep) || 0), t = [...new Set(r.f.map(f => types.get(f)).filter(Boolean))].join(' '); return `<button class="rl" data-a="bOpen" data-k="${r.id}|${s}"><span class="ic">${rI('fly')}</span><span class="n"><small>${esc(r.cs)}</small><small>${esc(t)}</small></span><span class="t"><small>${bCity(r.from)}</small><b>${esc(rAp(r.from).i)}${r.dep ? ' ' + rLt(r.from, s) + bPlus(r.from, s, day) : ''}</b></span>${rI('arr')}<span class="t e"><small>${bCity(r.to)}</small><b>${esc(rAp(r.to).i)}${r.dep && BK.block(r) ? ' ' + rLt(r.to, s + BK.block(r)) + bPlus(r.to, s + BK.block(r), day) : ''}</b></span></button>`; }).join('')}</div>` : '<div class="rc"><div class="rp"><span><b>No flight found</b><small>Change the date, the aerodromes or the aircraft. If a flight is missing in vAMSYS, please contact staff.</small></span></div></div>');
}
function bTab(m) { // all flights that can be booked, also without a roster
  if (!bF.day) bF.day = bIso(Date.now()); if (!bF.at) { bF.at = 1; bF.from = BK.loc || bAt(m); } bLoad(); const R = BK.d?.r || [], ac = BK.d?.ac || [], now = BK.d ? bNow() : new Set(), by = f => (a, b) => f(a) < f(b) ? -1 : 1, aps = l => [...new Set(l)].sort(by(bName)).map(i => [i, `${bName(i)} (${rAp(i).i})`]), old = [...new Set(ac.map(a => a.type))].filter(x => !now.has(x)).sort();
  const deps = aps(R.map(r => r.from)), arrs = aps(R.filter(r => !bF.from || r.from === bF.from).map(r => r.to)), regs = ac.filter(a => bF.ac === 'H' || (bF.ac ? a.type === bF.ac : now.has(a.type))).sort(by(a => a.reg)); if (BK.d) { if (bF.from && !deps.some(x => x[0] === bF.from)) bF.from = ''; if (bF.to && !arrs.some(x => x[0] === bF.to)) bF.to = ''; if (bF.reg && !regs.some(a => a.reg === bF.reg)) bF.reg = ''; }
  const sel = (t, k, l) => `<label>${t}<select data-f="${k}">${bOpt(l, bF[k])}</select></label>`;
  return `<div class="rc"><div class="rp bs"><span><small>Your location</small><b>${BK.loc || bAt(m) ? `${bCity(BK.loc || bAt(m))} (${esc(rAp(BK.loc || bAt(m)).i)})` : 'Not known'}</b></span><button class="lnk" data-a="bSeat">Jumpseat</button></div></div><h2>Choose a flight</h2><div class="rc bf">${sel('Departure airport', 'from', [['', 'All airports'], ...deps])}${sel('Arrival airport', 'to', [['', 'All airports'], ...arrs])}${sel('Aircraft type', 'ac', [['', 'All types'], ...[...now].sort().map(x => [x, bType(x)]), ['H', 'Heritage flights'], ...old.map(x => [x, 'Heritage ' + bType(x)])])}${sel('Registration', 'reg', [['', 'All aircraft'], ...regs.map(a => [a.reg, bAc(a)])])}<label>Date (UTC)<input type="date" data-f="day" value="${esc(bF.day)}"></label><label>Search<input data-f="q" value="${esc(bF.q)}" placeholder="Call sign or city" autocomplete="off" spellcheck="false"></label></div><div id="bl">${bRows()}</div>`;
}
const bPick = (b, l) => { const here = l.filter(a => a.at === b.r.from), o = here.length ? here : l; return (l.find(a => a.reg === b.reg) || o[Math.floor(Math.random() * o.length)])?.id || 0; }; // any aircraft, first of all one that stands there
function bStart(b) { // b: { cs, from, to, std, reg, ac } of a roster flight, or r (flight of vAMSYS) and std
  b.r ||= BK.find(b.cs, b.from, b.to, b.std); if (!b.r) { if (BK.d && !b.look) { b.look = 1; BK.sched(true).catch(() => {}).then(() => { if (RV.book === b) bStart(b); }); } else if (BK.d) bMissing(b); return bGo(); } /* not there: vAMSYS is read again once */
  const r = b.r, l = BK.craft(r, r.from), cls = b.cl && l.filter(a => a.type.startsWith(b.cl)); b.len = BK.block(r) || b.sta - b.std || 0; b.sta0 = b.len || 72e5; b.day ||= bIso(b.std); b.etd ??= hm(b.std).replace(':', ''); b.acs = l; if (!b.ai) b.ai = bPick(b, cls?.length ? cls : l); bGo(); bPlan();
}
function bMissing(b) {
  RV.book = null; const d = document.createElement('dialog'); d.id = 'nobook'; d.setAttribute('aria-labelledby', 'nbt'); d.innerHTML = `<h2 id="nbt">${esc(b.cs)} is not in vAMSYS</h2><p>${esc(rAp(b.from).i)} to ${esc(rAp(b.to).i)} cannot be booked, because vAMSYS does not have this flight. Please contact staff to have it added.</p><button type="button" class="p" data-k="f">Choose another flight</button><button type="button">Close</button>`;
  d.onclick = e => { const x = e.target.closest('button'); if (x) { d.close(); if (x.dataset.k) rGo({ tab: 'fly', leg: null, open: false }); } }; d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}
const bStd = b => { const d = Date.parse(b.day + 'T00:00Z'), t = BK.time(b.etd); return isNaN(d) || t == null ? 0 : d + t; };
function bPlan() { // company route, SimBrief data and alternates of the chosen aircraft and time
  const b = RV.book, a = b?.acs?.find(x => x.id === b.ai), std = b && bStd(b); if (!a || !std || b.done) return b?.run; const key = [a.id, std].join(); if (b.key === key) return b.run; b.key = key; b.wx = null; b.d = null; b.a = b.b = ''; return b.run = bRead(b, a, std, key);
}
async function bRead(b, a, std, key) {
  try { const d = await BK.disp(b.r, a, b.cs); if (b.key !== key) return; b.d = d; const x = await BK.altn(d, b.r.to, a.type, std + b.sta0); if (b.key !== key) return; b.wx = x; b.a = x.a; b.b = x.b; } catch (e) { if (b.key === key) b.key = ''; } /* read again at the booking; without them SimBrief chooses the alternates */
  const e = $('#bw'); if (e && RV.book === b) e.hidden = b.wx?.dest.k !== 'low';
}
function bSeat() { // jumpseat: vAMSYS only changes the location of the pilot
  const b = RV.book, at = BK.loc, l = Object.keys(BK.d?.ap || {}).filter(i => i !== at && BK.d.r.some(r => r.from === i)).sort((x, y) => bName(x) < bName(y) ? -1 : 1), back = `<button class="rh" data-a="bOff">${rI('back')}Jumpseat</button>`; if (!BK.d) { bLoad(); return back + `<p class="rn" role="status">${esc(BK.err || 'Reading the airports of vAMSYS…')}</p>`; }
  return `${back}<div class="rc"><div class="rr"><b>Your location</b><span>${at ? `${bCity(at)} (${esc(rAp(at).i)})` : 'Not known'}</span></div></div><div class="rc bf one"><label>Fly to<select data-b="to">${bOpt([['', 'Choose an airport'], ...l.map(i => [i, `${bName(i)} (${rAp(i).i})`])], b.to || '')}</select></label></div><p class="rn">You travel as a passenger to the airport of your next flight. It gives no flight time and no PIREP: only your location in vAMSYS changes.</p>
<p class="rw" id="be" role="alert"${b.err ? '' : ' hidden'}>${esc(b.err || '')}</p>${VA.seat() ? `<button class="rb go" data-a="bRide"${b.busy ? ' disabled' : ''}>${b.busy ? 'Please wait…' : 'Take the jumpseat'}</button>` : '<button class="rb go" data-a="bAllow">Allow jumpseats in vAMSYS</button><p class="rn">Needed once on this device: vAMSYS asks whether the EFB may change your location. After that you come back to this page.</p>'}`;
}
function bPage() {
  const b = RV.book; if (b.seat) return bSeat(); if (b.wait) return `<button class="rh" data-a="bOff">${rI('back')}Flight booked</button><p class="rn" role="status">Reading your booking…</p>`; const back = `<button class="rh" data-a="bOff">${rI('back')}${b.done ? 'Flight booked' : 'Book flight'}</button>`; if (!b.acs) { /* from the roster, or back from the consent page */ bLoad(); return back + `<p class="rn" role="status">${esc(BK.err || 'Reading the flights of vAMSYS…')}</p>`; }
  const r = b.r, std = bStd(b) || b.std, sta = std + b.sta0, box = (i, t, w) => `<div><small>${w}</small><b>${esc(rAp(i).i)}</b><strong>${rLt(i, t)}</strong><small>${zt(t)}</small></div>`, a = b.acs.find(x => x.id === b.ai), f = (t, h) => `<label>${t}${h}</label>`, inp = (k, x = '') => `<input data-b="${k}" value="${esc(b[k] ?? '')}" autocomplete="off" ${x}>`;
  const head = `${back}<div class="rc rt" id="bt">${box(r.from, std, 'Departs')}<span class="mid"><small>${rDurT(b.sta0)}</small>${rI('arr')}</span>${box(r.to, sta, 'Arrives')}</div>`;
  if (b.done) return head + bDone(b.done);
  return `${head}<h4>${esc(b.cs || r.cs)} · ${bCity(r.from)} to ${bCity(r.to)}</h4><div class="rc bf">${f('Date (UTC)', inp('day', 'type="date"'))}${f('ETD (UTC)', inp('etd', 'inputmode="numeric" placeholder="HHMM" maxlength="5"'))}${f('Flight type', `<select data-b="kind">${bOpt(B_KIND, BK.kind(b))}</select>`)}${f('Aircraft type', `<select data-b="ty">${bOpt([...new Set(b.acs.map(x => x.type))].sort().map(x => [x, bType(x)]), a?.type)}</select>`)}${f('Registration', `<select data-b="ai">${bOpt(b.acs.filter(x => x.type === a?.type).map(x => [x.id, bAc(x)]), b.ai)}</select>`)}${f('Network', `<select data-b="net">${[['', 'As set in vAMSYS'], ['vatsim', 'VATSIM'], ['ivao', 'IVAO'], ['offline', 'Offline']].map(([k, t]) => `<option value="${k}"${k === (b.net || '') ? ' selected' : ''}>${t}</option>`).join('')}</select>`)}</div>
<p class="rn">${r.dep ? `Departure in vAMSYS ${esc(r.dep.replace(':', ''))}Z. You may fly at another time: type your own ETD.` : 'vAMSYS has no departure time for this flight. Type your ETD.'}</p><p class="rn">Passengers, cargo and alternates are chosen by the EFB, the alternates by OM Part A with the forecast at your ETA.</p><p class="rw" id="bw"${b.wx?.dest.k === 'low' ? '' : ' hidden'}>The forecast at the destination is below minima at your ETA. OM Part A does not allow a release: choose another ETD.</p>
<p class="rw" id="be" role="alert"${b.err ? '' : ' hidden'}>${esc(b.err || '')}</p>${!a ? '<p class="rw">No aircraft in service for this flight. Please contact staff.</p>' : VA.more() ? `<button class="rb go" data-a="bSend"${b.busy ? ' disabled' : ''}>${b.busy ? 'Booking…' : 'Book flight'}</button>` : '<button class="rb go" data-a="bAllow">Allow bookings in vAMSYS</button><p class="rn">Needed once on this device: vAMSYS asks whether the EFB may book for you. After that you come back to this page.</p>'}`;
}
function bDone(d) { // booked: the flight plan is next
  return `<div class="rc">${[['Booking', d.cs + ', ' + d.reg], ['Flight type', B_KIND.find(x => x[0] === (d.kind || ''))[1]], ['Load', d.gov ? `Payload ${(+d.cargo || 0).toLocaleString('en-US')} kg` : d.pax == null ? 'By vAMSYS' : `${d.pax} passengers, ${(+d.cargo || 0).toLocaleString('en-US')} kg cargo`], ...(d.rt ? [['Take-off weight limit', d.rt.toLocaleString('en-US') + ' kg (latest METAR)']] : []), ['Alternate', [d.a, d.b].filter(Boolean).join(', ') || 'Chosen by SimBrief'], ['Flight plan', d.ok ? 'In vAMSYS' : 'Not made yet']].map(([k, v]) => `<div class="rr"><b>${k}</b><span>${esc(v)}</span></div>`).join('')}</div>${d.ok ? '<p class="rn">Your flight plan is linked to the booking. It loads in vGIA by itself.</p><a class="rb go" href="gia/">Open vGIA</a>' : `<button class="rb go" data-a="bGen"${BK.gen ? ' disabled' : ''}>${BK.gen === 'look' ? 'Looking for the flight plan…' : BK.gen ? 'Generating flight plan…' : 'Generate flight plan'}</button><p class="rn" role="status">${!BK.gen ? 'SimBrief makes the plan in a small window. Route, alternates, aircraft data and load are filled in.' : BK.gen === 'look' ? 'The EFB looks for your plan in SimBrief and links it to the booking by itself.' : BK.gen === 'hand' ? 'Press Generate Flight in the SimBrief window. The rest goes by itself: the window closes when the plan is ready.' : 'Please wait. If SimBrief asks for it, sign in there. The window closes by itself.'}</p>`}<p class="rw" id="be" role="alert"${d.err ? '' : ' hidden'}>${esc(d.err || '')}</p>${BK.gen === 'look' ? '<button class="rb line" data-a="bStop">Stop looking</button>' : BK.gen ? '' : bCan(d.id)}`;
}
// Cancel a booking (user, 2026-12-27). vAMSYS then also cancels all later bookings of the pilot, so they are named before
function bCan(id) {
  const l = rGet().book || [], x = l.find(b => String(b.id) === String(id)), std = x?.std || BK.mine()[id]?.std || 0, more = l.filter(b => String(b.id) !== String(id) && (b.std > std || b.id > id)).sort((a, b) => a.std - b.std), name = x?.callsign || BK.mine()[id]?.cs || 'this flight'; if (RV.ask !== 'bk' + id) return `<button class="rb line" data-a="bCan" data-k="${esc(id)}">Cancel booking</button>`;
  return `<div class="ra"><p>Cancel the booking of ${esc(name)} in vAMSYS?${more.length ? ` vAMSYS also cancels your later ${more.length === 1 ? 'booking' : 'bookings'}: <b>${more.map(b => `${esc(b.callsign)} (${esc(new Date(b.std).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }))})`).join(', ')}</b>.` : ''} The day becomes standby at home in your roster.</p><button class="rb no" data-a="rKeep">Keep booking</button>${VA.more() ? `<button class="rb bad" data-a="bDel" data-k="${esc(id)}"${BK.del ? ' disabled' : ''}>${BK.del ? 'Please wait…' : 'Cancel booking'}</button>` : '<button class="rb go" data-a="bLogin">Allow the EFB to change bookings</button>'}${BK.dele ? `<p class="rw" role="alert">${esc(BK.dele)}</p>` : ''}</div>`;
}
const bShow = d => { RV.book = { r: d.r, std: d.std, day: bIso(d.std), etd: hm(d.std), sta0: d.block, acs: [], done: d }; rGo({}); };
async function bOwn(id) { // page of a booking; one made in vAMSYS or on another device is read from there
  const d = BK.mine()[id]; if (d) return bShow(d); const w = { wait: 1, acs: [] }; RV.book = w; rGo({});
  try {
    const x = await VA.get('/bookings/' + encodeURIComponent(id)), s = await BK.sched(), r = s.r.find(y => y.id === x.route_id), a = s.ac.find(y => y.id === x.aircraft_id), std = Date.parse(x.departure_time); if (!r || !a || !std) throw new Error('');
    const len = BK.block(r), b = { id: x.id, r, cs: x.callsign || r.cs, reg: a.reg, std, block: len || 72e5, len, route: '', kind: '', pax: x.passengers ?? null, cargo: x.cargo ?? null, a: '', b: '', sb: { type: a.type, orig: r.from, dest: r.to, units: 'KGS' } };
    b.ok = await VA.plan(id) ? 1 : 0; if (RV.book !== w) return; bShow(b); if (b.ok) return;
    b.run = (async () => { try { const p = await BK.disp(r, a, b.cs); if (p.gov) Object.assign(b, { gov: 1, pax: 0, cargo: p.gov.pld }); b.route = p.route?.r || ''; b.sb = p.sb || b.sb; const l = await BK.altn(p, r.to, a.type, std + b.block); b.a = l.a || ''; b.b = l.b || ''; } catch (e) { /* SimBrief chooses */ } BK.keep({ ...b, run: undefined }); if (RV.book?.done === b) bGo(); })(); // route and alternates follow
  } catch (e) { if (RV.book === w) { RV.book = null; rGo({}); } toast('This booking cannot be opened here. Make its flight plan in vAMSYS.'); }
}
async function bGen() { // the plan in SimBrief, its link to the booking, then back to the roster (user, 2026-12-27)
  const d = RV.book?.done; if (!d || d.ok || BK.gen) return; const wait = ms => new Promise(f => setTimeout(f, ms)), w = window.open('about:blank', 'SBworker', 'width=1100,height=800'); // opened at once: a browser blocks windows that come later
  if (!w) { d.err = 'Your browser blocks the SimBrief window. Allow pop-ups for this page and press the button again.'; return bGo(); } BK.gen = 'auto'; d.err = ''; bGo(); let sign = null, last = null; await d.run;
  try { sign = await BK.api('simbrief', { orig: d.sb.orig, dest: d.sb.dest, type: d.sb.type, out: location.origin + '/' }); } catch (e) { BK.gen = 'hand'; }
  const link = async () => { try { await VA.attach(d); return true; } catch (e) { last = e; return e.status === 422 && e.why && !/^(invalid_dispatch_id|simbrief_unavailable)$/.test(e.why); } }; // true = finished, or it makes no sense to go on
  let end = false; try { if (sign) w.resizeTo(620, 400); w.location.replace(BK.link(d, sign)); if (!sign) bGo(); for (let n = 1; !w.closed && !end && n < 180; n++) { await wait(1000); if (n > 15 && n % 10 === 0) { last = null; end = await link(); } } if (end) w.close(); } catch (e) { /* the window is gone */ }
  if (!end) { BK.gen = 'look'; bGo(); } for (let n = 0; !end && n < 60 && BK.gen === 'look'; n++) { last = null; end = await link(); if (!end) await wait(n < 5 ? 2000 : 10000); } BK.gen = ''; // a browser can report the window as closed while SimBrief still works in it, so the EFB looks for the plan for ten minutes
  if (last) { d.err = last.why === 'invalid_dispatch_id' ? 'No flight plan for this booking was found in SimBrief. Press Generate flight plan again.' : BK.why(last); return bGo(); }
  d.ok = 1; BK.keep({ ...d, run: undefined }); toast('SimBrief generate completed'); if (useVa()) loadVa(); else if (H.sb || H.src === 'pdf') loadOfp(true); if (RV.book?.done === d) { RV.book = null; rGo({ tab: 'cal', leg: null, open: false }); } rSync();
}
const BOOK_ACT = {
  bOpen: e => { const [id, s] = e.dataset.k.split('|'), r = BK.d.r.find(x => x.id === +id); RV.book = { r, cs: r.cs, std: +s, ...(r.dep ? {} : { etd: '' }) }; RV.book.sta = +s + BK.block(r); RV.book.reg = bF.reg; if (bOne()) RV.book.cl = bF.ac; bStart(RV.book); $('#roster .rone').scrollTop = 0; },
  bLeg: e => { const m = rModel(), l = m.items.flatMap(i => i.duties.flatMap(d => d.legs || [])).find(x => x.std + '|' + x.no === e.dataset.k); if (!l) return; const cl = /^3/.test(l.ac) ? 'A33' : /^77/.test(l.ac) ? 'B77' : 'B73'; RV.book = { cs: 'GIA' + l.no, from: rAp(l.from).c, to: rAp(l.to).c, std: l.std, sta: l.sta, reg: l.reg, cl }; if (BK.d && Date.now() - BK.at < 3e5) bStart(RV.book); else rGo({}); },
  bMine: e => bOwn(e.dataset.k),
  bOff: () => { RV.book = null; rGo({}); }, bAgain: () => bPlan(), bGen: () => bGen(), bStop: () => { BK.gen = 'stop'; }, bCan: e => { BK.dele = ''; rGo({ ask: 'bk' + e.dataset.k }); }, bLogin: () => VA.login('write'),
  bDel: async e => {
    const id = e.dataset.k; if (BK.del) return; BK.del = true; BK.dele = ''; bGo(); let ok = false;
    try { await VA.ask('/bookings/' + encodeURIComponent(id), 'DELETE'); ok = true; } catch (x) { ok = x.status === 404; if (x.status === 403) localStorage.removeItem('ijv-write'); if (!ok) BK.dele = 'Not cancelled: ' + BK.why(x); } BK.del = false; if (!ok) return bGo(); // 404: already gone
    const m = BK.mine(); delete m[id]; try { localStorage.setItem(BKEY, JSON.stringify(m)); } catch (x) { /* kept two days at most */ } const R = rGet(), out = (R.book || []).filter(b => String(b.id) === id); if (out.length) rPut(rCanx(R, out)); toast('Booking cancelled'); RV.book = null; rGo({ leg: null }); rSync(); if (useVa()) loadVa(); else if (H.src === 'pdf') loadOfp(true);
  },
  bSeat: () => { RV.book = { seat: 1, to: '' }; rGo({}); },
  bRide: async () => {
    const b = RV.book; if (b.busy) return; if (!b.to) { b.err = 'Choose an airport.'; return bGo(); } b.busy = true; b.err = ''; bGo();
    try { await VA.ask('/location', 'PATCH', { airport_id: BK.d.ap[b.to] }); BK.loc = bF.from = b.to; bF.to = ''; bF.at = 2; const R = rGet(); if (rSeat(R, b.to, Date.now(), true)) { rPut({ plan: R.plan, seat: R.seat }); rAuto(); } toast('You are now in ' + bName(b.to)); if (RV.book === b) { RV.book = null; rGo({ tab: 'fly', leg: null, open: false }); } } catch (e) { if (e.status === 403) localStorage.removeItem('ijv-seat'); b.err = e.status === 403 ? 'vAMSYS does not allow this EFB to change your location. Use the jumpseat in vAMSYS, or contact staff.' : 'Not changed: ' + BK.why(e); b.busy = false; bGo(); }
  },
  bAllow: () => { const { r, cs, day, etd, ai, net, kind, std, sta, seat, to } = RV.book; sessionStorage.setItem('ijv-book', JSON.stringify({ r, cs, day, etd, ai, net, kind, std, sta, seat, to })); VA.login(seat ? 'seat' : 'write').catch(() => { RV.book.err = 'The page of vAMSYS could not be opened.'; bGo(); }); },
  bSend: async () => {
    const b = RV.book, std = bStd(b), a = b.acs.find(x => x.id === b.ai), no = t => { b.err = t; b.busy = false; bGo(); }; if (b.busy) return; if (!std) return no('Enter the date and the ETD as HHMM.'); if (std < Date.now() - 36e5) return no('The ETD is in the past. Choose another date or time.');
    b.err = ''; b.busy = true; bGo(); await bPlan(); const kind = BK.kind(b), gov = b.d?.gov; if (!b.d && govOf(a.reg, b.cs || b.r.cs)) return no('The data of this flight could not be read. Try again.'); const w = gov ? { pax: 0, cargo: gov.pld } : await BK.rtow(b, a, BK.load(kind, b.d?.load, BK.umrah(b.r), std)); // alternates and load belong to the booking
    try {
      const j = await BK.book({ r: b.r, ac: a, std, cs: b.cs, pax: w.pax, cargo: w.cargo, net: b.net, route: b.d?.route?.r });
      b.done = { id: j.id, r: b.r, cs: j.callsign || b.r.cs, reg: a.reg, std, block: b.sta0, len: b.len, gov: gov ? 1 : 0, route: b.d?.route?.r || '', kind, rt: w.rt || 0, pax: w.pax ?? j.passengers ?? null, cargo: w.cargo ?? j.cargo ?? null, a: b.a || '', b: b.b || '', sb: w.sb || b.d?.sb || { type: a.type, orig: b.r.from, dest: b.r.to, units: 'KGS' } }; BK.keep(b.done); b.busy = false; toast('Flight booked in vAMSYS'); rGo({}); rSync(); if (useVa()) loadVa();
    } catch (e) { no(e.status === 403 ? BK.why(e) : 'Not booked: ' + BK.why(e)); }
  }
};
function bInput(ev) {
  const e = ev.target, k = e.dataset?.b, f = e.dataset?.f, b = RV.book; if (!k && !f) return;
  if (f) { bF[f] = e.value; if (f === 'from') bF.at = 2; if (!['q', 'day'].includes(f)) { bGo(); return document.querySelector(`#roster [data-f="${f}"]`)?.focus(); } clearTimeout(bInput.t); bInput.t = setTimeout(() => { const l = $('#bl'); if (l) l.innerHTML = bRows(); }, f === 'q' ? 200 : 0); return; }
  if (!b) return; if (k === 'ty') { b.reg = ''; b.ai = bPick(b, b.acs.filter(a => a.type === e.value)); bGo(); bPlan(); return document.querySelector('#roster [data-b="ty"]')?.focus(); } b[k] = k === 'ai' ? +e.value : e.value.trim(); if (!['day', 'etd', 'ai'].includes(k)) return; if (k === 'ai') bGo();
  const std = bStd(b); if (std && $('#bt')) { const x = document.createElement('div'); x.innerHTML = bPage(); $('#bt').innerHTML = x.querySelector('#bt').innerHTML; } clearTimeout(bInput.t); bInput.t = setTimeout(bPlan, 700);
}
if (typeof ROSTER_PLANS !== 'undefined') { // home page only
  document.addEventListener('input', bInput);
}
