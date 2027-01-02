// Crew Roster: random duties for at least 30 days ahead, made by itself when the page opens, within the limits of OM Part A chapter 7. Past days follow the PIREPs, bookings of the pilot replace the plan.
'use strict';
const RKEY = 'ijv-roster-1', R_M = 6e4, R_H = 36e5, R_D = 864e5, WIB = 7 * R_H;
// ---- timetable (rosterdata.js) ----
const rRot = (ac, l) => l.split(',').map(y => { const [no, f, t, d, b] = y.split(' '); return { no: +no, f, t, d: +d, b: +b, ac }; });
const R_ROT = ROSTER_PLANS.map(p => p.split('/').map(x => rRot(...x.split(';')))), R_WEEK = ROSTER_WEEK.split('\n').map(x => { const [days, ac, l] = x.trim().split(';'); return { days, rot: rRot(ac, l) }; });
// Rotations of a day: narrow-body from the two plans in turn, wide-body from the weekly timetable
const R_PAS = ROSTER_PAS.map(p => p.split('/').map(x => rRot(...x.split(';'))));
const R_DAY = {}, rRots = d => R_DAY[d] ||= (() => { const w = String((d + 3) % 7 + 1); return [...R_PAS[d % 3], ...R_ROT[d % 2].filter(x => ['738', '7M8'].includes(x[0].ac)).map(x => x.filter(l => (ROSTER_DAYS[l.no + l.f] || ROSTER_DAYS[l.no] || w).includes(w))).filter(x => x.length), ...R_WEEK.filter(x => x.days.includes(w)).map(x => x.rot)]; })();
const R_LEGS = [...R_WEEK.map(x => x.rot), ...R_ROT.flat(), ...R_PAS.flat()].flat(); // all flights, to find the route of a booking by its number
const R_DEP = new Set(R_LEGS.map(l => l.f)), R_AWAY = 10 * R_D; // stations with a way home; after ten days the pilot is taken to be in Jakarta again
const R_SLIP = ['AMS'], R_VER = 10; // stations where the crew waits for days; R_VER: a new timetable makes the stored rosters again, once
const R_FLEET = { 737: ['Boeing 737', ['738', '7M8']], 330: ['Airbus A330', ['333', '339']], 777: ['Boeing 777', ['773', '777']], 320: ['Airbus A320', ['320']] };
// Airlines of the roster (user, 2027-01-02): the pilot chooses airline and aircraft type; call sign, flight number and fleets of each
const R_AIR = { GIA: ['Garuda Indonesia', 'GA', ['737', '330', '777']], PAS: ['Pelita Air', 'IP', ['320']] }, rOf = l => l.ac === '320' ? 'PAS' : 'GIA', rFa = fleet => fleet === '320' ? 'PAS' : 'GIA', rWide = fleet => fleet === '330' || fleet === '777', rAl = cs => /^(PAS|IP\d)/.test(cs || '') ? 'PAS' : /^(GIA|GA\d)/.test(cs || '') ? 'GIA' : '', rNr = l => R_AIR[rOf(l)][1] + l.no;
const R_TYPE = { 738: 'Boeing 737-800', '7M8': 'Boeing 737-8', 333: 'Airbus A330-300', 339: 'Airbus A330-900', 773: 'Boeing 777-300ER', 777: 'Boeing 777-300ER', 320: 'Airbus A320-200' };
const R_AP = Object.fromEntries(ROSTER_AIRPORTS.trim().split('\n').map(x => { const [i, c, n] = x.split(','); return [i, { i, c, n }]; })), R_IC = Object.fromEntries(Object.values(R_AP).map(a => [a.c, a]));
const rAp = x => R_AP[x] || R_IC[x] || { i: x || '?', c: x || '', n: CITIES[x] || (x ? x : 'Not known yet') };
const rOff = (x, ms) => { const z = zoneOf(rAp(x).c); return z ? zoneMin(z, ms) : 0; }; // minutes ahead of UTC at an aerodrome
const rLt = (x, ms) => hm(ms, rOff(x, ms)), rDay = ms => Math.floor((ms + WIB) / R_D), rMs = d => d * R_D - WIB; // the calendar uses days in Jakarta time
const rYm = ms => new Date(ms + WIB).toISOString().slice(0, 7), rMonth = ym => { const [y, m] = ym.split('-').map(Number); return [Date.UTC(y, m - 1, 1) / R_D, Date.UTC(y, m, 1) / R_D - 1]; }, rNext = (ym, n) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const rSum = (l, f) => l.reduce((a, x) => a + f(x), 0), rBlk = l => rSum(l, x => x.dh ? 0 : x.sta - x.std) /* flight time; a deadhead sector (dh) is duty, not flight time */, rDur = ms => { const m = Math.round(ms / R_M); return Math.floor(m / 60) + ':' + p2(m % 60); }, rDurT = ms => { const m = Math.round(ms / R_M); return (m >= 60 ? Math.floor(m / 60) + 'h ' : '') + m % 60 + 'min'; };
const rDate = (ms, x, o = { day: 'numeric', month: 'short' }) => new Date(ms + (x ? rOff(x, ms) * R_M : WIB)).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });

// ---- limits, OM Part A chapter 7 ----
// Crew needed for a duty: 2 pilots, 3 or 4 (four only with a bunk: wide-body, at most three sectors). 0 = not allowed. The plan stays one hour below the FDT limit.
const rFdt = d => d.end - d.rep;
function rCrew(legs, rep, wide) {
  const ft = rBlk(legs), me = legs.some(l => ['JED', 'MED'].includes(l.from) || ['JED', 'MED'].includes(l.to)) /* Middle East: never less than three (user) */, fdt = legs.at(-1).sta + 30 * R_M - rep, h = R_H;
  if (ft <= 9 * h && fdt <= 13 * h && !me) return 2; if (ft <= 12 * h && fdt <= 15 * h && (wide || legs.length < 3)) return 3;
  return wide && legs.length < 4 && ft / 2 <= 14 * h && fdt <= 19 * h ? 4 : 0;
}
// Rest hour minimum (RHM), from the end of a duty to the next report: 9 h of rest and 30 min of local transport each way, which is not rest. 3 pilots: length of the duty, at least 12 h, and 2 h more.
// 4 pilots: length of the duty; back at base twice the hours flown since the last rest there (flown). A landing at 21:00 thus allows a departure at 08:30 at the earliest.
const RHM = 10 * R_H;
function rRest(d, home, flown = 0) { const c = d.crew || 2; return c === 2 ? RHM : c === 3 ? Math.max(14 * R_H, rFdt(d)) : Math.max(12 * R_H, rFdt(d), home ? 2 * flown : 0); }
// Does a new item keep the limits together with the duties already there? '' or the reason
function rCheck(list, cand, far = true) {
  if (!cand.length) return ''; const s = cand[0].rep, e = cand.at(-1).end, near = [...list.filter(d => d.end > s - 9 * R_D && d.rep < e + 9 * R_D), ...cand].sort((a, b) => a.rep - b.rep), isNew = new Set(cand);
  if (list.some(d => d.rep < e && d.end > s)) return 'it overlaps with another duty'; // also a duty inside the night stop of a pattern
  for (let i = 1; i < near.length; i++) { const a = near[i - 1], b = near[i]; if ((isNew.has(a) || isNew.has(b)) && b.rep - a.end < (a.rest || RHM)) return b.rep < a.end ? 'it overlaps with another duty' : 'the rest would be too short'; }
  let run = near[0].rep; for (let i = 0; i < near.length; i++) { if (i && near[i].rep - near[i - 1].end >= R_D) run = near[i].rep; if (near[i].end - run >= 5 * R_D && near[i].end > s && run < e) return 'there would be no 24 hours free in 7 days'; }
  const over = (l, h, lim) => { const L = l.flatMap(d => (d.legs || []).filter(x => !x.dh).map(x => ({ ...x, crew: d.crew || 2 }))), w = h * R_H; return L.some(x => { const from = x.sta - w; if (x.sta <= s || from >= e) return false; const m = typeof lim === 'function' ? lim(x.crew) : lim; return m && rSum(L, y => y.sta > x.sta ? 0 : Math.max(0, y.sta - Math.max(y.std, from))) > m * R_H; }); };
  if (over(near, 24, c => ({ 2: 9, 3: 12 })[c])) return 'the flight time in 24 hours would be too high'; if (over(near, 168, c => c === 2 ? 30 : 0)) return 'more than 30 flight hours in 7 days';
  for (const d of cand) if (d.crew === 3 && near.some(n => n.rep > d.end && n.rep - d.end < 18 * R_H) && (rBlk(near.flatMap(n => n.legs || []).filter(x => x.sta <= d.end && x.std > d.end - 2 * R_D)) >= 20 * R_H || rBlk(near.flatMap(n => n.legs || []).filter(x => x.sta <= d.end && x.std > d.end - 3 * R_D)) >= 24 * R_H)) return 'the rest would be too short';
  if (!far) return ''; const all = [...list, ...cand];
  for (const ym of new Set(cand.flatMap(d => (d.legs || []).map(x => rYm(x.std))))) if (rBlk(all.flatMap(d => d.legs || []).filter(x => rYm(x.std) === ym)) > 110 * R_H) return 'more than 110 flight hours in the month';
  return over(all, 720, 120) ? 'more than 120 flight hours in 30 days' : over(all, 2160, 300) ? 'more than 300 flight hours in 90 days' : over(all, 8760, 1050) ? 'more than 1 050 flight hours in 12 months' : '';
}

// Days off after coming home (user): two when the way out had a night flight (it leaves between 20:00 and 04:00 and lands in the morning, local times) and a night stop followed; one after any other flight with more than two pilots.
const rNight = l => { if (l.dh) return false; const h = (x, ms) => ((ms / R_M + rOff(x, ms)) % 1440 + 1440) % 1440 / 60, a = h(l.from, l.std), b = h(l.to, l.sta); return (a >= 20 || a < 4) && b >= 4 && b <= 12 && l.sta - l.std >= 3 * R_H; };
const rFree = (d, prev) => { // d: duty that ends in Jakarta, prev: the duties of the pilot
  const p = prev.filter(x => x.legs?.length && x.end <= d.rep && x.end > d.rep - R_AWAY).sort((a, b) => b.rep - a.rep); let c = d; for (const x of p) { if (c.legs[0].from === 'CGK') break; if (x.legs.some(rNight)) return 2; c = x; } return d.crew > 2 ? 1 : 0;
};
const rOwed = (acc, day) => acc.some(d => { const n = day - rDay(d.end); return n > 0 && n < 3 && d.legs?.at(-1)?.to === 'CGK' && n <= rFree(d, acc); });

