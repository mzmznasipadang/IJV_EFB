// Forecasts and the choice of the destination alternate by OM Part A 9.2.4, 9.4 and 9.5. Shared by vGIA and the home page (booking.js), and tested without a browser.
'use strict';
function bpTaf(t, ref) { // groups of a TAF with their times; ref = a time near the flight
  const m = String(t || '').match(/\b(\d{2})(\d{2})\/(\d{2})(\d{2})\b/); if (!m) return null; const at = (d, h, mi = 0) => { const r = new Date(ref); let b = 0; for (const k of [-1, 0, 1]) { const v = Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + k, +d, +h, +mi); if (!b || Math.abs(v - ref) < Math.abs(b - ref)) b = v; } return b; };
  const parts = t.replace(/=\s*$/, '').trim().replace(/\s+/g, ' ').split(/ (?=(?:FM\d{6}|BECMG|TEMPO|INTER|PROB\d\d)\b)/), out = []; for (const p of parts) if (/^PROB\d\d$/.test(out[out.length - 1] || '') && /^(TEMPO|INTER)/.test(p)) out[out.length - 1] += ' ' + p; else out.push(p);
  const v = [at(m[1], m[2]), at(m[3], m[4])];
  return { v, g: out.map((s, i) => { const k = !i ? 'BASE' : s.match(/^(FM|BECMG|TEMPO|INTER|PROB)/)[1], q = s.match(/\b(\d{2})(\d{2})\/(\d{2})(\d{2})\b/), z = s.match(/^FM(\d\d)(\d\d)(\d\d)/); return { k, s, a: k === 'FM' ? at(z[1], z[2], z[3]) : q ? at(q[1], q[2]) : v[0], b: k === 'FM' ? 0 : q ? at(q[3], q[4]) : v[1] }; }) };
}
function bpCond(T, a, b) { // what the TAF says between a and b: words that count, lowest ceiling and visibility, wind
  const on = new Set(), run = []; if (!T || b < T.v[0] || a > T.v[1]) return null;
  const kind = w => /^(?:\d{3}|VRB)\d{2,3}(?:G\d+)?(?:KT|MPS)$/.test(w) ? 'wind' : /^(?:\d{4}|CAVOK|P?\d+SM|\d\/\dSM)$/.test(w) ? 'vis' : /^(?:FEW|SCT|BKN|OVC|VV)\d{3}|^(?:NSC|SKC|NCD)$/.test(w) ? 'cld' : /^(?:NSW|[+-]?(?:VC)?(?:MI|BC|PR|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|PL|GR|GS|BR|FG|FU|VA|DU|SA|HZ|SQ|FC|SS|DS|TS)+)$/.test(w) ? 'wx' : '';
  T.g.forEach((g, i) => {
    const w = g.s.split(' '); if (['TEMPO', 'INTER', 'PROB'].includes(g.k)) { if (g.a <= b && g.b > a) w.forEach((x, j) => { on.add(i + ':' + j); run.push([kind(x), x, i, j, 1]); }); return; }
    const c = {}; w.forEach((x, j) => { const k = kind(x); if (k && !(g.k === 'BASE' && j < 4 && /\d{4}Z?$/.test(x) && k !== 'wind' && w[j + 1] && kind(w[j + 1]) === 'wind')) (c[k] ??= []).push([x, j]); }); if (c.vis?.some(q => q[0] === 'CAVOK')) { c.cld ??= []; c.wx ??= []; }
    const end = g.k === 'FM' ? g.a : g.k === 'BECMG' ? g.b : 0;
    for (const k of g.k === 'FM' ? ['wind', 'vis', 'cld', 'wx'] : Object.keys(c)) for (const r of run) if (r[0] === k && !r[4] && !r[5]) r[5] = end;
    for (const k in c) for (const [x, j] of c[k]) run.push([k, x, i, j, 0, 0, g.a]);
  });
  const act = run.filter(r => r[4] || r[6] <= b && (!r[5] || r[5] > a)); act.forEach(r => on.add(r[2] + ':' + r[3])); T.g.forEach((g, i) => { if (['BECMG', 'FM'].includes(g.k) && act.some(r => r[2] === i)) g.s.split(' ').slice(0, g.k === 'FM' ? 1 : 2).forEach((_, j) => on.add(i + ':' + j)); });
  const vis = act.filter(r => r[0] === 'vis').map(r => r[1] === 'CAVOK' ? 9999 : /SM/.test(r[1]) ? Math.min(9999, Math.round((/\//.test(r[1]) ? r[1][0] / r[1][2] : parseInt(r[1].replace('P', ''))) * 1609)) : +r[1]), cl = act.map(r => r[1].match(/^(?:BKN|OVC|VV)(\d{3})/)).filter(Boolean).map(m => +m[1] * 100), wd = act.filter(r => r[0] === 'wind' && !r[4]).pop()?.[1].match(/^(\d{3}|VRB)(\d{2,3})/);
  return { on, vis: vis.length ? Math.min(...vis) : null, ceil: cl.length ? Math.min(...cl) : null, wind: wd ? { d: wd[1] === 'VRB' ? null : +wd[1], s: +wd[2] } : null, part: b > T.v[1] || a < T.v[0] };
}
// Landing minima [ceiling ft, visibility m] are standard values, as in the Briefing Package: no chart data here. For planning an alternate 300 ft and 600 m are added (OM-A 9.4.8)
const AL_ILS = [200, 800], AL_NPA = [500, 1600], alMin = p => p?.runways?.some(r => r.ils?.length) ? AL_ILS : AL_NPA, alPlan = m => [m[0] + 300, m[1] + 600];
// One aerodrome from 1 h before to 1 h after the ETA. k: ok, near (destination: not above the planning minima), low (below minima or wind), none (no forecast for this time). ts: showers or thunderstorms
function alLook(p, taf, eta, altn, xw = 25) {
  const T = bpTaf(taf, eta), a = eta - 36e5, b = eta + 36e5, m = alMin(p); if (!T || eta < T.v[0] || eta > T.v[1]) return { k: 'none', t: '' };
  const weak = g => /^PROB[1-3]\d/.test(g.s), wet = g => /\b[+-]?(?:VC)?(?:SH|TS)/.test(g.s), pass = ['TEMPO', 'INTER', 'PROB'], now = g => g.a <= b && g.b > a;
  const c = bpCond({ v: T.v, g: T.g.filter(g => !weak(g) && (altn || !(pass.includes(g.k) && wet(g)))) }, a, b); if (!c) return { k: 'none', t: '' };
  const all = bpCond({ v: T.v, g: T.g.filter(g => !weak(g)) }, a, b), ts = T.g.some((g, i) => !weak(g) && (pass.includes(g.k) ? now(g) : [...all.on].some(o => +o.split(':')[0] === i)) && /\b[+-]?(?:VC)?(?:SH|TS)/.test(g.s)), v = c.vis ?? 9999, h = c.ceil ?? 9999, plan = alPlan(m), w = c.wind;
  const x = w?.d == null || !p?.runways?.length ? 0 : Math.min(...p.runways.map(r => Math.abs(w.s * Math.sin((w.d - r.hdg) * Math.PI / 180)))), bad = [], see = `${v >= 9999 ? '10 km or more' : v + ' m'}, ${h === 9999 ? 'no ceiling' : 'ceiling ' + h + ' ft'}`, need = altn ? plan : m;
  if (h < need[0] || v < need[1]) bad.push(altn ? 'below planning minima' : 'below minima'); if (x > xw) bad.push(`crosswind ${Math.round(x)} kt`);
  const k = bad.length ? 'low' : !altn && (h < plan[0] || v < plan[1]) ? 'near' : 'ok'; return { k, ts, t: see + (ts ? ', showers or thunderstorms' : '') + (bad.length ? ': ' + bad.join(', ') : k === 'near' ? ': only just above minima' : '') };
}
// l: approved alternates [{ i, nm, look }]. The one with the least fuel (nearest) that is usable; when a diversion is likely, first one without showers. A second one when the destination is not clearly above minima
function alPick(dest, l) {
  const risk = ['near', 'low'].includes(dest.k), near = [...l].sort((a, b) => (a.nm || 9e3) - (b.nm || 9e3)), good = near.filter(x => x.look.k === 'ok'), use = risk || dest.ts ? [...good.filter(x => !x.look.ts), ...good.filter(x => x.look.ts)] : good;
  const pick = use.length ? use : near.filter(x => x.look.k === 'none'); return { a: pick[0]?.i || '', b: risk ? pick[1]?.i || '' : '', sure: use.length > 0, two: risk };
}
if (typeof module !== 'undefined') module.exports = { alLook, alPick, bpTaf, bpCond };
