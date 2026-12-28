// Nav Log at the end of a flight (user, 2026-12-28): did the pilot fill it in as OM-A 13.6.1 asks, and the bonus points for it. Used by vGIA and by the server (worker.mjs), which also makes
// the automatic record from ACARS (navAuto there) and keeps it as f.auto = [{ t: time, k: event, i: waypoint, w: its name, fl, fob }]. It is shown only after the AML has been signed.
'use strict';
const NAVBON = 500, NAVBON0 = Date.UTC(2026, 11, 28, 17); // points for the Nav Log and for the AML; flights planned from 29 Dec 2026 WIB on
const navNo = v => { const s = String(v ?? '').replace(/[\s,]/g, '').replace(/^FL/i, ''); return s && Number.isFinite(+s) && +s > 0 ? +s : null; };
const navOwn = (f, wps) => (wps || []).flatMap((w, i) => { const l = f.log?.[i] || {}, fob = navNo(l.afob), fl = navNo(l.fl); return l.ata || fob !== null || fl !== null ? [{ t: l.ata || 0, i, w: String(w.id || ''), fl: fl > 1000 ? Math.round(fl / 100) : fl, fob }] : []; }); // entries of the pilot
// '' = complete: time, fuel and flight level at least every hour from airborne to landing. An entry with less, for example only the ATA, does no harm but does not count. A longer gap is right only when there is no waypoint in between. One minute for rounding
function navMiss(f, wps) {
  const own = navOwn(f, wps), end = (wps || []).length - 1, { off, on } = f.t || {}, z = t => new Date(t).toISOString().slice(11, 16).replace(':', ''), full = l => l.t && l.fob !== null && (l.fl !== null || l.i === end); if (!own.length) return 'The Nav Log is not filled in.';
  const ok = own.filter(full), no = own.find(l => !full(l)), part = l => `The entry at ${l.w} is not complete: ATA, AFOB and AFL are needed.`; if (!ok.length) return part(no); if (!off || !on) return 'The take-off or landing time is missing.';
  let t = off, i = -1; const gap = (q, j) => q - t > 366e4 && j > i + 1 && +(f.log[j]?.dct ?? -9) !== i;
  const hole = (q, j) => { const x = own.find(l => !full(l) && l.i > i && l.i <= j); return (x ? part(x) + ' ' : '') + `There is no complete entry for more than one hour, from ${z(t)} to ${z(q)} UTC.`; };
  for (const l of ok) { if (l.t < t - 6e4 || l.t > on + 3e5) return `The time at ${l.w} does not fit the flight.`; if (gap(l.t, l.i)) return hole(l.t, l.i); t = Math.max(t, l.t); i = l.i; }
  return gap(on, end) ? hole(on, end) : '';
}
const navBonus = (f, wps) => f.std >= NAVBON0 ? [navMiss(f, wps) ? 0 : NAVBON, f.aml?.sign ? NAVBON : 0] : null; // [Nav Log, AML], null = flight from before the rule
if (typeof module === 'object') module.exports = { NAVBON, NAVBON0, navOwn, navMiss, navBonus };
