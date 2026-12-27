// Booking a flight in vAMSYS from the EFB (user, 2026-12-27): from Crew Roster, from all open flights, or from an OFP PDF in vGIA (ofppdf.js).
// The booking is made in this browser with the key of the pilot. The server gives the open flights, the aircraft in service, the approved alternates and the SimBrief data of the aircraft (schedule and dispatch in worker.js).
'use strict';
const BKEY = 'ijv-book-1', B_WHY = {
  need_reply_pirep: 'vAMSYS waits for your reply on a PIREP. Answer it there first.', unread_notams: 'Read the airline NOTAMs in vAMSYS first.', invalid_route: 'vAMSYS does not offer this flight to you. Please contact staff.', invalid_aircraft: 'This aircraft is not available for this flight. Choose another one.',
  callsign_change_not_allowed: 'The call sign of this flight cannot be changed.', invalid_callsign: 'vAMSYS does not accept this call sign.', invalid_flight_number: 'vAMSYS does not accept this flight number.', passengers_change_not_allowed: 'The passengers of this flight cannot be changed. Leave the field empty.', cargo_change_not_allowed: 'The cargo of this flight cannot be changed. Leave the field empty.', cargo_weight_exceeded: 'Too much cargo for this aircraft.', cargo_volume_exceeded: 'Too much cargo for this aircraft.', duplicate_booking: 'You have already booked this flight.',
  navigraph_not_linked: 'Link your Navigraph account in vAMSYS first (your profile there), then try again.', invalid_dispatch_id: 'SimBrief has no flight plan for this booking yet. Press Generate Flight in SimBrief first.', route_mismatch: 'The flight plan is for another route than the booking.', simbrief_unavailable: 'SimBrief does not answer. Try again in a few minutes.'
};
const BK = {
  d: null, at: 0, met: {},
  base: () => /\/gia\//.test(location.pathname) ? '../' : '',
  why: e => e instanceof TypeError ? 'No connection.' : B_WHY[e.why] || (e.status === 403 ? 'vAMSYS does not allow this EFB to book for you. Please contact staff.' : e.say || e.message),
  async api(p) { const r = await fetch(BK.base() + 'api/' + p, { cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key() } }), j = await r.json().catch(() => null); if (!r.ok || !j) throw new Error(j?.error || 'no answer'); return j; },
  async sched() { // open flights and aircraft, at most 5 min old. The first pilot after a restart of the server waits
    if (BK.d && Date.now() - BK.at < 3e5) return BK.d;
    for (let i = 0; ; i++) try { BK.d = await BK.api('schedule'); BK.at = Date.now(); return BK.d; } catch (e) { if (e.message !== 'loading' || i > 20) throw new Error(e instanceof TypeError ? 'No connection.' : 'The flights of vAMSYS cannot be read now. Try again later.'); await new Promise(f => setTimeout(f, 3000)); }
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
  async taf(id) { const o = BK.met[id]; if (o && Date.now() - o.at < 6e5) return o.taf; const r = await fetch(BK.base() + 'gia/wxdata?k=metar&id=' + id, { signal: AbortSignal.timeout(15000) }).catch(() => null), j = r?.ok ? await r.json().catch(() => null) : null; if (!j) return ''; BK.met[id] = { at: Date.now(), taf: j.taf || '' }; return j.taf || ''; },
  async altn(d, to, type, sta) { // forecast at the destination and the nearest approved alternates (OM-A 9.2.4)
    const p = i => AIRPORTS.find(a => a.icao === i), xw = FLEET[type]?.xw?.Wet || 25, l = d.altn.slice(0, 8), t = await Promise.all([to, ...l.map(x => x.i)].map(BK.taf)), dest = alLook(p(to), t[0], sta, false, xw), list = l.map((x, i) => ({ ...x, look: alLook(p(x.i), t[i + 1], sta + ((x.nm || 200) / 400 * 60 + 10) * 6e4, true, xw) }));
    return { dest, list, ...alPick(dest, list) };
  },
  async book(x) { // x: route, aircraft, time, call sign, pax, cargo, network, plan route, level
    const n = v => v === '' || v == null ? undefined : Math.round(+v), body = { route_id: x.r.id, aircraft_id: x.ac.id, departure_time: new Date(x.std).toISOString().slice(0, 19) + 'Z', network: x.net || undefined, callsign: x.cs && !BK.same(x.cs, x.r.cs) ? x.cs : undefined, passengers: n(x.pax), cargo: n(x.cargo), user_route: x.route || undefined, altitude: n(x.fl) };
    for (let i = 0; ; i++) try { const j = await VA.ask('/bookings', 'POST', body), b = j.data || j; if (!b.id) throw new Error('no answer'); return b; } catch (e) { if (e.status === 403) localStorage.removeItem('ijv-write'); if (e.status !== 503 || i > 1) throw e; await new Promise(f => setTimeout(f, 2500)); }
  },
  sid: id => 'IJV_' + id, // static ID of the plan in SimBrief: the same on every device
  link(b) { // SimBrief with everything filled in; the pilot presses Generate there
    const d = new Date(b.std), bl = Math.round(b.len / 6e4), M = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' '), n = String(b.cs).replace(/^[A-Z]{3}/, '');
    const q = { ...b.sb, airline: String(b.cs).slice(0, 3), fltnum: n, callsign: b.cs, date: String(d.getUTCDate()).padStart(2, '0') + M[d.getUTCMonth()] + String(d.getUTCFullYear()).slice(2), deph: d.getUTCHours(), depm: d.getUTCMinutes(), static_id: BK.sid(b.id), reg: String(b.reg).replace(/-/g, '') };
    if (bl) Object.assign(q, { steh: Math.floor(bl / 60), stem: bl % 60 }); if (b.route) q.route = b.route; if (b.pax != null) q.pax = b.pax; if (b.cargo != null) q.cargo = (b.cargo / 1000).toFixed(3); if (b.a) { q.altn = q.altn_1_id = b.a; q.altn_count = b.b ? 2 : 1; if (b.b) q.altn_2_id = b.b; }
    return 'https://dispatch.simbrief.com/options/custom?' + new URLSearchParams(q);
  },
  attach: id => VA.ask('/bookings/' + id + '/simbrief', 'PUT', { dispatch_id: BK.sid(id) }),
  mine() { try { return JSON.parse(localStorage.getItem(BKEY)) || {}; } catch (e) { return {}; } }, // bookings made here, to open SimBrief again later
  keep(b) { const l = { ...BK.mine(), [b.id]: b }; for (const k in l) if (l[k].std < Date.now() - 1728e5) delete l[k]; try { localStorage.setItem(BKEY, JSON.stringify(l)); } catch (e) { /* the booking is in vAMSYS */ } }
};

