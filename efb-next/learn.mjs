// e-Learning (user, 2026-12-28): short exams on the recurrent training of the Crew Roster, and a theory exam on the type rating every half-year. Used by worker.mjs (/api/learn); the server keeps the questions, the pilot gets the right answers only after the exam.
// A recurrent topic opens on the 1st of the month (WIB) in which the roster has it, at most 2 in a month (user): the first two on the calendar. 5 questions, 3 right to pass, one attempt and up to 3 repeats. Proficiency check: once from January to June and once from July to December, 8 questions on the type and 2 on OM Part A and B, 6 right to pass.
// Kept in the FOQA file under d.x = { n: last number, a: { number: attempt }, y: { IJV ID: { 'period topic': { u: end of the period } } } }. y = what was due, so that a missed exam is still known later. pv = preview of staff: it never counts.
import topics from './data/learn/recurrent.mjs';
import types from './data/learn/types.mjs';
const NAMES = { avsec: 'Aviation Security (AVSEC)', crm: 'Crew Resource Management (CRM)', cabin: 'CRM with Cabin Crew', disp: 'CRM with Flight Dispatchers', dg: 'Dangerous Goods', eq: 'Emergency and Safety Equipment', evac: 'Emergency Evacuation and Coordination', sms: 'Safety Management System (SMS)', wx: 'Windshear and Adverse Weather', lvo: 'Low Visibility Operations (LVO) and CAT II/III', cfit: 'Terrain Awareness, CFIT and ALAR', upset: 'Upset Recovery, TCAS and Incapacitation', pbn: 'Performance Based Navigation (PBN)', etops: 'ETOPS', sys: 'Aircraft Systems and Procedures', perf: 'Aircraft Performance', route: 'Route and Aerodrome Qualification', eng: 'English Language Proficiency', prof: 'Proficiency Check' }; // as in R_COURSE of home/js/roster.js; medical examination and simulator sessions have no exam
export const TYPES = { B738: 'Boeing 737-800', B38M: 'Boeing 737-8', A330: 'Airbus A330', B777: 'Boeing 777-300ER' }, TRIES = 4;
const FLEET = { 737: 'B738', 330: 'A330', 777: 'B777' }, WIB = 252e5, PROF0 = '2027-H1', PER_MONTH = 2, rule = t => t === 'prof' ? { of: 10, need: 6 } : { of: 5, need: 3 };
const hash = s => { let h = 5381; for (const c of s) h = Math.imul(h, 33) ^ c.codePointAt(0); return (h >>> 0).toString(36); }, KEYS = new Map(); // a question is known by its text, so the lists may be changed and sorted at any time
const bank = l => l.map(q => { const k = hash(q[0] + q[1]); KEYS.set(k, q); return k; }), BANK = Object.fromEntries([...Object.entries(topics), ...Object.entries(types)].map(([k, l]) => [k, bank(l)]));
const month = ms => new Date(ms + WIB).toISOString().slice(0, 7), half = ms => { const m = month(ms); return m.slice(0, 4) + (+m.slice(5) < 7 ? '-H1' : '-H2'); }, period = (t, now) => t === 'prof' ? half(now) : month(now);
const until = p => { const y = +p.slice(0, 4), h = /H(\d)/.exec(p); return Date.UTC(y, h ? h[1] * 6 : +p.slice(5)) - WIB; }; // the end of the period
const topicOf = name => Object.keys(NAMES).find(t => t !== 'prof' && NAMES[t] === name), mine = (d, id, t, p, pv) => Object.entries(d.x?.a || {}).filter(([, a]) => a.by === id && a.t === t && a.p === p && !!a.pv === pv).map(([i, a]) => ({ i: +i, ...a })).sort((a, b) => a.i - b.i);
// The state of one exam: todo, open (begun), retry, passed, failed (no attempt left), missed (the period is over)
function stand(d, id, t, p, pv, now) {
  const l = mine(d, id, t, p, pv), done = l.filter(a => a.end), best = done.reduce((m, a) => Math.max(m, a.ok), 0), last = done.at(-1), over = now >= until(p), { of, need } = rule(t);
  return { t, name: NAMES[t], p, u: until(p), of, need, n: l.length, left: Math.max(0, TRIES - l.length), best, k: l.at(-1)?.k, at: last?.end || 0, st: best >= need ? 'passed' : l.some(a => !a.end) && !over ? 'open' : l.length >= TRIES ? 'failed' : over ? 'missed' : l.length ? 'retry' : 'todo' };
}
// roster = { fleet, plan } of the pilot. What is due now is written down in y; an exam that was not begun goes when the roster no longer has it. Returns true when something has to be saved
export function learnDue(d, id, roster, now, pv) {
  const m = month(now), h = half(now), l = (roster?.plan || []).filter(i => i.k === 'gnd' && !i.x && Number.isFinite(i.s) && month(i.s) === m).map(i => [topicOf(i.duties?.[0]?.name || i.name), i.s]).filter(x => x[0]).sort((a, b) => a[1] - b[1]), want = new Map(), begun = new Set(pv ? [] : Object.keys(NAMES).filter(t => t !== 'prof' && mine(d, id, t, m, false).length));
  for (const [t, s] of l) if (!want.has(`${m} ${t}`) && (begun.has(t) || begun.size < PER_MONTH)) { begun.add(t); want.set(`${m} ${t}`, { s }); } // an exam that was begun keeps its place when the roster changes
  if (h >= PROF0 || pv) want.set(`${h} prof`, {});
  if (pv) return { y: Object.fromEntries(want), ch: false };
  const x = d.x ??= { n: 0, a: {}, y: {} }, y = x.y[id] ??= {}, was = JSON.stringify(y);
  for (const k of Object.keys(y)) { const [p, t] = k.split(' '); if (now < until(p) && !want.has(k) && !mine(d, id, t, p, false).length) delete y[k]; }
  for (const [k, v] of want) y[k] = v; const ch = JSON.stringify(y) !== was; if (!Object.keys(y).length) delete x.y[id]; return { y, ch };
}
export function learnOwn(d, id, roster, now, pv) { // the page of the pilot
  const { y, ch } = learnDue(d, id, roster, now, pv), l = Object.entries(y).map(([k, v]) => { const [p, t] = k.split(' '); return { ...stand(d, id, t, p, pv, now), ...(v.s && { s: v.s }) }; }), open = l.filter(x => now < x.u);
  return { ch, out: { pv, types: TYPES, tries: TRIES, n: open.filter(x => /todo|open|retry/.test(x.st)).length, due: open.sort((a, b) => (a.s || a.u) - (b.s || b.u)), old: l.filter(x => now >= x.u).sort((a, b) => b.u - a.u) } };
}
const pick = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const paper = (i, a) => ({ id: i, t: a.t, name: NAMES[a.t], k: a.k, type: TYPES[a.k], p: a.p, no: a.no, need: rule(a.t).need, pv: !!a.pv, q: a.q.map((k, n) => { const q = KEYS.get(k); return { q: q[0], o: [...a.o[n]].map(j => q[1 + +j]) }; }) });
export function learnStart(d, id, roster, t, k, now, pv) { // an exam that was begun is given again, with the same questions
  const p = period(t, now), y = learnDue(d, id, roster, now, pv).y; if (!Object.hasOwn(NAMES, t) || !y[`${p} ${t}`]) return { why: 'not due' };
  const x = d.x ??= { n: 0, a: {}, y: {} }, l = mine(d, id, t, p, pv), open = l.find(a => !a.end); if (open && open.q.every(q => KEYS.has(q))) return { out: paper(open.i, open) }; if (open) { delete x.a[open.i]; l.splice(l.indexOf(open), 1); }
  if (!pv && l.some(a => a.ok >= rule(t).need)) return { why: 'passed' }; if (!pv && l.length >= TRIES) return { why: 'no attempt left' };
  if (t !== 'prof') k = t === 'sys' ? FLEET[roster?.fleet] || 'B738' : undefined; else if (!Object.hasOwn(TYPES, k)) return { why: 'type' };
  const all = Object.values(x.a).filter(a => a.t === t), used = new Map(); for (const a of all) if (a.p === p) for (const q of a.q) used.set(q, (used.get(q) || 0) + 1); // the questions that were asked least come first, so that two pilots share as few as possible
  const seen = new Set(l.flatMap(a => a.q)), draw = (b, n) => { const f = BANK[b].filter(q => !seen.has(q)), w = f.length >= n ? f : BANK[b]; return pick([...w]).sort((a, c) => (used.get(a) || 0) - (used.get(c) || 0)).slice(0, n); }, sig = q => [...q].sort().join(), had = new Set(all.map(a => sig(a.q)));
  let q; for (let n = 0; n < 500; n++) { if (n === 20) used.clear(); q = t === 'prof' ? [...pick(draw(k, 8)), ...pick(draw('OM', 2))] : draw(k || t, 5); if (!had.has(sig(q))) break; } // no two exams of a topic have the same set
  const i = ++x.n, a = x.a[i] = { by: id, t, p, no: pv ? 1 : l.length + 1, ...(k && { k }), ...(pv && { pv: 1 }), at: now, q, o: q.map(() => pick([0, 1, 2, 3]).join('')) }; return { out: paper(i, a), ch: true };
}
const result = (d, i, a, now) => ({ id: i, t: a.t, name: NAMES[a.t], type: TYPES[a.k], ok: a.ok, of: a.q.length, need: rule(a.t).need, pass: a.ok >= rule(a.t).need, pv: !!a.pv, left: a.pv ? null : stand(d, a.by, a.t, a.p, false, now).left, q: a.q.map((k, n) => { const q = KEYS.get(k) || ['This question is no longer in use', '', '', '', '', '']; return { q: q[0], a: a.r[n] === null ? null : q[1 + a.r[n]], c: q[1], ok: a.r[n] === 0, ref: q[5] }; }) });
export function learnEnd(d, id, i, ans, now) { // answers: the number of the line that was chosen, null = none. Sent twice: the first result stays
  const a = d.x?.a?.[i]; if (!a || a.by !== id) return { why: 'unknown' }; if (a.end) return { out: result(d, i, a, now) }; if (now > until(a.p) + 36e5) return { why: 'closed' };
  if (!Array.isArray(ans) || ans.length !== a.q.length || ans.some(n => n !== null && !(Number.isInteger(n) && n >= 0 && n < 4))) return { why: 'bad request' };
  a.r = ans.map((n, j) => n === null ? null : +a.o[j][n]); a.ok = a.r.filter(n => n === 0).length; a.end = now; return { out: result(d, i, a, now), ch: true };
}
export function learnAll(d, name, now) { // FOQA: one line for each exam that was due or taken, with every attempt
  const x = d.x || { a: {}, y: {} }, on = new Map(); for (const [id, y] of Object.entries(x.y)) for (const k of Object.keys(y)) on.set(`${id} ${k} `, 0); for (const a of Object.values(x.a)) on.set(`${a.by} ${a.p} ${a.t} ${a.pv ? 'pv' : ''}`, 0);
  return [...on.keys()].map(s => { const [id, p, t, v] = s.split(' '), pv = v === 'pv'; return { by: id, who: name(id), ...stand(d, id, t, p, pv, now), pv, type: TYPES[mine(d, id, t, p, pv).at(-1)?.k], l: mine(d, id, t, p, pv).filter(a => a.end).map(a => [a.i, a.ok, a.end, TYPES[a.k] || '']) }; }).sort((a, b) => (b.at || Infinity) - (a.at || Infinity) || a.by.localeCompare(b.by));
}
export const learnOne = (d, i, now) => { const a = d.x?.a?.[i]; return a?.end ? { by: a.by, at: a.end, ...result(d, i, a, now) } : null; };
export function learnPoints(d, id, now) { // for the grade: [time, percent] of every exam that is over. Passed = the best result, failed or missed = 0
  const out = {}; for (const [by, y] of Object.entries(d.x?.y || {})) if (!id || by === id) for (const k of Object.keys(y)) { const [p, t] = k.split(' '), s = stand(d, by, t, p, false, now); if (/passed|failed|missed/.test(s.st)) (out[by] ??= []).push([s.st === 'missed' ? s.u - 1 : s.at, s.st === 'passed' ? Math.round(s.best / s.of * 100) : 0]); } return out;
}