// After a duty that brings the pilot home to Jakarta late (it ends between 21:00 and 04:00 WIB) the next day is off, or its duty begins in the evening, with the report at 16:00 at the earliest (user)
const R_EVE = 16, rEve = d => { const h = (d.end + WIB) % R_D / R_H; return d.legs?.at(-1)?.to === 'CGK' && (h >= 21 || h < 4) ? rMs(rDay(d.end - 4 * R_H) + 1) + R_EVE * R_H : 0; }, rLate = (a, b) => b.rep > a.rep && b.rep < rEve(a);

// ---- making a roster ----
function rRnd(seed) { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// One pattern from Jakarta back to Jakarta, or null. The crew stays on the rotation of an aircraft; sometimes it leaves it earlier, after any sector. Away from base that is a night stop (RON),
// and after the minimum rest the crew takes over another aircraft there. Flights that need more than two pilots (Jeddah, Amsterdam, Tokyo ...) always end with a night stop.
// Boeing 737 (user, 2027-01-01): 2.3 sectors a day on average, at most four; 40 % of the duties from Jakarta and 30 % of those
// from another station end with a night stop. R_SEC: sum of the chances of 1, 2, 3 and 4 sectors, from Jakarta and from a night stop. The crew stays with its aircraft; in 20 % of the turnarounds in Jakarta, never
// elsewhere, it goes on with another one after 60 to 145 min. After a night stop it takes any aircraft, 14 h after the landing at the earliest. At home there are 16 h or more between landing and departure (R_HOME),
// and few duties end there late in the evening. The day after a flying day is less often a flying day again (R_NEXT; about one in two; user, 2027-01-02). Wide-body crews change in 15 % of the turnarounds (R_SWAP), to the flight that comes closest to 60 min.
const R_LONG = 165, R_WAIT = 100, R_SWAP = [.15, .85], R_SEC = [[.13, .46, .77, 1], [.18, .42, .97, 1]], R_RON = 14, R_SECP = [[.06, .18, .68, 1], [.06, .2, 1, 1]] /* Pelita Air, from 94 whole duties of 28 to 31 December 2026: 2.6 sectors on average, 44 % of the duties from Jakarta end with a night stop, and the crew never changes its aircraft during a duty */, R_HOME = 16, R_NEXT = .4;
const rNear = (a, b) => b.rep > a.rep && !!a.legs?.length && !!b.legs?.length && a.legs.at(-1).to === 'CGK' && b.legs[0].std - a.legs.at(-1).sta < R_HOME * R_H; // too little time at home between two planned 737 duties
// Bandung: three sectors, Jakarta - Denpasar - Bandung - Denpasar, with the night stop in Denpasar (user). The next day may start with Denpasar - Bandung - Denpasar and go on to Jakarta.
const rBdo = legs => legs.length > 2 && legs.at(-1).from === 'BDO'; // the duty ends here
// After a day with five sectors or more the next day has one or two (user)
const rFull = (a, b) => a.legs?.length > 4 && b.legs?.length > 2 && b.rep > a.rep && rDay(b.legs[0].std) - rDay(a.legs[0].std) < 2;
// The same route on two days in a row is rare (user): R_SAME is the chance that a day may repeat the route of the day before or after
const R_SAME = .2, rWay = d => d.legs.map(l => l.from).join('-') + '-' + d.legs.at(-1).to;
function rSame(a, b) { return !!a.legs?.length && !!b.legs?.length && Math.abs(rDay(b.legs[0].std) - rDay(a.legs[0].std)) === 1 && rWay(a) === rWay(b); }
// Deadheading (user): the crew travels as passengers. Wide-body crews that come back from abroad to Denpasar do not go abroad again: they fly home as passengers on the same day (R_DHC, when the duty stays
// within 14 h), or stop there for the night and go home the next day, on a flight of the own fleet or as passengers. Some patterns start with a deadhead sector to Denpasar, for the flights that begin there (R_DHO).
const R_DHC = .5, R_DHO = .2, rInd = x => /^W[AI]/.test(rAp(x).c);
function rDead(f, t, a, b, any) { // any: also on flights of the other airline
  // flights of any fleet from f to t that leave at a or later and arrive by b
  const o = []; for (let d = rDay(a) - 1; d <= rDay(b); d++) for (const rot of rRots(d)) if (any || rot[0].ac !== '320') for (const l of rot) { const std = rMs(d) + l.d * R_M, sta = std + l.b * R_M; if (l.f === f && l.t === t && std >= a && sta <= b && !o.some(x => x.no === l.no && x.std === std)) o.push({ no: l.no, from: f, to: t, std, sta, ac: l.ac, dh: 1 }); }
  return o.sort((x, y) => x.std - y.std);
}
function rTrip(fleet, day, r, maxDays, at = 'CGK', t0 = 0) { // at, t0: where the pilot is and from when, after a flight that ended away from Jakarta
  const wide = rWide(fleet), turn = (wide ? 60 : 45) * R_M, duties = [], occ = (l, d) => ({ no: l.no, from: l.f, to: l.t, std: rMs(d) + l.d * R_M, sta: rMs(d) + (l.d + l.b) * R_M, ac: l.ac }); let t = Math.max(rMs(day) + 90 * R_M, t0), flown = 0, go = wide && at !== 'CGK' && rInd(at); // go: the next duty is the way home
  for (let n = 0; n < 6; n++) {
    const c = []; for (let d = rDay(t) - 1; d <= rDay(t) + (!n ? 1 : wide ? 6 : 2); d++) for (const rot of rRots(d)) if (R_FLEET[fleet][1].includes(rot[0].ac)) rot.forEach((l, k) => { const std = occ(l, d).std; if (l.f === at && std >= t && std < t + (!n ? (t0 && at === 'CGK' ? 8 : 24) : wide ? 144 : 20) * R_H) c.push({ rot, k, d, std, first: !rot.slice(0, k).some(x => x.f === at) }); });
    c.sort((a, b) => a.std - b.std);
    if (go) {
      const h = c.find(x => x.rot[x.k].t === 'CGK' && x.std < t + 16 * R_H); if (h) c.splice(0, c.length, h);
      else { const l = rDead(at, 'CGK', t, t + 18 * R_H).slice(0, 4), x = l[Math.floor(r() * l.length)]; if (!x || rDay(x.sta + 30 * R_M) - day >= maxDays) return null; duties.push({ rep: x.std - 60 * R_M, end: x.sta + 30 * R_M, crew: 2, rest: RHM, legs: [x] }); return duties; }
    }
    if (!c.length) return null;
    const pre = []; if (!n && wide && at === 'CGK' && r() < R_DHO) for (let d = rDay(t) - 1; d <= rDay(t) + 1; d++) for (const rot of rRots(d)) if (R_FLEET[fleet][1].includes(rot[0].ac)) rot.forEach((l, k) => {
      const std = occ(l, d).std; if (l.f === 'CGK' || !rInd(l.f) || rInd(l.t) || std < t || std >= t + 24 * R_H) return; const dh = rDead('CGK', l.f, t, std - 75 * R_M).at(-1); if (dh && std - dh.sta < 5 * R_H) pre.push({ x: { rot, k, d, std }, dh });
    });
    const lead = pre[Math.floor(r() * pre.length)];
    // After a long flight the crew takes the first flight home after the rest. Longer than 36 h only where there is no daily service at all (Amsterdam): there it waits for the next aircraft.
    if (n && wide) { const f = c[0].std, home = c.find(x => x.rot[x.k].t === 'CGK' && x.std < f + 12 * R_H); if (f - duties.at(-1).end > 36 * R_H && !R_SLIP.includes(at)) return null; c.splice(0, c.length, home || c[0]); }
    const own = c.filter(x => x.first), q = r(), base = at === 'CGK', sec = (fleet === '320' ? R_SECP : R_SEC)[base ? 0 : 1].findIndex(y => q < y) + 1, late = c.filter(x => { const h = (x.std + WIB) % R_D / R_H; return h >= 14 || h < 3 || x.rot[x.k].b >= R_LONG; }), from = !wide ? base && sec === 1 && late.length ? late : c : !n && own.length && r() < .75 ? own : c, x = lead ? lead.x : from[Math.floor(r() ** (wide ? n ? 2 : 1 : 1.5) * from.length)], legs = lead ? [lead.dh] : [], rep = lead ? lead.dh.std - 90 * R_M : x.std - (at === 'CGK' ? 90 : 60) * R_M;
    const easy = !wide && !n && at === 'CGK' && t0 > 0 || !wide && duties.at(-1)?.legs.length > 4 && rDay(x.std) - rDay(duties.at(-1).legs[0].std) < 2, goal = wide ? 4 : easy ? (q < .5 ? 1 : 2) : sec; let { rot, k, d: dd } = x;
    for (;;) {
      legs.push(occ(rot[k], dd)); const last = legs.at(-1); at = last.to; if (!wide && rBdo(legs)) break; if (at !== 'BDO' && legs.length >= goal || wide && r() < .12) break;
      const fits = (l, e, a, b) => { const y = occ(l, e), gap = (y.std - last.sta) / R_M; return l.f === at && gap >= a && gap <= b && (l.t !== 'BDO' || legs.length < 2) && rCrew([...legs, y], rep, wide) === 2 ? gap : 0; };
      const own = rot[k + 1] && fits(rot[k + 1], dd, wide ? 60 : 35, at === 'CGK' ? R_WAIT : 180), swap = fleet === '320' ? false : wide ? r() < R_SWAP[own ? 0 : 1] : at === 'CGK' && r() < (own ? .1 : 1); if (own && !swap) { k++; continue; } if (!swap) break;
      const o = []; for (const e of [dd, dd + 1]) for (const w of rRots(e)) if (w !== rot && R_FLEET[fleet][1].includes(w[0].ac)) w.forEach((l, i) => { const gap = wide ? fits(l, e, turn / R_M, R_WAIT) : fits(l, e, 60, 145); if (gap) o.push({ rot: w, k: i, dd: e, gap }); });
      if (!o.length) { if (own) { k++; continue; } break; }
      const home = o.filter(y => y.rot[y.k].t === 'CGK'), s = legs.length >= goal - 1 && home.length ? home : o, m = Math.min(...s.map(y => y.gap)), near = s.filter(y => !wide || y.gap <= m + 5); ({ rot, k, dd } = near[Math.floor(r() * near.length)]);
    }
    if (at === 'BDO') return null; if (!wide && !easy && !rBdo(legs) && legs.length !== goal) return null; // not the number of sectors drawn, try another one
    if (!wide && !easy && at === 'CGK' && rEve({ end: legs.at(-1).sta + 30 * R_M, legs }) && r() < .75) return null; // few duties end late at home
    const d = { rep, end: legs.at(-1).sta + 30 * R_M, crew: rCrew(legs, rep, wide), legs }; if (!d.crew) return null;
    if (wide && at !== 'CGK' && rInd(at) && legs.some(l => !l.dh && !rInd(l.from))) { go = true; const x = r() < R_DHC && rDead(at, 'CGK', legs.at(-1).sta + 75 * R_M, rep + 13.5 * R_H)[0]; if (x) { legs.push(x); d.end = x.sta + 30 * R_M; at = 'CGK'; } }
    flown += rBlk(legs); d.rest = rRest(d, at === 'CGK', flown); duties.push(d);
    if (rDay(d.end) - day >= maxDays) return null; if (at === 'CGK') return duties; t = wide ? d.end + d.rest + 60 * R_M : Math.max(d.end + d.rest + 60 * R_M, legs.at(-1).sta + R_RON * R_H);
  }
  return null;
}
// Ground activities: the sessions of OM Part D 5.1.1: name, hours, months until it comes back, fleets (blank = all). Change both together.
const R_COURSE = [['Aviation Security (AVSEC)', 4, 12], ['Crew Resource Management (CRM)', 4, 12], ['CRM with Cabin Crew', 4, 36], ['CRM with Flight Dispatchers', 4, 36], ['Dangerous Goods', 4, 24], ['Emergency and Safety Equipment', 4, 12], ['Emergency Evacuation and Coordination', 8, 24], ['Safety Management System (SMS)', 2, 24],
  ['Windshear and Adverse Weather', 5, 12], ['Low Visibility Operations (LVO) and CAT II/III', 2, 12], ['Terrain Awareness, CFIT and ALAR', 2, 12], ['Upset Recovery, TCAS and Incapacitation', 3, 36], ['Performance Based Navigation (PBN)', 2, 12], ['ETOPS', 1, 12, '330 777'], ['Aircraft Systems and Procedures', 4, 6], ['Aircraft Performance', 2, 12],
  ['Route and Aerodrome Qualification', 4, 12], ['English Language Proficiency', 4, 36], ['Simulator: Proficiency Check', 4, 6], ['Simulator: LOFT', 4, 12], ['Medical Examination', 4, 6]];
const rCourse = (list, at, fleet, r, max = 8) => { const l = R_COURSE.filter(c => c[1] <= max && (!c[3] || c[3].includes(fleet)) && !list.some(d => d.name === c[0] && Math.abs(d.rep - at) < c[2] * 28 * R_D)); return l[Math.floor(r() * l.length)]; }; // one that is due; list: duties of the pilot
function rMake(from, d1, fleet, seed, busy) { // new items for the days from ... d1; busy: duties and flights that stay
  const r = rRnd(seed), out = [], acc = [...busy], goal = (58 + r() * 24) * (d1 - from + 1) / 31 * R_H; let hours = rBlk(busy.flatMap(d => d.legs || []).filter(l => l.std >= rMs(from) && l.std < rMs(d1 + 1))), gnd = 0, day = from, streak = 0, max = 3 + Math.floor(r() * 3);
  const put = (k, duties, more = {}) => { out.push({ id: seed + '-' + out.length, k, s: duties[0].rep, e: duties.at(-1).end, duties, ...more }); acc.push(...duties); };
  const ground = (k, name, a, h) => { const s = rMs(day) + a * R_H, d = [{ rep: s, end: s + h * R_H, rest: 12 * R_H, name }]; if (rDay(d[0].end - 1) > d1 || rCheck(acc, d, false) || acc.some(a => rLate(a, d[0]))) return false; put(k, d, { name }); return true; };
  while (day <= d1) {
    if (streak >= max) { day += 2 + (r() < .35 ? 1 : 0); streak = 0; max = 3 + Math.floor(r() * 3); continue; }
    // No new duty on a day with a flight of the pilot, nor on the days off after a long flight has come home
    if (acc.some(d => rDay(d.rep) <= day && rDay(d.end - 1) >= day) || rOwed(acc, day)) { day++; streak = 0; continue; }
    // A flight that ended away from Jakarta: wait for the booked flight from there, otherwise the next duty starts there
    const legs = acc.flatMap(d => (d.legs || []).map(l => ({ ...l, ok: d.end + (d.rest || RHM) + 60 * R_M }))).sort((a, b) => a.std - b.std), last = legs.filter(l => l.sta < rMs(day + 1)).at(-1), away = last && last.to !== 'CGK' && R_DEP.has(last.to) && last.sta > rMs(day) - R_AWAY ? last : null;
    if (away && legs.some(l => l.std > away.sta && l.from === away.to && l.std < rMs(day + 5))) { day++; streak = 0; continue; }
    const x = out.length && !away ? r() : 0, n0 = out.length, twice = r() < R_SAME, eve = away ? 0 : Math.max(0, ...acc.filter(d => d.rep < rMs(day)).map(rEve)); // drawn once a day, not for every try
    if (x < (!rWide(fleet) && streak && !away && out.at(-1).k === 'fly' ? R_NEXT : .7) && (hours < goal || away)) for (let i = 0; i < 60; i++) { const kin = R_AIR[rFa(fleet)][2], fl = away && i > 19 ? kin[i % kin.length] : fleet, t = rTrip(fl, day, r, Math.min(rWide(fl) ? 7 : 4, d1 - day + 1), away?.to, away ? away.ok : eve > rMs(day) ? eve + 90 * R_M : 0); if (t && !rCheck(acc, t) && (twice || !t.some(b => [...acc, ...t].some(a => rSame(a, b)))) && !acc.some(d => rLate(d, t[0]) || rLate(t.at(-1), d) || rFull(d, t[0]) || rFull(t.at(-1), d) || !rWide(fl) && (rNear(d, t[0]) || rNear(t.at(-1), d)) || !away && d.rep > t.at(-1).end && rDay(d.rep) - rDay(t.at(-1).end) <= rFree(t.at(-1), t))) { put('fly', t); hours += rBlk(t.flatMap(d => d.legs)); break; } }
    if (out.length === n0 && away && !R_LEGS.some(l => l.f === away.to && rOf(l) === rFa(fleet))) { const s = Math.max(away.ok, rMs(day) + 90 * R_M), h = rDead(away.to, 'CGK', s, s + 24 * R_H, true)[0], t = h && [{ rep: h.std - 60 * R_M, end: h.sta + 30 * R_M, crew: 2, rest: RHM, legs: [h] }]; if (t && rDay(t[0].end - 1) <= d1 && !rCheck(acc, t)) { put('fly', t); day = rDay(t[0].end - 1) + 1; streak = 0; continue; } } // the airline does not fly from there: home as a passenger
    if (out.length === n0 && away) { day++; continue; }
    if (out.length === n0 && x > .84 && gnd < 3) { const c = rCourse(acc, rMs(day), fleet, r); if (c && ground('gnd', c[0], 8, c[1])) gnd++; }
    if (out.length === n0 && r() < .3) ground('rsv', 'Reserve at the airport', r() < .5 ? 5 : 12, 6);
    if (out.length === n0 && r() < .8) ground('sby', 'Standby at home', r() < .7 ? 9 : 21, 12);
    if (out.length === n0) { day++; streak = 0; continue; }
    const next = rDay(out.at(-1).e - 1) + 1; streak += next - day; day = next;
  }
  return out;
}

// ---- data of the pilot, one record per IJV ID in this browser ----
const RDB = () => read(RKEY) || {}, rGet = () => ({ fleet: '737', pos: 'FO', cov: {}, plan: [], log: [], book: [], ap: {}, at: 0, ...RDB()[ijvId()] });
function rPut(o) { const all = RDB(), id = ijvId(); if (!id) return false; all[id] = { ...rGet(), ...o }; try { localStorage.setItem(RKEY, JSON.stringify(all)); SYNC.touch(); return true; } catch (e) { toast('Data could not be saved in this browser'); return false; } }
// The roster covers at least the next 30 days, by whole months. A month is made once; the pilot can make it again or remove it. Duties that had to give way to a booking are replaced.
function rAuto(now = Date.now()) {
  let R = rGet(), made = 0; const t = rDay(now) + 1, id = ijvId(), was = {}; if (!id) return;
  const f0 = R.fleet, last = [...R.book, ...R.log].filter(x => rAl(x.callsign) && x.std).sort((a, b) => b.std - a.std), l0 = last[0], kind = x => { const n = R_LEGS.find(l => l.no === rNo(x.callsign) && rOf(l) === rAl(x.callsign))?.ac; return Object.keys(R_FLEET).find(k => R_FLEET[k][1].includes(n)); };
  if (!R.pick) R.fleet = last.map(kind).find(Boolean) || R.fleet; // the fleet of the latest flight, until the pilot chooses
  // The roster follows the airline of the last booking or flight (user, 2027-01-02). R.air = the one looked at last, so a choice under Request stays until the next booking
  const neu = l0 && !(R.air && R.air[0] === l0.callsign && Math.abs(R.air[1] - l0.std) < R_D); if (neu && R.air && rAl(l0.callsign) !== rFa(R.fleet)) R.fleet = kind(l0) || R_AIR[rAl(l0.callsign)][2][0]; if (neu) R.air = [l0.callsign, l0.std];
  const flip = rFa(R.fleet) !== rFa(f0); // the coming duties are made again for the other airline
  const mend = !flip && R.v > 2 && R.v < R_VER && R.fleet !== '737' /* version 9: the 737 duties are all made again */, all = R.plan.filter(p => !p.x && p.k === 'fly').flatMap(p => p.duties), again = p => { const l = p.duties.flatMap(d => d.legs), k = l.findIndex(x => !rInd(x.from) && rInd(x.to) && x.to !== 'CGK'); return k >= 0 && !['738', '7M8', '320'].includes(l[k].ac) && l.slice(k + 1).some(x => !rInd(x.to)); }, old = mend ? R.plan.filter(p => !p.x && p.k === 'fly' && rDay(p.s) >= t && again(p) || !p.x && p.k === 'fly' && rDay(p.s) >= t && p.duties.some(b => all.some(a => rFull(a, b) || R.v < 6 && a.rep < b.rep && rSame(a, b))) || !p.x && p.k === 'fly' && rDay(p.s) >= t && p.duties.some(d => d.legs.some((l, n) => l.from === 'BDO' && (n !== d.legs.length - 1 && n > 1 || n > 2) || l.to === 'BDO' && n === d.legs.length - 1))) : []; // from version 3 on only the duties that break the rules of rBdo, rFull and rSame, or go abroad twice (again), are made again
  if (mend) R.plan = R.plan.filter(p => !old.includes(p)); else if (flip || R.v !== R_VER) { R.cov = { ...R.cov }; for (const [ym, c] of Object.entries(R.cov)) if (c[1] >= t) { was[ym] = c[0]; delete R.cov[ym]; } R.plan = R.plan.filter(p => p.x || rDay(p.s) < t); }
  const add = (a, b, k) => { const x = rMake(a, b, R.fleet, id + '-' + k + now.toString(36), rModel(R, now).acc); R.plan = [...R.plan, ...x]; made += x.length; };
  for (const p of R.plan) if (mend && p.k === 'gnd' && !p.x && p.s > now) { const c = R_COURSE.find(x => x[0] === p.duties[0].name) || rCourse(R.plan.flatMap(x => x.duties), p.s, R.fleet, rRnd(p.id), (p.e - p.s) / R_H); if (c) { p.name = p.duties[0].name = c[0]; p.e = p.duties[0].end = p.s + c[1] * R_H; } } // names and lengths of an older list
  old.forEach((p, n) => add(rDay(p.s), rDay(p.e - 1), 'b' + n));
  let holes = 0; for (let n = 0; n < 4; n++) {
    const m = rModel(R, now), out = m.gone.filter(g => !g.p.x && g.p.s > now); if (!out.length) break; holes++;
    const ids = new Set(out.map(g => g.p.id)), end = Math.max(...Object.values(R.cov).map(c => c[1])); let a = Math.min(...out.map(g => rDay(g.p.s))), b = Math.max(...out.map(g => rDay(g.p.e - 1)));
    const lost = out.filter(g => g.back); if (lost.length) { const s = Math.min(...lost.map(g => rDay(g.p.s))); b = Math.max(b, s + 8); a = Math.min(a, ...lost.map(g => g.back)); for (const i of m.items) if (!i.own && !i.cut && i.s > now && rDay(i.s) >= s && rDay(i.s) <= s + 7 && !i.duties.some(d => d.legs?.some(l => l.bk))) { ids.add(i.id); b = Math.max(b, rDay(i.e - 1)); } } // the way home comes first, the duties of that week are made again
    R.plan = R.plan.filter(p => !ids.has(p.id)); a = Math.max(t, a); b = Math.min(b, end); if (a <= b) add(a, b, 'f' + n);
  }
  for (let ym = rYm(now); ym <= rYm(now + 30 * R_D); ym = rNext(ym, 1)) { const [d0, d1] = rMonth(ym), a = Math.max(d0, t); if (R.cov[ym] || R.no?.[ym] || a > d1) continue; add(a, d1, ym); R.cov = { ...R.cov, [ym]: [was[ym] ?? a, d1] }; }
  if (made || holes || neu || flip || R.v !== R_VER) rPut({ air: R.air, plan: R.plan, cov: R.cov, fleet: R.fleet, v: R_VER });
}
// Cancelled bookings (user, 2026-12-27): the day becomes standby at home. A duty with flights that are flown or still booked is only cut; other days of a pattern that falls away get new duties
function rCanx(R, out, now = Date.now()) {
  const old = rModel(R, now), ids = new Set(out.map(b => String(b.id))), stb = new Set(), free = new Set(), today = rDay(now); R.book = R.book.filter(b => !ids.has(String(b.id)));
  for (const b of out) {
    const i = old.items.find(x => !x.own && x.duties.some(d => d.legs?.some(l => String(l.bk?.id) === String(b.id)))), leg = i?.duties.flatMap(d => d.legs || []).find(l => String(l.bk?.id) === String(b.id)), day = rDay(leg?.std || b.std); if (day < today) continue;
    const p = i && R.plan.find(x => x.id === i.id); if (p && (p.s <= now || i.duties.some(d => d.legs?.some(l => l.act || l.bk && !ids.has(String(l.bk.id)))))) { p.x = Math.min(p.x || Infinity, leg.std - 1); continue; }
    stb.add(day); for (const x of R.plan.filter(x => !x.x && (x === p || rDay(x.s) <= day && rDay(x.e - 1) >= day))) { for (let n = rDay(x.s); n <= rDay(x.e - 1); n++) free.add(n); R.plan = R.plan.filter(y => y !== x); }
  }
  for (const d of [...stb].sort((a, b) => a - b)) {
    const m = rModel(R, now); if (m.items.some(i => rDay(i.s) <= d && rDay(i.e - 1) >= d)) continue; // another flight on this day
    for (const [h, n0] of [[9, 12], [16, 12], [21, 12], [9, 8], [12, 8], [15, 8], [6, 8], [17, 6], [6, 6]]) { const s = rMs(d) + h * R_H, e = s + n0 * R_H, x = { id: `${ijvId()}-c${d}-${now.toString(36)}`, k: 'sby', name: 'Standby at home', s, e, duties: [{ rep: s, end: e, rest: 12 * R_H, name: 'Standby at home' }] }, n = rModel({ ...R, plan: [...R.plan, x] }, now); if (n.items.some(i => i.id === x.id) && n.gone.length <= m.gone.length) { R.plan = [...R.plan, x]; break; } } // the first one that keeps the rest; none = day off
  }
  const l = [...free].filter(d => d > today && !stb.has(d) && rCovered(R, d)).sort((a, b) => a - b); for (let a = 0, z; a < l.length; a = z + 1) { z = a; while (l[z + 1] === l[z] + 1) z++; R.plan = [...R.plan, ...rMake(l[a], l[z], R.fleet, `${ijvId()}-c${l[a]}${now.toString(36)}`, rModel(R, now).acc)]; }
  return { plan: R.plan, book: R.book };
}
// Jumpseat (user, 2026-12-27): vAMSYS keeps no list of jumpseats, it only changes the location of the pilot. A location other than the end of the last flight is a jumpseat; its times are an estimate: an hour after
// that flight, or now when the flight was long ago. It is an own passenger sector in the roster. The rest of a pattern that does not begin at the new place gets new duties
function rSeat(R, to, now = Date.now(), hand = false) { // to: aerodrome where the pilot is; hand: taken in the EFB. R changes; true when something is new
  const n0 = R.seat?.length || 0, at = to && rAp(to).i; R.seat = (R.seat || []).filter(s => s.std > now - 366 * R_D && !R.log.some(x => x.std >= s.t0 && x.std < s.sta)); // a PIREP filed later for the same way counts instead
  const last = [...R.log.filter(x => x.to && x.std < now).map(x => ({ id: x.id, to: rAp(x.to).i, sta: x.sta })), ...R.seat].sort((a, b) => b.sta - a.sta)[0];
  if (!last || !at || at === last.to || !hand && (now < last.sta + 10 * R_M || now > last.sta + R_AWAY)) return R.seat.length !== n0;
  const way = R_LEGS.find(l => l.f === last.to && l.t === at) || R_LEGS.find(l => l.f === at && l.t === last.to), b = (way?.b || 120) * R_M, old = now - last.sta > (hand ? 12 : 24) * R_H + b, std = old ? now - b : Math.max(last.sta, Math.min(last.sta + 60 * R_M, now - b));
  const today = rDay(now), i = rModel(R, now).items.find(x => !x.own && x.duties.some(d => d.legs?.some(l => l.act && l.act.id === last.id))), legs = i?.duties.flatMap(d => d.legs) || [], rest = legs.slice(legs.findIndex(l => l.act?.id === last.id) + 1);
  R.seat.push({ id: 'j' + Math.round(std / R_M), from: last.to, to: at, std, sta: std + b, t0: last.sta });
  if (rest.length && rest[0].from !== at && !rest.some(l => l.act || l.bk)) { R.plan = R.plan.filter(p => p.id !== i.id); const a = Math.max(today + 1, rDay(i.s)); let z = rDay(i.e - 1); while (z >= a && !rCovered(R, z)) z--; if (a <= z) R.plan = [...R.plan, ...rMake(a, z, R.fleet, `${ijvId()}-j${now.toString(36)}`, rModel(R, now).acc)]; }
  return true;
}
const rNo = cs => +(String(cs || '').match(/\d+/)?.[0] || 0);
let rBusy = false, rErr = '';
async function rSync() { // PIREPs and bookings from vAMSYS; in test mode the closed flights and the SimBrief plan of this browser
  if (rBusy || !signedIn(H)) return; rBusy = true; rErr = ''; const id = ijvId(); for (let i = 0; i < 40 && note.sb === 'Loading…'; i++) await new Promise(f => setTimeout(f, 200));
  try {
    if (VA.linked()) { const { loc, ...x } = await VA.history(rGet().ap, Date.now() - 366 * R_D, $('#roster').hidden ? 2 : 8); if (id === ijvId()) { const R = rGet(), gone = R.book.filter(b => b.std > Date.now() - 2 * R_H && !x.book.some(y => y.id === b.id) && !x.log.some(y => y.callsign === b.callsign && Math.abs(y.std - b.std) < R_D)); /* cancelled here or in vAMSYS */ if (gone.length) rPut(rCanx(R, gone)); if (loc && !x.ap[loc]) await BK.sched().then(() => { const c = Object.keys(BK.d?.ap || {}).find(i => BK.d.ap[i] === loc); if (c) x.ap[loc] = c; }, () => { /* asked again the next time */ }); if (id !== ijvId()) return void (rBusy = false);
      const N = { ...rGet(), ...x }; if (rSeat(N, x.ap[loc])) x.plan = N.plan, x.seat = N.seat; rPut({ ...x, at: Date.now() }); } }
    else { const o = H.ofp; rPut({ log: flownAll().map(f => ({ ...f, id: f.callsign + f.std, reg: f.reg })), book: o && o.sta > Date.now() - 12 * R_H ? [{ ...o, id: 'sb' }] : [], at: Date.now() }); }
  } catch (e) { rErr = e instanceof TypeError ? 'No connection to vAMSYS' : 'vAMSYS: ' + e.message; }
  rBusy = false; if (id !== ijvId()) return; rAuto(); if (!$('#roster').hidden && !RV.book && RV.tab !== 'fly') rDraw(); if ($('#home').inert) tick(); else draw();
}

// ---- what the pilot sees: plan, PIREPs and bookings together ----
function rModel(R = rGet(), now = Date.now(), alone = new Set()) { // alone: planned items that are not taken for a booking
  const same = (l, x) => l.no === rNo(x.callsign) && rAl(x.callsign) === rOf(l) && (!x.from || rAp(x.from).i === l.from) && Math.abs(x.std - l.std) < 18 * R_H, used = new Set(), items = [], gone = [];
  const log = R.log.filter(x => x.std && x.sta > x.std), book = R.book.filter(x => x.std && x.sta > x.std && x.sta > now - 12 * R_H);
  for (const p of R.plan) {
    if (p.k !== 'fly') { if (p.x) gone.push({ p, why: 'Cancelled by you' }); else items.push({ ...p }); continue; }
    const duties = p.duties.map(d => ({ ...d, legs: d.legs.map(l => {
      const near = (list, k) => list.filter(x => !used.has(k + x.id) && same(l, x)).sort((a, b) => Math.abs(a.std - l.std) - Math.abs(b.std - l.std))[0], a = near(log, 'L'); if (a) { used.add('L' + a.id); return { ...l, dh: 0, act: a, st: a.std - l.std > 15 * R_M && a.std - l.std < 6 * R_H ? 'late' : 'flown' }; }
      if (p.x && l.std > p.x) return { ...l, st: 'off' }; const b = !alone.has(p.id) && near(book, 'B'); if (b) { used.add('B' + b.id); return { ...l, dh: 0, bk: b, st: 'booked' }; } if (l.dh) return { ...l, st: 'dh' }; return { ...l, st: l.sta > now ? 'plan' : l.sta > now - R_D ? 'wait' : 'missed' };
    }) })), part = f => duties.map(d => ({ ...d, legs: d.legs.filter(f) })).filter(d => d.legs.length), off = part(l => l.st === 'off'), stay = part(l => l.st !== 'off');
    if (off.length) gone.push({ p: stay.length ? { ...p, duties: off, s: off[0].legs[0].std, e: off.at(-1).end } : p, why: 'Cancelled by you' }); if (!stay.length) continue;
    items.push({ ...p, duties: stay, s: stay[0].rep, e: stay.at(-1).legs.at(-1).sta + 30 * R_M, cut: !!off.length });
  }
  // flights of the pilot that are not in the plan: legs with less than 9 h between them are one duty
  const own = [...log.filter(x => !used.has('L' + x.id)).map(x => ({ x, act: x })), ...book.filter(x => !used.has('B' + x.id)).map(x => ({ x, bk: x }))].map(({ x, act, bk }) => { const n = rNo(x.callsign), k = R_LEGS.find(l => l.no === n && rOf(l) === rAl(x.callsign) && (!x.from || rAp(x.from).i === l.f)); return { no: n, cs: x.callsign, from: x.from ? rAp(x.from).i : k?.f || '', to: x.to ? rAp(x.to).i : k?.t || '', std: x.std, sta: x.sta, ac: k?.ac || '', reg: x.reg || '', act, bk, own: true, st: act ? 'flown' : 'booked' }; }).concat((R.seat || []).map(s => ({ no: 0, cs: 'Jumpseat', from: s.from, to: s.to, std: s.std, sta: s.sta, ac: '', reg: '', own: true, dh: 1, st: 'seat' }))).sort((a, b) => a.std - b.std);
  const groups = []; for (const l of own) { const g = groups.at(-1); if (g && l.std - g.at(-1).sta < 9 * R_H && !g.at(-1).bk === !l.bk) g.push(l); else groups.push([l]); }
  const mine = groups.map(legs => { const ft = rBlk(legs), rep = legs[0].std - (legs[0].dh ? 30 : 90) * R_M, d = { rep, end: legs.at(-1).sta + 30 * R_M, crew: ft <= 9 * R_H ? legs.some(l => /^O[^AP]/.test(rAp(l.from).c + ' ') || /^O[^AP]/.test(rAp(l.to).c + ' ')) ? 3 : 2 : ft <= 12 * R_H ? 3 : 4, legs }; d.rest = rRest(d, legs.at(-1).to === 'CGK', ft); return { id: 'o' + legs[0].std, k: 'fly', own: true, s: rep, e: d.end, duties: [d] }; });
  // A booking fits only one flight of a pattern, and another flight of the pilot stands in the way of the rest: the pattern has to go
  const clash = items.filter(i => i.k === 'fly' && i.duties.some(d => d.legs.some(l => l.bk)) && !i.duties.some(d => d.legs.some(l => l.act)) && mine.some(o => o.s < i.e && o.e + o.duties[0].rest > i.s)); if (clash.length) return rModel(R, now, new Set([...alone, ...clash.map(i => i.id)]));
  const real = i => i.duties.map(d => ({ ...d, legs: (d.legs || []).filter(l => l.st !== 'missed' && l.st !== 'wait').map(l => l.act ? { ...l, std: l.act.std, sta: l.act.sta } : l) })).filter(d => d.legs.length || i.k !== 'fly'), acc = mine.flatMap(real), keep = [];
  // Planned items must fit the own flights. What does not fit any more leaves the roster.
  for (const i of items.sort((a, b) => a.s - b.s)) {
    const hit = i.duties.some(d => (d.legs || []).some(l => l.act || l.bk)), o = mine.find(m => m.s < i.e && m.e > i.s), future = i.e > now;
    if (!hit && o) { gone.push({ p: i, why: 'Replaced by your flight ' + (o.duties[0].legs[0].cs || '') }); continue; }
    const at = !hit && i.s > now && acc.flatMap(d => d.legs || []).filter(l => l.sta <= i.s && l.sta > i.s - R_AWAY).sort((a, b) => b.sta - a.sta)[0]; // a booked flight has left the pilot at another aerodrome
    if (at && at.own && R_DEP.has(at.to) && at.to !== (i.duties[0].legs?.[0]?.from || 'CGK')) { gone.push({ p: i, why: 'Removed: you are in ' + at.to + ' on this day', back: rDay(at.sta) + 1 }); continue; }
    if (!hit && future && i.s > now) { const why = rCheck(acc, real(i)) || (rOwed(acc, rDay(i.s)) ? 'this is a day off after a night or long flight' : '') || (acc.some(d => rLate(d, i.duties[0]) || rLate(i.duties.at(-1), d)) ? 'too early after a duty that ends late in the evening' : ''); if (why) { gone.push({ p: i, why: 'Removed: ' + why }); continue; } }
    keep.push(i); acc.push(...real(i));
  }
  for (const m of mine) if (m.duties[0].legs[0].bk) { const d = real(m); m.warn = rCheck(acc.filter(x => !d.some(y => y.rep === x.rep && y.end === x.end)), d); }
  return { R, now, items: [...keep, ...mine].sort((a, b) => a.s - b.s), gone, acc };
}
const rCovered = (R, day) => Object.values(R.cov).some(([a, b]) => day >= a && day <= b);
const rOffDay = (R, day, now) => rCovered(R, day) || day < rDay(now) && !!R.log.length && day >= rDay(Math.min(...R.log.map(x => x.std))); // also a past day without a PIREP, from the first PIREP of the last 12 months on (user, 2026-12-27)

// ---- crew of a flight ----
const R_NAMES = ['Aditya Agus Andi Bagus Bayu Budi Dimas Eko Fajar Galih Hendra Ilham Indra Krisna Made Panji Reza Satria Teguh Wahyu Yoga Yusuf'.split(' '), 'Amelia Anisa Ayu Citra Dewi Dian Eka Farah Indah Intan Kartika Lestari Maya Nabila Nadia Putri Ratna Rina Sekar Tiara Wulan Zahra'.split(' '), 'Anggara Firmansyah Gunawan Hidayat Kurniawan Kusuma Mahendra Maulana Nugraha Pamungkas Permana Pradana Prasetyo Purnama Ramadhan Saputra Santoso Setiawan Utama Wibowo Wicaksono Wijaya'.split(' ')];
function rPeople(item, d, R) {
  const r = rRnd(item.id + d.rep), used = new Set(), one = w => { for (;;) { const n = R_NAMES[r() < w ? 1 : 0], x = n[Math.floor(r() * n.length)] + ' ' + R_NAMES[2][Math.floor(r() * 22)]; if (!used.has(x)) { used.add(x); return x; } } }, ac = (d.legs.find(l => !l.dh) || d.legs[0]).ac, wide = !['738', '7M8', '320', ''].includes(ac), me = ijvId() + ' (you)';
  const pilots = Array.from({ length: d.crew || 2 }, (_, i) => [i === 0 || i > 1 && i === d.crew - 1 ? 'Captain' : 'First Officer', one(.12)]); pilots[R.pos === 'CPT' ? 0 : 1][1] = me;
  return [...pilots, ...Array.from({ length: ['773', '777'].includes(ac) ? 12 : wide ? 8 : 4 }, (_, i) => [i ? 'Flight attendant' : 'Purser', one(.7)])];
}

// ---- screens ----
const RV = { tab: 'cal', day: 0, leg: null, crew: false, list: false, ask: '', ym: '', key: false, top: null };
const R_IC2 = {
  fly: '<path fill="currentColor" d="M22 12c0-1-1-1.700-2.200-1.700H15L10 3H8l2.300 7.300H5.500L3.800 8H2.300l1 4-1 4h1.500l1.700-2.300h4.800L8 21h2l5-7.300h4.800C21 13.700 22 13 22 12z"/>',
  dh: '<path d="M6.500 3.500l2 10.500h7.500a2 2 0 012 2v4.500M8.500 14l.8 3.500H18M10.500 17.500v3M11 9.500h5"/>',
  bed: '<path d="M3 5v14M3 16h18v3M21 16v-4a3 3 0 00-3-3h-7v7"/><circle cx="7" cy="11.500" r="1.800"/>', off: '<path d="M12 3.500l2.600 5.600 6 .7-4.400 4.200 1.100 6L12 17l-5.300 3 1.100-6-4.400-4.200 6-.7z"/>', sby: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5.500l3 2"/>',
  gnd: '<path d="M5 21V4M5 5h6l1.500 2H20v8h-7l-1.500-2H5"/>', rsv: '<path d="M4 20h16M6 20V9l6-5 6 5v11M10 20v-6h4v6"/>', free: '<circle cx="12" cy="12" r="8.500" stroke-dasharray="3 3"/>',
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', cal: '<rect x="3.500" y="5" width="17" height="15.500" rx="2"/><path d="M3.500 10h17M8 2.500V7M16 2.500V7"/>', stat: '<path d="M3 20.500h18M5 20v-4h3v4M10.500 20V11h3v9M16 20V5h3v15"/>', req: '<path d="M14 20.500H5v-17h9l4 4V11M8 9h6M8 13h5M20.500 13.500l-6 6-2.500.5.500-2.500 6-6z"/>', rows: '<path d="M8 6h13M8 12h13M8 18h13M3.500 6h.5M3.500 12h.5M3.500 18h.5"/>', back: '<path d="M15 4l-8 8 8 8"/>', down: '<path d="M6 9l6 6 6-6"/>', in: '<path d="M10 4h9v16h-9M3 12h11M10.500 8l4 4-4 4"/>', arr: '<path d="M4 12h15M13 6l6 6-6 6"/>', info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 7.500v.5"/>', pin: '<path d="M12 21c4-5 6-8 6-11a6 6 0 10-12 0c0 3 2 6 6 11z"/><circle cx="12" cy="10" r="2"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>'
};
const rI = (k, c = '') => `<svg class="ri ${c}" viewBox="0 0 24 24" aria-hidden="true">${R_IC2[k]}</svg>`, rFl = l => l.own ? l.cs : rNr(l);
const R_ST = { flown: 'Flown', late: 'Delayed Flight', missed: 'Not flown · 0:00', wait: 'Waiting for PIREP', booked: 'Booked', plan: '', dh: 'Deadhead', seat: 'As passenger' };
const rSym = k => k === 'rsv' ? 'sby' : k; // symbols of the user: aircraft = flight, star = day off (DO), clock = standby (STB), flag = ground activity; reserve at the airport is a kind of standby
function rCells(m) { // what each day of the calendar shows
  const C = new Map(), set = (d, v) => { const o = C.get(d); if (!o || v.w > o.w) C.set(d, v); };
  for (const i of m.items) {
    const a = rDay(i.s), b = rDay(i.e - 1); if (i.k !== 'fly') { for (let d = a; d <= b; d++) set(d, { w: d === a ? 2 : 1, ic: rSym(i.k), ap: 'CGK', i, a, b }); continue; }
    const legs = i.duties.flatMap(d => d.legs), work = legs.filter(l => !l.dh); for (let d = a; d <= b; d++) {
      const out = legs.filter(l => rDay(l.act?.std || l.std) === d), last = legs.filter(l => (l.act?.std || l.std) < rMs(d + 1)).at(-1), home = !out.length && (!last || last.to === 'CGK'); // also the evening of a report before a departure after midnight
      set(d, { w: out.length ? 4 : 3, ic: out.length && out.every(l => l.dh) ? 'dh' : out.length || home ? 'fly' : 'bed', ap: out[0]?.from || last?.to || legs[0].from, i, a, b, c: work.length && work.every(l => l.st === 'missed') || out.length && out.every(l => l.st === 'missed') ? 'miss' : out.some(l => l.st === 'late') ? 'late' : out.some(l => l.bk || l.own) ? 'mine' : '' });
    }
  }
  for (const g of m.gone) for (let d = rDay(g.p.s); d <= rDay(g.p.e - 1); d++) set(d, { w: 0, ic: 'free', ap: 'Free', g });
  const L = m.items.flatMap(i => i.duties.flatMap(d => d.legs || [])).filter(l => l.st !== 'missed').sort((a, b) => a.std - b.std); L.forEach((l, n) => { const x = L[n + 1]; if (x && l.to && l.to !== 'CGK' && x.from === l.to && x.std - l.sta < 7 * R_D) for (let d = rDay(l.sta) + 1; d < rDay(x.std); d++) set(d, { w: .5, ic: 'bed', ap: l.to }); });
  return C;
}
// Totals of a month (Jakarta time): the roster with its scheduled times, bookings and own flights included, and what was flown by the PIREPs. Duty = flight duty with its deadhead sectors, report to 30 min after the last landing; standby and ground activities are not counted.
function rMon(m, ym) {
  const o = { ft: 0, ld: 0, dt: 0 }, a = { ft: 0, ld: 0, dt: 0 }, inM = x => rYm(x) === ym;
  for (const d of m.items.filter(i => i.k === 'fly').flatMap(i => i.duties)) {
    if (inM(d.legs[0].std)) o.dt += d.end - d.rep; for (const l of d.legs) if (!l.dh && inM(l.std)) { o.ft += l.sta - l.std; o.ld++; }
    const f = d.legs.filter(l => l.act).map(l => l.act).sort((x, y) => x.std - y.std); let s = f[0]?.std - (d.legs[0].std - d.rep);
    f.forEach((x, n) => { if (inM(x.std)) { a.ft += x.sta - x.std; a.ld++; } const y = f[n + 1]; if (y && y.std - x.sta < 9 * R_H) return; if (inM(x.std)) a.dt += x.sta + 30 * R_M - s; if (y) s = y.std - R_H; });
  }
  const box = (t, v) => `<div><h5>${t}</h5><dl><div><dt>Flight time</dt><dd>${v ? rDur(v.ft) : '–'}</dd></div><div><dt>Landings</dt><dd>${v ? v.ld : '–'}</dd></div><div><dt>Duty time</dt><dd>${v ? rDur(v.dt) : '–'}</dd></div></dl></div>`;
  return `<aside class="rmt" aria-label="Totals of the month">${box('Estimated · roster', m.R.cov[ym] ? o : null)}${box('Actual · PIREP', a)}</aside>`;
}
function rCal(m) {
  const C = rCells(m), today = rDay(m.now), cur = rYm(m.now), first = RV.view || cur, last = RV.view || rNext(cur, 1), /* this month and the next; another month alone, from the menu */ sel = C.get(RV.day)?.i; let h = '';
  for (let ym = first; ym <= last; ym = rNext(ym, 1)) {
    const [a, b] = rMonth(ym), dow = (a + 4) % 7; h += `<section class="rm" data-m="${ym}"><h3>${new Date(a * R_D).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })}</h3>${rMon(m, ym)}<div class="rg">`;
    for (let d = a; d <= b; d++) {
      const c = C.get(d) || (rOffDay(m.R, d, m.now) ? { ic: 'off', ap: 'CGK' } : null), on = !RV.mon && sel && c?.i === sel, wd = (d + 4) % 7;
      h += `<button class="rd${d === RV.day && !RV.mon ? ' on' : on ? ' in' : ''}${d === today ? ' now' : ''}${c ? '' : ' no'}${wd ? '' : ' su'}" ${d === a ? `style="grid-column:${dow + 1}"` : ''} data-a="rDay" data-k="${d}" aria-label="${new Date(d * R_D).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}: ${c ? ({ fly: 'flight', dh: 'deadhead', bed: 'layover', off: 'day off', sby: 'standby', gnd: 'ground activity', free: 'free' })[c.ic] + ' ' + esc(c.ap) : 'nothing planned'}"><b>${d - a + 1}</b>${c ? rI(c.ic, 'k-' + c.ic + (c.c ? ' c-' + c.c : '')) + `<span>${esc(c.ap)}</span>` : ''}${c?.i ? `<i class="${d > c.a && wd && d > a ? 'l' : ''}${d < c.b && wd < 6 && d < b ? ' r' : ''}"></i>` : ''}</button>`;
    }
    h += '</div></section>';
  }
  return h;
}
const rKey = `<div class="rk">${[['fly', 'Flight schedule'], ['fly c-late', 'Delayed'], ['fly c-mine', 'Your booking or own flight'], ['fly c-miss', 'Not flown, 0 hours'], ['dh', 'Deadhead or jumpseat, as passenger'], ['bed', 'RON (layover)'], ['off', 'Day off (DO)'], ['sby', 'Standby (STB)'], ['gnd', 'Ground activity'], ['free', 'Cancelled or replaced']].map(([k, t]) => `<span>${rI(k.split(' ')[0], 'k-' + k)}${t}</span>`).join('')}</div>`;
function rLegRow(l, i) {
  const a = l.act, late = l.st === 'late', t = (x, ap, y) => `<b>${esc(ap || '?')} ${rLt(ap, x)}</b>${late ? `<em>${rLt(ap, y)}</em>` : ''}`;
  return `<button class="rl s-${l.st}" data-a="rLeg" data-k="${esc(i.id)}|${l.std}"><span class="ic">${rI(l.dh ? 'dh' : 'fly')}</span><span class="n"><small>${esc(rFl(l))}</small><small class="st">${l.own && a ? 'Own flight' : R_ST[l.st]}</small></span><span class="t"><small>Departs</small>${t(l.std, l.from, a?.std)}</span>${rI('arr')}<span class="t e"><small>Arrives</small>${t(l.sta, l.to, a?.sta)}</span></button>`;
}
function rItem(i, m) {
  const f = i.duties.flatMap(d => d.legs || []), a = f[0]?.from || 'CGK', z = f.at(-1)?.to || 'CGK', s = i.s, e = i.e;
  let h = `<div class="rc"><div class="hd"><b>${rDate(s, a)}, ${rLt(a, s)} – ${rDate(e, z)}, ${rLt(z, e)}</b><span>${rDurT(e - s)}${f.length ? ' · block ' + rDur(rBlk(f.filter(l => l.st !== 'missed').map(l => l.act || l))) : ''}</span></div>`;
  if (i.k !== 'fly') h += `<div class="rp">${rI(rSym(i.k), 'k-' + rSym(i.k))}<span><small>${rSym(i.k) === 'sby' ? 'Standby (STB)' : 'Ground activity' + (i.name === 'Medical Examination' ? '' : /^Simulator/.test(i.name) ? ' · simulator' : ' · recurrent training')}</small><b>${esc(i.name)}</b></span></div>`;
  else i.duties.forEach((d, n) => {
    const p = i.duties[n - 1], st = d.legs[0].from; if (p) h += `<div class="rp ron">${rI('bed')}<span><small>RON (layover)</small><b>${esc(st || '?')}</b></span><span><small>Rest</small><b>${rDurT(d.rep - p.end)}</b></span><span><small>Minimum</small><b>${rDurT(p.rest || RHM)}</b></span></div>`;
    if (p) h += `<div class="rdt">${rDate(d.rep, st, { weekday: 'long', day: 'numeric', month: 'long' })}</div>`; h += `<div class="rp">${rI('in')}<span><small>Report</small><b>${esc(st || '?')}</b></span><span><small>Start</small><b>${rLt(st, d.rep)}</b></span><span><small>Duty</small><b>${rDur(d.end - d.rep)}</b></span></div>` + d.legs.map(l => rLegRow(l, i)).join('');
  });
  h += '</div>'; if (i.warn) h += `<p class="rw">Your booking does not keep the limits of OM Part A: ${i.warn}. You may still fly it.</p>`; if (i.cut) h += '<p class="rn">The other flights of this pattern were cancelled by you.</p>';
  const left = i.k === 'fly' ? f.some(l => l.st === 'plan') : i.s > m.now;
  if (!i.own && left) h += RV.ask === i.id ? `<div class="ra"><p>Cancel this duty${i.duties.length > 1 ? `, ${rDate(Math.max(i.s, m.now))} to ${rDate(i.e)}, with all its remaining flights` : ''}? You are free to book any flight in vAMSYS for these days.</p><button class="rb no" data-a="rKeep">Keep duty</button><button class="rb bad" data-a="rCancel" data-k="${esc(i.id)}">Cancel duty</button></div>` : `<button class="rb line" data-a="rAsk" data-k="${esc(i.id)}">Cancel duty</button>`;
  return h;
}
const rName = (ym, o = { month: 'long', year: 'numeric' }) => new Date(rMonth(ym)[0] * R_D).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const rFlown = (m, ym) => m.items.filter(i => i.k === 'fly').flatMap(i => i.duties.flatMap(d => d.legs.filter(l => l.act && rYm(l.std) === ym).map(l => ({ l, i })))).sort((a, b) => a.l.std - b.l.std);
function rHist(m, ym) { // flights of a past month by the PIREPs, day by day
  const f = rFlown(m, ym), days = [...new Set(f.map(x => rDay(x.l.std)))]; let h = `<h2>${rName(ym)} · ${f.length} ${f.length === 1 ? 'flight' : 'flights'}</h2>`;
  for (const d of days) h += `<h4 class="ld">${new Date(d * R_D).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</h4><div class="rc">${f.filter(x => rDay(x.l.std) === d).map(x => rLegRow(x.l, x.i)).join('')}</div>`;
  return h + (f.length ? '' : `<div class="rc"><div class="rp"><span><b>No PIREP in this month</b><small>${rBusy ? 'Reading PIREPs…' : 'Your flights appear here when a PIREP is filed.'}</small></span></div></div>`);
}
function rMenu(m) {
  const cur = rYm(m.now), last = [rNext(cur, 1), ...Object.keys(m.R.cov)].sort().at(-1), l = []; for (let ym = rNext(cur, -11); ym <= last; ym = rNext(ym, 1)) l.push(ym);
  return `<button class="rmb" data-a="rMoT" aria-label="Close the menu" tabindex="-1"></button><div class="rmm" role="dialog" aria-label="Choose a month">${[...new Set(l.map(x => x.slice(0, 4)))].map(y => `<h5>${y}</h5><div>${l.filter(x => x.startsWith(y)).map(ym => { const n = rFlown(m, ym).length; return `<button data-a="rMo" data-k="${ym}" ${ym === RV.see ? 'aria-current="true"' : ''}><b>${rName(ym, { month: 'short' })}</b><small>${n ? n + (n === 1 ? ' flight' : ' flights') : ym > cur ? 'Roster' : '–'}</small></button>`; }).join('')}</div>`).join('')}<p>Flown flights by your PIREPs of the last 12 months.</p></div>`;
}
function rPanel(m) {
  const d = RV.day, a = rMs(d), l = m.items.filter(i => rDay(i.s) <= d && rDay(i.e - 1) >= d), g = m.gone.filter(x => rDay(x.p.s) <= d && rDay(x.p.e - 1) >= d), title = new Date(d * R_D).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  if (RV.leg) { const [id, t] = RV.leg.split('|'), i = m.items.find(x => x.id === id), du = i?.duties.find(x => x.legs?.some(y => y.std === +t)), x = du?.legs.find(y => y.std === +t); if (x) return rLeg(x, du, i, m); RV.leg = null; }
  if (RV.mon && RV.mon <= rYm(m.now)) return rHist(m, RV.mon);
  let h = `<h2>${title}</h2>` + l.map(i => rItem(i, m)).join('');
  if (!l.length) h += rCells(m).get(d)?.ic === 'bed' ? `<div class="rc"><div class="rp ron">${rI('bed')}<span><small>RON (layover)</small><b>${esc(rCells(m).get(d).ap)}</b></span></div></div>` : g.length ? '' : rOffDay(m.R, d, m.now) ? `<div class="rc"><div class="rp">${rI('off', 'k-off')}<span><small>Jakarta</small><b>Day off (DO)</b></span></div></div>` : `<div class="rc"><div class="rp"><span><b>${d < rDay(m.now) ? 'No flight on this day' : 'No roster for this day'}</b><small>${d < rDay(m.now) ? 'Past days show your PIREPs.' : 'It is made by itself about a month ahead.'}</small></span></div></div>`;
  for (const x of g) h += `<div class="rc gone"><div class="rp">${rI('free')}<span><small>${esc(x.why)}</small><b>${x.p.k === 'fly' ? x.p.duties.flatMap(y => y.legs).map(rNr).join(', ') : esc(x.p.name)}</b></span></div></div>` + (R_CAN(x, m) ? `<button class="rb line" data-a="rRestore" data-k="${esc(x.p.id)}">Restore duty</button>` : '');
  if (d >= rDay(m.now) && (g.length || !l.length)) h += '<button class="rb line" data-a="rTab" data-k="fly">Choose a flight to book</button>'; return h;
}
const R_CAN = (x, m) => x.p.x && x.p.s > m.now;
function rLeg(l, d, i, m) {
  const A = rAp(l.from), Z = rAp(l.to), a = l.act, ch = a && !l.own, T = (ap, s, x) => `<div><small>${ap ? rDate(s, ap, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' }) : ''}</small><b>${esc(ap || '?')}</b><strong class="${l.st === 'late' ? 'lt' : ''}">${rLt(ap, x)}</strong>${ch && rLt(ap, s) !== rLt(ap, x) ? `<s>${rLt(ap, s)}</s>` : ''}<small>${zt(x)}</small></div>`;
  const row = (k, v) => `<div class="rr"><b>${k}</b><span>${esc(v)}</span></div>`;
  if (RV.crew) return `<button class="rh" data-a="rCrewOff">${rI('back')}Crew on Flight</button><div class="rc">${rPeople(i, d, m.R).map(([p, n]) => `<div class="rr"><b>${esc(n)}</b><span>${p}</span></div>`).join('')}</div><p class="rn">The other names are made up.</p>`;
  return `<button class="rh" data-a="rLegOff">${rI('back')}Flight Details</button><div class="rc rt">${T(l.from, l.std, a?.std || l.std)}<span class="mid"><small>${rDurT((a || l).sta - (a || l).std)}</small>${rI('arr')}</span>${T(l.to, l.sta, a?.sta || l.sta)}</div>
<div class="rc ro"><b>Flight ${esc(rFl(l))}</b><p>${rI('pin')}From: ${esc(A.n)}${l.from ? ` (${esc(A.i)})` : ''}</p><p>${rI('pin')}To: ${esc(Z.n)}${l.to ? ` (${esc(Z.i)})` : ''}</p></div><h4>Activity Details</h4>
<div class="rc">${row('Position', l.dh ? 'Passenger' : m.R.pos)}${row('Aircraft Reg.', a?.reg || l.bk?.reg || l.reg || 'Not assigned')}${row('Activity Type Code', l.dh ? 'DHC' : 'FLY')}${row('Aircraft Type', R_TYPE[l.ac] || 'Not known')}${row('Status', l.own && a ? 'Own flight' : R_ST[l.st] || 'Planned')}${l.dh ? '' : row('Flight deck crew', (d.crew || 2) + ' pilots')}</div>${l.dh ? '<p class="rn">You travel as a passenger, as deadhead crew (DHC). It counts as duty, not as flight time, and needs no booking and no PIREP.</p>' : `${l.st === 'plan' && l.no ? VA.linked() ? `<button class="rb go" data-a="bLeg" data-k="${l.std}|${l.no}">Book this flight</button>` : '<p class="rn">Booking is not available in test mode.</p>' : l.bk && VA.linked() ? `<button class="rb go" data-a="bMine" data-k="${l.bk.id}">Flight plan and booking</button>` : ''}${l.bk && !l.act && VA.linked() ? bCan(l.bk.id) : ''}<button class="rb line" data-a="rCrewOn">View crew on flight</button>`}`;
}
function rList(m) { const from = rMs(rDay(m.now)); const l = m.items.filter(i => i.e > from); return l.length ? l.map(i => `<h4 class="ld">${new Date(i.s + WIB).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</h4>${rItem(i, m)}`).join('') : '<div class="rc"><div class="rp"><span><b>No coming duties</b><small>You can make a new roster under Request.</small></span></div></div>'; }
function rStats(m) {
  const legs = m.items.flatMap(i => i.duties.flatMap(d => d.legs || [])), fl = legs.filter(l => l.act).map(l => l.act), un = legs.filter(l => l.st === 'plan' || l.st === 'booked'), cur = rYm(m.now), inM = l => rYm(l.std) === cur, win = d => rSum(fl, x => Math.max(0, x.sta - Math.max(x.std, m.now - d * R_D))), missed = legs.filter(l => l.st === 'missed' && inM(l)).length;
  const bar = (t, v, max, plan = 0) => `<div class="rx"><div><b>${t}</b><span>${rDur(v)}${plan ? ' + ' + rDur(plan) : ''} / ${max} h</span></div><i><u style="width:${Math.min(100, v / max / R_H * 100)}%"></u><u class="p" style="width:${Math.min(100 - Math.min(100, v / max / R_H * 100), plan / max / R_H * 100)}%"></u></i></div>`;
  return `<h2>Statistics</h2><div class="rc"><div class="r3"><div><small>Flown this month</small><b>${rDur(rBlk(fl.filter(inM)))}</b></div><div><small>Still planned</small><b>${rDur(rBlk(un.filter(inM)))}</b></div><div><small>Not flown</small><b>${missed} ${missed === 1 ? 'flight' : 'flights'}</b></div></div></div>
<h4>Flight time limits</h4><div class="rc">${bar('Calendar month', rBlk(fl.filter(inM)), 110, rBlk(un.filter(inM)))}${bar('Last 7 days', win(7), 30)}${bar('Last 30 days', win(30), 120)}${bar('Last 90 days', win(90), 300)}${bar('Last 12 months', win(365), 1050)}</div><p class="rn">Limits of OM Part A chapter 7. Flown hours come from your PIREPs, block-off to block-on. Hours after the plus sign are planned.</p>`;
}
function rHomeTab(m) {
  const n = m.items.find(i => i.e > m.now && i.k !== 'fly' ? true : i.e > m.now), src = VA.linked() ? 'vAMSYS' : 'this browser (test mode)';
  return `<h2>Next duty</h2>${n ? rItem(n, m) : '<div class="rc"><div class="rp"><span><b>No coming duties</b><small>You can make a new roster under Request.</small></span></div></div><button class="rb go" data-a="rTab" data-k="req">Request a roster</button>'}<p class="rn" role="status">${rBusy ? 'Reading PIREPs and bookings…' : rErr ? esc(rErr) : m.R.at ? `PIREPs and bookings from ${src}, ${hm(m.R.at)}Z` : ''}</p>`;
}
function rReq(m) {
  const cur = rYm(m.now), left = rDay(m.now) < rMonth(cur)[1], opts = [...(left ? [cur] : []), rNext(cur, 1)]; if (!opts.includes(RV.ym)) RV.ym = opts[0]; const has = m.R.cov[RV.ym], name = ym => new Date(rMonth(ym)[0] * R_D).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const seg = (k, l, v) => `<div class="rs" role="group">${l.map(([a, t]) => `<button data-a="rSet" data-n="${k}" data-k="${a}" aria-pressed="${a === v}">${t}</button>`).join('')}</div>`;
  return `<h2>Request a new roster</h2><div class="rc rq"><h4>Month</h4>${seg('ym', opts.map(x => [x, name(x)]), RV.ym)}<h4>Airline</h4>${seg('air', Object.entries(R_AIR).map(([k, v]) => [k, v[0]]), rFa(m.R.fleet))}<h4>Aircraft type</h4>${seg('fleet', R_AIR[rFa(m.R.fleet)][2].map(k => [k, R_FLEET[k][0]]), m.R.fleet)}<h4>Position</h4>${seg('pos', [['CPT', 'Captain'], ['FO', 'First Officer']], m.R.pos)}</div>
${RV.ask === 'new' ? `<div class="ra"><p>Make a new roster for ${name(RV.ym)}? The coming duties of this month are replaced. Duties that have started and your bookings stay.</p><button class="rb no" data-a="rKeep">Keep roster</button><button class="rb go" data-a="rNew">New roster</button></div>` : `<button class="rb go" data-a="${has ? 'rAskNew' : 'rNew'}">${has ? 'Make a new roster' : 'Make roster'}</button>`}${has && RV.ask !== 'new' ? RV.ask === 'del' ? `<div class="ra"><p>Remove the coming duties of ${name(RV.ym)}? Your PIREPs and bookings stay.</p><button class="rb no" data-a="rKeep">Keep roster</button><button class="rb bad" data-a="rDel">Remove roster</button></div>` : '<button class="rb line" data-a="rAskDel">Remove roster</button>' : ''}
<p class="rn">Your roster is made by itself, at least 30 days ahead. Ask for a new one when you want another airline, another aircraft type or other duties. When you book a flight of the other airline, the coming duties change to that airline by themselves. The duties are random and start tomorrow at the earliest, after your booked flight. You follow the rotation of an aircraft, with a night stop (RON) on some days and always after a long flight. On some sectors you travel as a passenger (deadhead); they need no PIREP. They keep the flight, duty and rest limits of OM Part A chapter 7. A roster is optional: a flight without a PIREP counts as 0 hours, and you may cancel any duty. When you book another flight in vAMSYS, the roster follows your booking.</p>`;
}
function rDraw(to) {
  const e = $('#roster'), m = rModel(), old = e.querySelector('.rcal'); if (old) RV.top = old.scrollTop - (old.querySelector(`.rm[data-m="${RV.see}"]`)?.offsetTop || 0); /* from the month in view: the months above can change their height */ if (!RV.day) RV.day = rDay(m.now);
  const tab = (k, t) => `<button data-a="rTab" data-k="${k}" ${RV.tab === k ? 'aria-current="page"' : ''}>${rI(k)}<span>${t}</span></button>`, focus = document.activeElement?.closest?.('#roster [data-a]')?.dataset;
  e.className = H.theme === 'dark' ? 'rdk' : ''; const cal = RV.tab === 'cal';
  if (RV.book) { e.innerHTML = `${statusBar()}<header class="rtop"><button class="back" data-a="back" aria-label="Back to home">${rI('back')}</button><b>Crew Roster</b></header><main class="rbody"><div class="rone">${bPage()}</div></main>`; tick(); return; }
  e.innerHTML = `${statusBar()}<header class="rtop"><button class="back" data-a="back" aria-label="Back to home">${rI('back')}</button>${cal && !RV.list ? `<button class="mo" data-a="rMoT" aria-expanded="${!!RV.menu}" title="Choose a month">${rI('cal')}<b id="rmo"></b>${rI('down')}</button>` : `<b>${cal ? 'Coming duties' : 'Crew Roster'}</b>`}<span>${cal ? `<button data-a="rKeyT" aria-pressed="${RV.key}" title="Symbols" aria-label="Symbols">${rI('info')}</button><button data-a="rToday" title="Today" aria-label="Today" class="td">${rI('cal')}<b>${new Date(m.now + WIB).getUTCDate()}</b></button><button data-a="rListT" aria-pressed="${RV.list}" title="List" aria-label="List">${rI(RV.list ? 'cal' : 'rows')}</button>` : ''}</span></header>${cal && !RV.list && RV.menu ? rMenu(m) : ''}
<main class="rbody ${cal && !RV.list ? 'two' : ''}">${cal ? RV.list ? `<div class="rone">${RV.leg ? rPanel(m) : rList(m)}</div>` : `<div class="rcal">${RV.key ? rKey : ''}<div class="rwk">${'Sun Mon Tue Wed Thu Fri Sat'.split(' ').map(x => `<span>${x}</span>`).join('')}</div>${rCal(m)}</div><aside class="rpan${RV.open ? ' open' : ''}"><button class="rgr" data-a="rClose" aria-label="Close details"></button>${rPanel(m)}</aside>` : `<div class="rone">${RV.leg ? rPanel(m) : RV.tab === 'home' ? rHomeTab(m) : RV.tab === 'stat' ? rStats(m) : RV.tab === 'fly' ? bTab(m) : rReq(m)}</div>`}</main>
<nav class="rnav" aria-label="Crew Roster">${tab('home', 'Home')}${tab('cal', 'Schedule')}${tab('fly', 'Flights')}${tab('stat', 'Statistics')}${tab('req', 'Request')}</nav>`; tick();
  const c = e.querySelector('.rcal'); if (c) {
    const s = [...c.querySelectorAll('.rm')], sel = $('#rmo');
    const go = ym => { const x = s.find(y => y.dataset.m === ym), wk = c.querySelector('.rwk'); if (x) c.scrollTop = x.offsetTop - wk.offsetHeight; }, see = () => { const x = (c.scrollTop > 0 && c.scrollTop + c.clientHeight >= c.scrollHeight - 2 ? s : s.filter(y => y.offsetTop - c.scrollTop < 140)).at(-1) || s[0]; if (x) sel.textContent = rName(RV.see = x.dataset.m); };
    if (to || RV.top == null) go(to || rYm(m.now)); else c.scrollTop = RV.top + (s.find(y => y.dataset.m === RV.see)?.offsetTop || 0); see(); c.addEventListener('scroll', see, { passive: true });
  } else if (!old) RV.top = RV.top ?? null;
  if (focus) [...e.querySelectorAll(`[data-a="${focus.a}"]`)].find(x => x.dataset.k === focus.k && x.dataset.n === focus.n)?.focus({ preventScroll: true });
}
function roster() { let b = null; try { b = JSON.parse(sessionStorage.getItem('ijv-book')); } catch (e) { /* no booking begun */ } sessionStorage.removeItem('ijv-book'); const pl = sessionStorage.getItem('ijv-plan'); sessionStorage.removeItem('ijv-plan'); /* a booking without flight plan, from vGIA */ if (pl && VA.linked()) setTimeout(() => bOwn(pl), 100); /* back from vAMSYS, where the pilot has allowed bookings */ Object.assign(bF, { at: 0, to: '', ac: '', reg: '' }); Object.assign(RV, { book: b, tab: 'cal', day: 0, leg: null, crew: false, list: false, ask: '', open: false, top: null, mon: '', view: '', menu: false }); $('#roster').innerHTML = ''; setTimeout(() => { if (!$('#roster').hidden) { rDraw(); if (RV.book?.r && BK.d) bStart(RV.book); rSync(); } }); } // drawn when the page is visible: the calendar scrolls to the month
const rGo = (o, to) => { Object.assign(RV, { ask: '', menu: false, ...o }); rDraw(to); };
const ROSTER_ACT = {
  rMoT: () => rGo({ menu: !RV.menu }), rMo: e => { const ym = e.dataset.k, cur = rYm(Date.now()), old = ym < cur || rFlown(rModel(), ym).length > 0; rGo({ view: ym === cur || ym === rNext(cur, 1) ? '' : ym, mon: old ? ym : '', day: ym <= cur ? rDay(Date.now()) : rMonth(ym)[0], leg: null, crew: false, open: old }, ym); },
  rTab: e => rGo({ mon: '', view: '', tab: e.dataset.k, leg: null, crew: false }, RV.view ? rYm(Date.now()) : undefined), rListT: () => rGo({ list: !RV.list, leg: null, crew: false }), rKeyT: () => { rGo({ key: !RV.key }); if (RV.key) $('#roster .rcal').scrollTop = 0; }, rToday: () => rGo({ mon: '', view: '', day: rDay(Date.now()), leg: null, crew: false, list: false }, rYm(Date.now())),
  rDay: e => rGo({ mon: '', day: +e.dataset.k, leg: null, crew: false, open: true }), rClose: () => rGo({ open: false, leg: null, crew: false }), rLeg: e => rGo({ leg: e.dataset.k, crew: false }), rLegOff: () => rGo({ leg: null }), rCrewOn: () => rGo({ crew: true }), rCrewOff: () => rGo({ crew: false }),
  rAsk: e => rGo({ ask: e.dataset.k }), rAskNew: () => rGo({ ask: 'new' }), rAskDel: () => rGo({ ask: 'del' }), rKeep: () => rGo({}),
  rSet: e => { const { n, k } = e.dataset; if (n === 'ym') RV.ym = k; else if (n === 'air') { if (k !== rFa(rGet().fleet)) rPut({ fleet: R_AIR[k][2][0], pick: 1 }); } else rPut({ [n]: k, ...(n === 'fleet' ? { pick: 1 } : {}) }); rGo({}); },
  rCancel: e => { const R = rGet(), p = R.plan.find(x => x.id === e.dataset.k); if (!p) return; p.x = Date.now(); if (rPut({ plan: R.plan })) toast('Duty cancelled'); rGo({}); },
  rRestore: e => { const R = rGet(), p = R.plan.find(x => x.id === e.dataset.k); if (!p) return; delete p.x; rPut({ plan: R.plan }); const g = rModel().gone.find(x => x.p.id === p.id); toast(g ? 'Restored, but not shown. ' + g.why : 'Duty restored'); rGo({}); },
  rNew: () => { const R = rGet(), now = Date.now(), ym = RV.ym, keep = rDrop(R, ym, now), [d0, d1] = rMonth(ym), a = Math.max(d0, rDay(now) + 1), x = rMake(a, d1, R.fleet, ijvId() + '-' + now.toString(36), rModel({ ...R, plan: keep }, now).acc); if (rPut({ plan: [...keep, ...x], cov: { ...R.cov, [ym]: [Math.min(R.cov[ym]?.[0] ?? a, a), d1] }, no: { ...R.no, [ym]: undefined } })) toast('Your roster is ready'); rGo({ tab: 'cal', mon: '', view: '', list: false, day: x.length ? rDay(x[0].s) : RV.day, leg: null, open: false }, ym); },
  rDel: () => { const R = rGet(), ym = RV.ym, now = Date.now(), cov = { ...R.cov }, t = rDay(now); if (cov[ym] && cov[ym][0] <= t) cov[ym] = [cov[ym][0], t]; else delete cov[ym]; rPut({ plan: rDrop(R, ym, now), cov, no: { ...R.no, [ym]: 1 } }); toast('Roster removed'); rGo({ tab: 'cal', list: false }); }
};
Object.assign(ROSTER_ACT, BOOK_ACT);
const rDrop = (R, ym, now) => R.plan.filter(p => p.s <= now || rDay(p.s) <= rDay(now) || rYm(p.s) !== ym); // what stays when a month is made again
setInterval(() => { if (!document.hidden && !$('#roster').hidden) rSync(); }, 3e5);
// The home screen shows where the pilot is: asked at the start and when the page is used again, every 10 minutes at most; 2 minutes after coming back to it
const rHome = min => { if (!document.hidden && $('#login').hidden && VA.linked() && signedIn(H) && Date.now() - (rGet().at || 0) > min * R_M) rSync(); };
setTimeout(rHome, 4000, 2); setInterval(rHome, 6e4, 10); document.addEventListener('visibilitychange', () => rHome(2));