// ---- pages in Crew Roster: all open flights (tab Flights), and the booking of one flight (RV.book) ----
const B_CLASS = { '': 'All aircraft', B73: 'Boeing 737', A33: 'Airbus A330', B77: 'Boeing 777', H: 'Heritage flights' }, bOld = r => /\dH$/.test(r.cs), bIso = t => new Date(t).toISOString().slice(0, 10), bName = i => CITIES[i] || CITIES[rAp(i).i] || rAp(i).n || i, bCity = i => esc(bName(i)), bPlus = (i, t, d) => { const n = Math.floor((t + rOff(i, t) * 6e4) / 864e5) - d / 864e5; return n > 0 ? ' +' + n : n < 0 ? ' −' + -n : ''; }, bF = { q: '', day: '', ac: '', from: '', at: 0 };
const bGo = () => { if (!$('#roster').hidden) rDraw(); }, bMark = { ok: ['k-ok', 'Suitable'], near: ['k-warn', 'Near minima'], low: ['k-bad', 'Not suitable'], none: ['k-none', 'No forecast'] };
function bLoad() { // once per visit of the page
  if (BK.busy || BK.d && Date.now() - BK.at < 3e5 || !VA.linked()) return; BK.busy = true; BK.err = '';
  BK.sched().catch(e => { BK.err = e.message; }).finally(() => { BK.busy = false; if ($('#roster').hidden) return; const b = RV.book; if (b && !b.r) bStart(b); else if (RV.tab === 'fly' && !b) { const e = $('#bl'); if (e) e.innerHTML = bRows(); else bGo(); } });
}
const bAt = m => { const l = [...m.R.log, ...m.R.book].filter(x => x.to && x.std).sort((a, b) => b.std - a.std)[0]; return l ? rAp(l.to).c : ''; }; // where the pilot is
function bRows() {
  if (!VA.linked()) return '<p class="rn">Not available in test mode. Sign in with vAMSYS to see the flights.</p>'; if (!BK.d) return `<p class="rn" role="status">${esc(BK.err || 'Reading the flights of vAMSYS…')}</p>`;
  const day = Date.parse(bF.day + 'T00:00Z'), q = bF.q.trim().toUpperCase().replace(/^BALI$/, 'DENPASAR'), n = q.replace(/^GA ?(?=\d)/, 'GIA'), types = new Map(); for (const a of BK.d.ac) types.set(a.f, a.type); if (isNaN(day)) return '<p class="rn">Choose a date.</p>';
  const l = BK.d.r.filter(r => BK.day(r, day) && (!bF.from || r.from === bF.from) && bOld(r) === (bF.ac === 'H') && (!bF.ac || bF.ac === 'H' || r.f.some(f => types.get(f)?.startsWith(bF.ac))) && (!q || r.cs.includes(n) || [r.from, r.to].some(i => i === q || rAp(i).i === q || (bName(i) + ' ' + rAp(i).n).toUpperCase().includes(q)))).sort((a, b) => a.dep < b.dep ? -1 : 1);
  return `<p class="rn" role="status">${l.length} ${l.length === 1 ? 'flight' : 'flights'}, local times${l.length > 80 ? ', the first 80 are shown. Search to see fewer.' : ''}</p>` + (l.length ? `<div class="rc">${l.slice(0, 80).map(r => { const s = day + (BK.time(r.dep) || 0), t = [...new Set(r.f.map(f => types.get(f)).filter(Boolean))].join(' '); return `<button class="rl" data-a="bOpen" data-k="${r.id}|${s}"><span class="ic">${rI('fly')}</span><span class="n"><small>${esc(r.cs)}</small><small>${esc(t)}</small></span><span class="t"><small>${bCity(r.from)}</small><b>${esc(rAp(r.from).i)}${r.dep ? ' ' + rLt(r.from, s) + bPlus(r.from, s, day) : ''}</b></span>${rI('arr')}<span class="t e"><small>${bCity(r.to)}</small><b>${esc(rAp(r.to).i)}${r.dep && BK.block(r) ? ' ' + rLt(r.to, s + BK.block(r)) + bPlus(r.to, s + BK.block(r), day) : ''}</b></span></button>`; }).join('')}</div>` : '<div class="rc"><div class="rp"><span><b>No flight found</b><small>Change the date or the search. If a flight is missing in vAMSYS, please contact staff.</small></span></div></div>');
}
function bTab(m) { // all flights that can be booked, also without a roster
  if (!bF.day) bF.day = bIso(Date.now()); if (!bF.at) { bF.at = 1; bF.from = bAt(m); } bLoad(); const deps = [...new Set((BK.d?.r || []).map(r => r.from))].sort((a, b) => bName(a) < bName(b) ? -1 : 1); if (bF.from && BK.d && !deps.includes(bF.from)) bF.from = '';
  const sel = (k, l, v) => `<select data-f="${k}">${l.map(([a, t]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  return `<h2>Choose a flight</h2><div class="rc bf"><label>Search<input data-f="q" value="${esc(bF.q)}" placeholder="Call sign, city or code" autocomplete="off" spellcheck="false"></label><label>Date (UTC)<input type="date" data-f="day" value="${esc(bF.day)}"></label><label>From${sel('from', [['', 'All aerodromes'], ...deps.map(i => [i, `${bName(i)} (${rAp(i).i})`])], bF.from)}</label><label>Aircraft${sel('ac', Object.entries(B_CLASS), bF.ac)}</label></div><div id="bl">${bRows()}</div>`;
}
function bStart(b) { // b: { cs, from, to, std, reg, ac } of a roster flight, or r (flight of vAMSYS) and std
  b.r ||= BK.find(b.cs, b.from, b.to, b.std); if (!b.r) { if (BK.d) bMissing(b); return bGo(); }
  const r = b.r, l = BK.craft(r, r.from), cls = b.cl && l.filter(a => a.type.startsWith(b.cl)); b.len = BK.block(r) || b.sta - b.std || 0; b.sta0 = b.len || 72e5; b.day ||= bIso(b.std); b.etd ??= hm(b.std).replace(':', ''); b.acs = l; if (!b.ai) { const c = cls?.length ? cls : l, here = c.filter(a => a.at === r.from), o = here.length ? here : c; b.ai = (l.find(a => a.reg === b.reg) || o[Math.floor(Math.random() * o.length)])?.id || 0; } /* any aircraft, first of all one that stands there */ bGo(); bPlan();
}
function bMissing(b) {
  RV.book = null; const d = document.createElement('dialog'); d.id = 'nobook'; d.setAttribute('aria-labelledby', 'nbt'); d.innerHTML = `<h2 id="nbt">${esc(b.cs)} is not in vAMSYS</h2><p>${esc(rAp(b.from).i)} to ${esc(rAp(b.to).i)} cannot be booked, because vAMSYS does not have this flight. Please contact staff to have it added.</p><button type="button" class="p" data-k="f">Choose another flight</button><button type="button">Close</button>`;
  d.onclick = e => { const x = e.target.closest('button'); if (x) { d.close(); if (x.dataset.k) rGo({ tab: 'fly', leg: null, open: false }); } }; d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}
const bStd = b => { const d = Date.parse(b.day + 'T00:00Z'), t = BK.time(b.etd); return isNaN(d) || t == null ? 0 : d + t; };
function bPlan() { // company route, SimBrief data and alternates of the chosen aircraft and time
  const b = RV.book, a = b?.acs?.find(x => x.id === b.ai), std = b && bStd(b); if (!a || !std || b.done) return b?.run; const key = [a.id, std].join(); if (b.key === key) return b.run; b.key = key; b.wx = null; b.wxe = ''; bWxDraw(b); return b.run = bRead(b, a, std, key);
}
async function bRead(b, a, std, key) {
  try { const d = await BK.api('dispatch?' + new URLSearchParams({ from: b.r.from, to: b.r.to, type: a.type, reg: a.reg })); if (b.key !== key) return; b.d = d; const x = await BK.altn(d, b.r.to, a.type, std + b.sta0); if (b.key !== key) return; b.wx = x; b.a = x.a; b.b = x.b; } catch (e) { if (b.key !== key) return; b.key = ''; b.wxe = 'The alternates cannot be read now. SimBrief will choose them.'; } bWxDraw(b);
}
const bWxDraw = b => { const e = $('#bw'); if (e && RV.book === b) e.innerHTML = bWx(b); };
function bWx(b) {
  if (b.wxe) return `<p class="rn">${esc(b.wxe)} <button class="lnk" data-a="bAgain">Try again</button></p>`; if (!b.wx) return '<p class="rn" role="status">Reading forecasts…</p>'; const x = b.wx, line = (i, s, k) => `<div class="rr bx"><b>${esc(i)}</b><span><em class="${bMark[k.k][0]}">${bMark[k.k][1]}</em><small>${[esc(k.t), s].filter(Boolean).join(' · ')}</small></span></div>`;
  const opt = v => x.list.map(q => `<option value="${q.i}"${q.i === v ? ' selected' : ''}>${q.i} ${bCity(q.i)}</option>`).join('');
  return `<div class="rc">${line(b.r.to + ' destination', '', x.dest)}${x.list.map(q => line(q.i, q.nm ? `${q.nm} NM` : '', q.look)).join('')}</div>${x.dest.k === 'low' ? '<p class="rw">The destination forecast is below minima at your ETA. OM Part A does not allow a release: choose another ETD.</p>' : ''}
${x.list.length ? `<div class="rc bf"><label>Alternate<select data-b="a">${opt(b.a)}</select></label><label>Second alternate<select data-b="b"><option value="">None</option>${opt(b.b)}</select></label></div><p class="rn">Approved alternates only. Chosen by OM Part A 9.2.4 with the forecast from 1 hour before to 1 hour after the ETA: ${x.sure ? 'the suitable one with the least fuel' : x.list.every(q => q.look.k === 'none') ? 'no forecast covers this time yet, so the one with the least fuel. Look again before departure' : 'none has a suitable forecast, so check the weather yourself'}${x.two ? ', and a second one because the destination is not clearly above minima' : ''}. You can choose another one.</p>` : '<p class="rn">There is no approved alternate for this destination in the company data. SimBrief will choose one.</p>'}`;
}
function bPage() {
  const b = RV.book, back = `<button class="rh" data-a="bOff">${rI('back')}${b.done ? 'Flight booked' : 'Book flight'}</button>`; if (!b.r) { bLoad(); return back + `<p class="rn" role="status">${esc(BK.err || 'Reading the flights of vAMSYS…')}</p>`; }
  const r = b.r, std = bStd(b) || b.std, sta = std + b.sta0, box = (i, t, w) => `<div><small>${w}</small><b>${esc(rAp(i).i)}</b><strong>${rLt(i, t)}</strong><small>${zt(t)}</small></div>`, a = b.acs.find(x => x.id === b.ai), f = (t, h) => `<label>${t}${h}</label>`, inp = (k, x = '') => `<input data-b="${k}" value="${esc(b[k] ?? '')}" autocomplete="off" ${x}>`;
  const head = `${back}<div class="rc rt" id="bt">${box(r.from, std, 'Departs')}<span class="mid"><small>${rDurT(b.sta0)}</small>${rI('arr')}</span>${box(r.to, sta, 'Arrives')}</div>`;
  if (b.done) return head + bDone(b.done);
  return `${head}<h4>${esc(b.cs || r.cs)} · ${bCity(r.from)} to ${bCity(r.to)}</h4><div class="rc bf">${f('Date (UTC)', inp('day', 'type="date"'))}${f('ETD (UTC)', inp('etd', 'inputmode="numeric" placeholder="HHMM" maxlength="5"'))}${f('Aircraft', `<select data-b="ai">${b.acs.map(x => `<option value="${x.id}"${x.id === b.ai ? ' selected' : ''}>${esc(x.reg)} · ${esc(x.type)}${x.at ? ` · at ${esc(rAp(x.at).i)}` : ''}</option>`).join('')}</select>`)}${f('Network', `<select data-b="net">${[['', 'As set in vAMSYS'], ['vatsim', 'VATSIM'], ['ivao', 'IVAO'], ['offline', 'Offline']].map(([k, t]) => `<option value="${k}"${k === (b.net || '') ? ' selected' : ''}>${t}</option>`).join('')}</select>`)}${f('Passengers', inp('pax', 'inputmode="numeric" placeholder="By vAMSYS"'))}${f('Cargo (kg)', inp('cargo', 'inputmode="numeric" placeholder="By vAMSYS"'))}</div>
<p class="rn">${r.dep ? `Departure in vAMSYS ${esc(r.dep.replace(':', ''))}Z. You may fly at another time: type your own ETD.` : 'vAMSYS has no departure time for this flight. Type your ETD.'}</p><h4>Weather and alternates</h4><div id="bw">${bWx(b)}</div>
<p class="rw" id="be" role="alert"${b.err ? '' : ' hidden'}>${esc(b.err || '')}</p>${!a ? '<p class="rw">No aircraft in service for this flight. Please contact staff.</p>' : VA.more() ? `<button class="rb go" data-a="bSend"${b.busy ? ' disabled' : ''}>${b.busy ? b.wx || b.wxe ? 'Booking…' : 'Reading forecasts…' : 'Book flight'}</button>` : '<button class="rb go" data-a="bAllow">Allow bookings in vAMSYS</button><p class="rn">Needed once on this device: vAMSYS asks whether the EFB may book for you. After that you come back to this page.</p>'}`;
}
function bDone(d) { // booked: the flight plan is next
  return `<div class="rc">${[['Booking', d.cs + ', ' + d.reg], ['Alternate', [d.a, d.b].filter(Boolean).join(', ') || 'Chosen by SimBrief'], ['Flight plan', d.ok ? 'In vAMSYS' : 'Not made yet']].map(([k, v]) => `<div class="rr"><b>${k}</b><span>${esc(v)}</span></div>`).join('')}</div>${d.ok ? '<p class="rn">Your flight plan is linked to the booking. It loads in vGIA by itself.</p><a class="rb go" href="gia/">Open vGIA</a>' : `<a class="rb go" href="${esc(BK.link(d))}" target="_blank" rel="noopener" data-a="bSb">Open SimBrief</a><p class="rn">Route, alternates, aircraft data and load are filled in. Press Generate Flight there and come back: the plan is then linked to your booking.</p><button class="rb line" data-a="bLink"${BK.lk ? ' disabled' : ''}>${BK.lk ? 'Please wait…' : 'Link flight plan'}</button>`}<p class="rw" id="be" role="alert"${d.err ? '' : ' hidden'}>${esc(d.err || '')}</p>`;
}
async function bLink(quiet) {
  const d = RV.book?.done; if (!d || d.ok || BK.lk) return; BK.lk = true; d.err = ''; bGo();
  try { await BK.attach(d.id); d.ok = 1; BK.keep(d); toast('Flight plan linked to your booking'); if (useVa()) loadVa(); else if (H.sb) loadOfp(true); } catch (e) { if (!quiet || e.why !== 'invalid_dispatch_id') d.err = BK.why(e); } BK.lk = false; bGo();
}
const BOOK_ACT = {
  bOpen: e => { const [id, s] = e.dataset.k.split('|'), r = BK.d.r.find(x => x.id === +id); RV.book = { r, cs: r.cs, std: +s, ...(r.dep ? {} : { etd: '' }) }; RV.book.sta = +s + BK.block(r); bStart(RV.book); $('#roster .rone').scrollTop = 0; },
  bLeg: e => { const m = rModel(), l = m.items.flatMap(i => i.duties.flatMap(d => d.legs || [])).find(x => x.std + '|' + x.no === e.dataset.k); if (!l) return; const cl = /^3/.test(l.ac) ? 'A33' : /^77/.test(l.ac) ? 'B77' : 'B73'; RV.book = { cs: 'GIA' + l.no, from: rAp(l.from).c, to: rAp(l.to).c, std: l.std, sta: l.sta, reg: l.reg, cl }; if (BK.d && Date.now() - BK.at < 3e5) bStart(RV.book); else rGo({}); },
  bMine: e => { const d = BK.mine()[e.dataset.k]; if (d) { RV.book = { r: d.r, std: d.std, day: bIso(d.std), etd: hm(d.std), sta0: d.block, acs: [], done: d }; rGo({}); } },
  bOff: () => { RV.book = null; rGo({}); }, bAgain: () => bPlan(), bSb: () => { RV.book.done.open = 1; }, bLink: () => bLink(),
  bAllow: () => { const { r, cs, day, etd, ai, net, pax, cargo, std, sta } = RV.book; sessionStorage.setItem('ijv-book', JSON.stringify({ r, cs, day, etd, ai, net, pax, cargo, std, sta })); VA.login(true).catch(() => { RV.book.err = 'The page of vAMSYS could not be opened.'; bGo(); }); },
  bSend: async () => {
    const b = RV.book, std = bStd(b), a = b.acs.find(x => x.id === b.ai), no = t => { b.err = t; b.busy = false; bGo(); }; if (b.busy) return; if (!std) return no('Enter the date and the ETD as HHMM.'); if (std < Date.now() - 36e5) return no('The ETD is in the past. Choose another date or time.'); if ([b.pax, b.cargo].some(x => x && !/^\d+$/.test(x))) return no('Passengers and cargo are whole numbers.');
    b.err = ''; b.busy = true; bGo(); await bPlan(); // the alternates belong to the booking
    try {
      const j = await BK.book({ r: b.r, ac: a, std, cs: b.cs, pax: b.pax, cargo: b.cargo, net: b.net, route: b.d?.route?.r });
      b.done = { id: j.id, r: b.r, cs: j.callsign || b.r.cs, reg: a.reg, std, block: b.sta0, len: b.len, route: b.d?.route?.r || '', pax: j.passengers ?? (b.pax ? +b.pax : null), cargo: j.cargo ?? (b.cargo ? +b.cargo : null), a: b.a || '', b: b.b || '', sb: b.d?.sb || { type: a.type, orig: b.r.from, dest: b.r.to, units: 'KGS' } }; BK.keep(b.done); b.busy = false; toast('Flight booked in vAMSYS'); rGo({}); rSync(); if (useVa()) loadVa();
    } catch (e) { no(e.status === 403 ? BK.why(e) : 'Not booked: ' + BK.why(e)); }
  }
};
function bInput(ev) {
  const e = ev.target, k = e.dataset?.b, f = e.dataset?.f, b = RV.book; if (!k && !f) return;
  if (f) { bF[f] = e.value; clearTimeout(bInput.t); bInput.t = setTimeout(() => { const l = $('#bl'); if (l) l.innerHTML = bRows(); }, f === 'q' ? 200 : 0); return; }
  if (!b) return; b[k] = k === 'ai' ? +e.value : e.value.trim(); if (!['day', 'etd', 'ai'].includes(k)) return;
  const std = bStd(b); if (std && $('#bt')) { const x = document.createElement('div'); x.innerHTML = bPage(); $('#bt').innerHTML = x.querySelector('#bt').innerHTML; } clearTimeout(bInput.t); bInput.t = setTimeout(bPlan, 700);
}
if (typeof ROSTER_PLANS !== 'undefined') { // home page only
  document.addEventListener('input', bInput);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && RV.book?.done?.open && !$('#roster').hidden) bLink(true); }); // back from SimBrief
}
