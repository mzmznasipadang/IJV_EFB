// Third dispatch source: the pilot's own OFP as a PDF in the Garuda company layout. The file is read in the browser and never sent anywhere.
// The names of the crew and the dispatcher and the file itself are not kept.
'use strict';
const PSTR = String.raw`\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*\)`;
const pdfStr = s => s.slice(1, -1).replace(/\\([0-7]{1,3}|[\s\S])/g, (_, c) => /[0-7]/.test(c) ? String.fromCharCode(parseInt(c, 8) & 255) : { n: '\n', r: '', t: ' ', '\n': '' }[c] ?? c);
async function inflate(bytes) {
  const d = new DecompressionStream('deflate'), w = d.writable.getWriter(), r = d.readable.getReader(), out = []; w.write(bytes).catch(() => { }); w.close().catch(() => { });
  try { for (;;) { const { done, value } = await r.read(); if (done) break; out.push(value); } } catch (e) { /* damaged end: keep what was read */ }
  return new TextDecoder('latin1').decode(await new Blob(out).arrayBuffer());
}
// Text of every page as pieces [y, x, text], from the top of the page to the bottom
async function pdfPages(buf) {
  const B = new Uint8Array(buf), s = new TextDecoder('latin1').decode(B), at = new Map(), objs = /(?:^|[^\d])(\d+) \d+ obj\b/g; let m;
  if (!s.slice(0, 1024).includes('%PDF')) throw new Error('This file is not a PDF.');
  if (/\/Encrypt\s+\d+ \d+ R/.test(s)) throw new Error('This PDF is protected with a password.');
  while ((m = objs.exec(s))) { const a = objs.lastIndex, e = s.indexOf('endobj', a), b = e < 0 ? s.length : e; at.set(+m[1], { a, b }); objs.lastIndex = b; }
  const head = n => { const o = at.get(n); if (!o) return ''; if (o.t != null) return o.t; const i = s.indexOf('stream', o.a); return o.h ??= s.slice(o.a, i > 0 && i < o.b ? i : o.b); };
  const data = async n => {
    const o = at.get(n), h = head(n); if (!o || o.t != null) return ''; let i = o.a + h.length + 6; if (s[i] === '\r') i++; if (s[i] === '\n') i++;
    const l = h.match(/\/Length\s+(\d+)(\s+\d+\s+R)?/), k = l && (l[2] ? +head(+l[1]).trim() : +l[1]), e = k ? i + k : s.lastIndexOf('endstream', o.b); return /FlateDecode/.test(h) ? inflate(B.subarray(i, e)) : s.slice(i, e);
  };
  for (const n of [...at.keys()]) if (/\/ObjStm/.test(head(n))) { const h = head(n), t = await data(n), c = +h.match(/\/N\s+(\d+)/)[1], f = +h.match(/\/First\s+(\d+)/)[1], q = t.slice(0, f).trim().split(/\s+/).map(Number); for (let i = 0; i < c; i++) if (!at.has(q[2 * i])) at.set(q[2 * i], { t: t.slice(f + q[2 * i + 1], i + 1 < c ? f + q[2 * i + 3] : undefined) }); }
  const val = (h, k) => { const q = h.match(new RegExp(`/${k}\\s*(?:(\\d+) \\d+ R|(<<))`)); if (!q) return ''; if (q[1]) return head(+q[1]); let n = 0; const a = q.index + q[0].length - 2, r = /<<|>>/g; r.lastIndex = a; for (let x; (x = r.exec(h));) if (!(n += x[0] === '<<' ? 1 : -1)) return h.slice(a, r.lastIndex); return ''; };
  const TOK = new RegExp(String.raw`(-?[\d.]+) (-?[\d.]+) Td|((?:-?[\d.]+ ){6})(Tm|cm)|(${PSTR})\s*(?:Tj|')|\[((?:${PSTR}|[^\]()])*)\]\s*TJ|/([\w.+-]+) Do\b|\b(BT)\b|(?:^|\s)([qQ])(?=\s)|(-?[\d.]+) TL\b|(T\*)`, 'g');
  async function text(h, c, out, dx, dy, deep) {
    let x = 0, y = 0, tl = 0; const xo = val(val(h, 'Resources'), 'XObject'), st = [];
    for (const t of c.matchAll(TOK)) {
      if (t[1]) { x += +t[1]; y += +t[2]; } else if (t[3]) { const v = t[3].trim().split(' ').map(Number); if (t[4] === 'Tm') [x, y] = [v[4], v[5]]; else { dx += v[4]; dy += v[5]; } }
      else if (t[5] || t[6] != null) { if (t[0].endsWith("'")) y -= tl; out.push([Math.round((y + dy) * 10) / 10, x + dx, t[5] ? pdfStr(t[5]) : (t[6].match(new RegExp(PSTR, 'g')) || []).map(pdfStr).join('')]); }
      else if (t[7]) { const r = xo.match(new RegExp(`/${t[7].replace(/[.+]/g, '\\$&')}\\s+(\\d+) \\d+ R`)), f = r && head(+r[1]); if (f && /\/Form\b/.test(f) && deep < 6) await text(f, await data(+r[1]), out, dx, dy, deep + 1); }
      else if (t[8]) x = y = 0; else if (t[10]) tl = +t[10]; else if (t[11]) y -= tl; else if (t[9] === 'q') st.push([dx, dy]); else if (st.length) [dx, dy] = st.pop();
    }
  }
  const list = [], walk = n => { const h = head(n); if (/\/Type\s*\/Pages\b/.test(h)) for (const k of (h.match(/\/Kids\s*\[([^\]]*)\]/)?.[1] || '').matchAll(/(\d+) \d+ R/g)) walk(+k[1]); else if (/\/Type\s*\/Page\b/.test(h)) list.push(h); };
  // a joined PDF has several catalogs, the trailer names the right one
  const root = [...s.matchAll(/\/Root\s+(\d+) \d+ R/g)].map(q => +q[1]).filter(n => at.has(n)).pop() ?? [...at.keys()].filter(n => /\/Type\s*\/Catalog\b/.test(head(n))).pop(); walk(+(head(root).match(/\/Pages\s+(\d+)/)?.[1] || 0));
  const pages = []; for (const h of list) { const q = h.match(/\/Contents\s*(\[[^\]]*\]|\d+ \d+ R)/), out = []; let c = ''; for (const k of (q?.[1] || '').matchAll(/(\d+) \d+ R/g)) c += await data(+k[1]) + '\n'; await text(h, c, out, 0, 0, 0); pages.push(out.sort((a, b) => b[0] - a[0] || a[1] - b[1])); }
  return pages;
}
const pdfRows = p => { const out = []; let y = null; for (const [q, , s] of p) { if (q === y) out[out.length - 1] += ' ' + s; else out.push(s); y = q; } return out; };

// Company OFP -> the same flight plan object as parseSimbrief in ofp.js
const PDFTYPE = ['B738', 'B38M', 'A332', 'A333', 'A339', 'A345', 'B77W'], PDFMON = 'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC';
const sHm = t => { const m = String(t || '').match(/(\d\d)[:.]?(\d\d)/); return m ? (+m[1] * 60 + +m[2]) * 60 : 0; }, pm = t => (t[0] === 'M' ? -1 : 1) * num(t.slice(1));
const dm5 = t => { const m = t.match(/([NS])(\d{2})(\d{3}) ?([EW])(\d{3})(\d{3})/), g = (d, x) => +d + +x / 600; return { lat: g(m[2], m[3]) * (m[1] === 'S' ? -1 : 1), lon: g(m[5], m[6]) * (m[4] === 'W' ? -1 : 1) }; }; // S06074E106397
// Runway from the navigation log (user, 2026-12-27): its first point is the far end of the take-off runway, the last one before the destination the threshold of the landing runway, both named by position (06S107E).
// Runways side by side are told apart by the side of the aerodrome they are on; Jakarta and Makassar by the position of the ends. Runways in several directions: only for landing, when the last leg is in line with one. Not certain = no runway.
const RWYEND = { WIII: [['07L', '25R', -6.121, 106.6383, -6.11, 106.67], ['07R', '25L', -6.1425, 106.6433, -6.13, 106.675]], WAAA: [['03', '21', -5.0925, 119.5433, -5.0675, 119.5583]] };
function logRwy(ap, w, to) {
  if (!w || !/^\d\d[NS]\d{3}[EW]$/.test(w.id) || ap.lat == null) return ''; const d = (a, b, c, e) => Math.hypot(a - c, (b - e) * Math.cos(c * Math.PI / 180)) * 60;
  for (const [l, h, a, b, c, e] of RWYEND[ap.icao] || []) { if (d(w.lat, w.lon, a, b) < .25) return to ? l : h; if (d(w.lat, w.lon, c, e) < .25) return to ? h : l; } if (RWYEND[ap.icao]) return '';
  const g = to ? gc(w, ap) : gc(ap, w), dif = x => ((g.t - x + 540) % 360) - 180, rw = rwdb().get(ap.icao)?.rw || [], many = new Set(rw.map(r => parseInt(r.id) % 18)).size > 1, l = rw.filter(r => !many || to && Math.abs(((w.mt - parseInt(r.id) * 10 + 540) % 360) - 180) < 13).map(r => ({ id: r.id, d: dif(parseInt(r.id) * 10) })).sort((a, b) => Math.abs(a.d) - Math.abs(b.d)); if (!l.length || g.d < .2 || g.d > 3 || Math.abs(l[0].d) > 50) return '';
  const n = l.filter(r => Math.abs(r.d - l[0].d) < 25); if (n.length === 1) return n[0].id; if (n.length > 2 || parseInt(n[0].id) !== parseInt(n[1].id)) return ''; const s = g.d * Math.sin(n[0].d * Math.PI / 180) * (to ? -1 : 1);
  return Math.abs(s) < .12 ? '' : n.find(r => r.id.endsWith(s < 0 ? 'L' : 'R'))?.id || '';
}
// Second source (user, 2026-12-27): the runway end nearest to the same point in the data of OurAirports (rwyends.js). Two ends almost as near = no answer
function oaRwy(ap, w, to) {
  if (!w || !/^\d\d[NS]\d{3}[EW]$/.test(w.id)) return ''; const m = (window.RWYPOS || '').match(new RegExp(`^${ap.icao}\\|(.*)$`, 'm')), l = (m?.[1] || '').split(';').filter(Boolean).flatMap(q => { const [a, b, c, d, e, f] = q.split(','); return [[a, d, b, c], [d, a, e, f]]; }).map(([i, o, a, b]) => ({ id: to ? i : o, d: gc(w, { lat: +a, lon: +b }).d })).sort((a, b) => a.d - b.d);
  return l.length && l[0].d < .3 && (!l[1] || l[1].d - l[0].d > .1) ? l[0].id : '';
}
const inLine = (w, id) => Math.abs(((w.mt - parseInt(id) * 10 + 540) % 360) - 180) < 15; // third check, landing only: the last leg leads along the runway
function rwyOf(ap, w, to, type) { // also the length: a wide-body is not planned on less than 2400 m, others not on less than 1800 m
  const r = rwyTwo(ap, w, to), len = r.id && rwdb().get(ap.icao)?.rw.find(x => x.id === r.id)?.len, min = /^(A3|B77)/.test(type) ? 2400 : 1800;
  return len && len < min ? { id: '', bad: 1, t: `${to ? 'Landing' : 'Take-off'} runway not certain: ${r.id} by the OFP has only ${n0(len)} m. Choose it yourself` } : r;
}
function rwyTwo(ap, w, to) { // runway and how sure it is. The navigation log decides, OurAirports confirms it; when they do not agree there is no runway
  const a = logRwy(ap, w, to), b = oaRwy(ap, w, to), k = to ? 'Landing' : 'Take-off'; if (!a && !b) return { id: '', t: '' };
  if (a && b) return a === b ? { id: a, ok: 1, t: `${k} runway ${a}: OFP and OurAirports agree${to && inLine(w, a) ? ', in line with the last leg' : ''}` } : { id: '', bad: 1, t: `${k} runway not certain: ${a} by the OFP, ${b} by OurAirports. Choose it yourself` };
  if (a) return { id: a, t: `${k} runway ${a}: from the OFP only, please check` }; if (to && !inLine(w, b)) return { id: '', bad: 1, t: `${k} runway not certain: ${b} by OurAirports, but the last leg does not fit. Choose it yourself` };
  return { id: b, t: `${k} runway ${b}: position by OurAirports${to ? ', in line with the last leg' : ''}, please check` };
}
const logProc = w => /^[A-Z]{2,5}\d[A-Z]$/.test(w?.awy || '') ? w.awy : ''; // SID or STAR in the airway column
const dmF = t => dm5(t.replace(/[.\s]/g, '')); // S0607.4 E10639.7

function pdfLog(lines, taxi, elev, wind) { // navigation log: two lines for each point; FIR boundaries and ETOPS points are joined with the leg they are in
  const W1 = /^ {4}\d{4}  (.{6}) (.{13}) (\d{3})T +\d+ +(\d+) +(\S+) +(\S+) +(\d+) +(\d+)\s*$/, W2 = /^ {4}(\d{4}) {4}([NS]\d{4}\.\d[EW]\d{5}\.\d) +(\d+)M +(\d+) +(\d+)(?: +(\d{3}))? +(\d{3})(\d{3})\s*$/, out = []; let fx = [], fir = '', phase = 'CLB', wi = 0;
  for (let i = 0; i + 1 < lines.length; i++) {
    const a = lines[i].match(W1), b = a && lines[i + 1].match(W2); if (!b) continue; i++; const p = dmF(b[2]), [id, frq = ''] = a[2].trim().split(/\s+/), prev = out[out.length - 1];
    if (/^FIR\//.test(id)) { fir = id.slice(4); fx.push([fir, p.lat, p.lon]); continue; } if (/^-(E\.|ETP)/.test(id)) continue;
    const t = a[6].match(/^([PM]\d+)\/(\d+)$/), dt = +b[4], ttot = sHm(b[1]), fl = /^\d+$/.test(a[5]) ? +a[5] : null;
    const w = wind.findIndex((q, k) => k >= wi && q[0] === id.slice(0, 7)); if (w >= 0) wi = w + 1;
    out.push({ id, name: '', awy: a[1].trim(), type: 'wpt', ...p, dist: dt - (prev?.dt || 0), dt, tt: +a[3], mt: +b[3], tas: +a[4], gs: +b[5], fl, wd: +b[7], ws: +b[8], oat: 0, dev: t ? pm(t[1]) : null, trop: t ? +t[2] * 1000 : 0, tleg: ttot - (prev?.ttot || 0), ttot, used: +a[7] - taxi, rem: +a[8], mora: num(b[6]) * 100, stage: phase, fir, frq, fx, wl: w >= 0 ? wind[w][1] : [] });
    if (id === 'TOC') phase = 'CRZ'; if (id === 'TOD') phase = 'DSC'; fx = [];
  }
  const end = out[out.length - 1]; if (!end) return out; end.type = 'apt'; end.fl = Math.round(elev[1] / 100);
  out.forEach((w, i) => { // levels that the OFP prints as CLB or DSC lie between the known ones
    if (w.fl == null) { let j = i; while (out[j].fl == null) j++; const p = out[i - 1] || { fl: elev[0] / 100, dt: 0 }, q = out[j]; w.fl = Math.round(p.fl + (q.fl - p.fl) * (w.dt - p.dt) / Math.max(1, q.dt - p.dt)); }
    w.oat = w.dev != null ? Math.round(Math.max(-56.5, 15 - 0.198 * w.fl) + w.dev) : windAt(w.wl, w.fl)?.[2] ?? Math.round(Math.max(-56.5, 15 - 0.198 * w.fl));
  });
  return out;
}
function pdfNotams(pages) { // two columns on each page, sorted by aerodrome and FIR
  const apt = {}, firs = {}; let to = null, n = null;
  for (const p of pages) for (const col of [p.filter(q => q[1] < 297), p.filter(q => q[1] >= 297)]) for (const l of pdfRows(col).map(x => x.trim())) {
    const h = l.match(/(AIRPORT|FIR)\s*:\s*([A-Z]{4})$/), i = l.match(/^([A-Z]\d{4}\/\d\d)\b/);
    if (h) { n = null; to = (h[1] === 'FIR' ? firs : apt)[h[2]] ||= []; continue; }
    if (!l || /^(NOTAM (PACKAGE|BRIEFING)|Valid From|PAGE \d|[A-Z]{3}\w{1,4} - \d\d\/\d\d\/\d\d$|NO SIGNIFICANT NOTAM)/.test(l) || !to) continue;
    if (i && /NOTAM/.test(l)) { n = { id: i[1], text: l, from: '', to: '' }; to.push(n); } else if (n) { n.text += '\n' + l; const d = l.match(/^([BC])\)\s*(\d{10}|PERM)/); if (d) n[d[1] === 'B' ? 'from' : 'to'] = d[2]; }
  }
  const uniq = l => [...new Map(l.map(x => [x.id, x])).values()]; for (const k in apt) apt[k] = uniq(apt[k]);
  for (const k in firs) firs[k] = uniq(firs[k]);
  return { apt, firs, cut: 0 };
}
function pdfWx(pages) { // [kind, ICAO, reports]
  const out = []; for (const l of pages.flatMap(pdfRows).map(x => x.trim())) { const h = l.match(/^(.*?) ?AIRPORT\s*:\s*([A-Z]{4})$/); if (h) out.push([h[1], h[2], '']); else if (out.length && l && !/^(WEATHER BRIEFING|Upload time|PAGE \d|THE FOLLOWING|BADAN|BIDANG|WHICH)/.test(l)) out[out.length - 1][2] += ' ' + l; }
  return out.map(([k, i, t]) => { const r = t.trim().split(/(?=\b(?:TAF|METAR|SPECI)\b)/).map(x => x.trim().replace(/=$/, '')), f = q => r.filter(x => q.test(x)).join('\n'); return { k, icao: i, taf: f(/^TAF/), metar: f(/^(METAR|SPECI)/).replace(/^(METAR|SPECI) /, '') }; });
}
function pdfNav(lines, gen, firs) { // briefing inside the NAVBLUE package: METAR, TAF and NOTAMs of the aerodromes, then SIGMET and NOTAMs of the FIRs
  const Y = new Date(gen).getUTCFullYear(), wx = {}, apt = {}, fir = {}, day = (t, y) => String(y).slice(-2) + p2(PDFMON.indexOf(t.slice(2, 5)) / 3 + 1) + t.slice(0, 2) + t.slice(5), end = n => { if (n) { n.text = n.body.join(n.sig ? ' ' : '\n'); if (!n.sig && !/\bE\)/.test(n.text)) n.text = `A) ${n.at} B) ${n.from} C) ${n.to}\nE) ${n.text}`; delete n.body; delete n.at; delete n.sig; } };
  const near = t => { const d = [-1, 0, 1].map(k => Date.UTC(Y, new Date(gen).getUTCMonth() + k, +t.slice(0, 2), +t.slice(2, 4), +t.slice(4))).sort((a, b) => Math.abs(a - gen) - Math.abs(b - gen))[0]; return iso(d).replace(/-/g, '').slice(2) + t.slice(2); };
  let n = null, rep = null, enr = 0, cur = firs[0] || ''; const isFir = new Set([...firs, ...lines.flatMap(l => l.match(/^([A-Z]{4}) SIGMET /)?.[1] || l.match(/^[A-Z].{24}([A-Z]{4}) +\d+ +\d+ +[\d.]+ +[A-Z]{3} /)?.[1] || [])]);
  for (const l of lines) {
    const w = l.match(/^(METAR|SPECI|TAF) +([A-Z]{4}) +(.*)/), s = l.match(/^([A-Z]{4}) (SIGMET \S+) VALID (\d{6})\/(\d{6})/), h = l.match(/^-\s+([A-Z]{4})\s+(?:[A-Z]{4} )*([A-Z]{1,2}\d{1,4}\/(\d\d))(?: \([\d\/]+\))?\s+(\d\d[A-Z]{3}\d{4})(?: (\d{4}))?-(\d\d[A-Z]{3}\d{4}|PERM|UFN)(?: (\d{4}))?( EST)?/);
    if (w) { end(n); n = null; rep = wx[w[2]] ||= {}; rep.k = w[1] === 'TAF' ? 'taf' : 'metar'; rep[rep.k] = (rep.k === 'taf' ? 'TAF ' : '') + w[2] + ' ' + w[3]; }
    else if (s) { end(n); rep = null; enr = 1; cur = s[1]; (fir[cur] ||= []).push(n = { id: s[2], from: near(s[3]), to: near(s[4]), body: [l], sig: 1 }); }
    else if (h) { end(n); rep = null; if (enr && isFir.has(h[1])) cur = h[1]; const to = enr ? fir[cur || h[1]] ||= [] : apt[h[1]] ||= []; to.push(n = { id: h[2], at: h[1], from: day(h[4], h[5] || 2000 + +h[3]), to: h[6].length < 5 ? 'PERM' : day(h[6], h[7] || 2000 + +h[3]) + (h[8] || ''), body: [] }); }
    else if (/^\s+\S/.test(l) || n?.sig && l === '-') { const t = l.trim().replace(/\s+/g, ' '); if (n) n.body.push(t); else if (rep) rep[rep.k] += ' ' + t; }
    else if (l.trim()) { end(n); n = rep = null; if (/^NO (SIGMET|AIRMET|PIREP) REPORTS/.test(l)) enr = 1; }
  }
  end(n); return { wx: Object.entries(wx).map(([icao, r]) => ({ k: '', icao, metar: (r.metar || '').replace(/=$/, ''), taf: (r.taf || '').replace(/=$/, '') })), apt, firs: fir };
}
function parseOfp(pages) {
  const of = re => pages.filter(p => p.slice(0, 6).some(q => re.test(q[2]))), brief = of(/GARUDA INDONESIA BRIEF PAGE/);
  const lines = brief.flatMap(p => pdfRows(p).filter(l => !/^\s*(GARUDA INDONESIA BRIEF )?PAGE \d+ OF \d+/.test(l))), T = lines.join('\n'), g = (re, i = 1) => T.match(re)?.[i] ?? '', no = m => { throw new Error(m); };
  if (!brief.length || !/COMPUTERIZED FLIGHT PLAN/.test(T)) no(pages.some(p => p.length) ? 'No OFP in the Garuda company layout was found in this PDF.' : 'No readable text was found in this PDF. The EFB needs the original company OFP, not a scan or a printed copy.');
  const r = T.match(/^(\w{3,8}) +(\d\d)([A-Z]{3})(\d\d) ETD (\d{4})Z +ETA (\d{4})Z \/ FT (\d{4}) +IFR (\S+)/m), rt = T.match(/POD\/POA : (\w{4})\/(\w{4})/), type = g(/^-(\w{3,4})\/[HMLJ]-/m); if (!r || !rt) no('The dispatch release in this PDF could not be read.');
  if (!PDFTYPE.includes(type)) no(`This OFP is for the aircraft type ${type || '(not found)'}, which vGIA does not have.`);
  const day = Date.UTC(2000 + +r[4], PDFMON.indexOf(r[3]) / 3, +r[2]), std = day + sHm(r[5]) * 1000, blk = sHm(r[7]), sta = std + blk * 1000, comp = day + sHm(g(/COMPUTED (\d{4})/)) * 1000, gen = comp > std ? comp - 864e5 : comp;
  const fu = l => { const m = T.match(new RegExp(`^(\\d{6}) +\\.\\. \\.\\. +(?:(\\d\\d:\\d\\d) +)?${l}`, 'm')); return m ? [+m[1], sHm(m[2])] : [0, 0]; };
  const [trip, ete] = fu('TRIPF'), [cont, tc] = fu('CONTINGENCY'), [res, tr] = fu('FINAL RESERVE'), [altn, ta] = fu('ALTN'), [hold, th] = fu('EXTRA HOLDING'), [add, td] = fu('ADDITIONAL'), [tank, tt] = fu('TANKERING'), [disc, ti] = fu('DISCRETIONARY'), [tkof, te] = fu('TKOF'), [taxi] = fu('TAXI'), [block] = fu('BLOCK');
  if (!trip || !block || !ete) no('The fuel figures in this PDF could not be read.');
  const lim = k => num(g(new RegExp(`${k} +\\d{6} +MAX (\\d{6})`))), ezf = num(g(/EZF +(\d{6})/)), pax = num(g(/EST PAX .*TOTAL : (\d+)/)), pld = num(g(/EST PLD (\d+)/)), cargo = num(g(/EST CGO (\d+)/)) || (pax ? 0 : pld); // GIA1 and GIA3791 print the payload only
  const px = (T.match(/ADL(\d+)\/CHD(\d+)\/INF(\d+)/) || [0, pax, 0, 0]).slice(1).map(Number), seats = px[0] + px[1]; // standard weights as in load() of perf.js, the rest of the payload is baggage
  let pw = paxStd(rt[1], rt[2])[0], bag = pld - cargo - px[0] * pw - px[1] * 35 - px[2] * 10; if (bag < 0 && px[0]) { pw = Math.max(0, pw + bag / px[0]); bag = 0; }
  const bw = seats ? Math.max(0, bag) / seats : 0, rows = lines.flatMap((l, i) => /^ {8}ELEV +-?\d+/.test(l) ? [i] : []), elev = rows.map(i => num(lines[i].match(/ELEV +(-?\d+)/)[1]));
  const wind = [], lv = { l: [] }; for (const l of lines) { if (/^ +(FL\d{3} +){3}/.test(l)) lv.l = l.match(/FL\d{3}/g).map(x => +x.slice(2)); const m = l.match(/^(\S+) +((?:\d{6}[PM]\d\d ?){3,})$/); if (m) wind.push([m[1], m[2].trim().split(/ +/).map((q, i) => [lv.l[i], +q.slice(0, 3), +q.slice(3, 6), pm(q.slice(6))])]); }
  wind.shift(); // the first row is the departure aerodrome
  const wps = pdfLog(lines.slice(rows[0], rows[1]), taxi, elev, wind), last = wps[wps.length - 1]; if (wps.length < 3 || last.id !== rt[2]) no('The navigation log in this PDF could not be read.');
  const iata = i => g(new RegExp(`\\b([A-Z]{3})/${i}\\b`)), rf = [...new Set([...g(/^FIRS +(.*)/m).matchAll(/([A-Z]{4})\//g)].map(m => m[1]))], nav = pdfNav(lines, gen, rf), // rf: FIRs entered on the way, the one of the departure is not in it
    until = pages.flat().map(q => q[2].match(/Valid Until : (\d{12})/)?.[1]).filter(Boolean).pop(), stale = until && until < iso(gen).replace(/-/g, '') + hm(gen).replace(':', ''), // attachments of another day are left out
    wx = [...nav.wx, ...stale ? [] : pdfWx(of(/WEATHER BRIEFING/))], nt = stale ? { apt: {}, firs: {}, cut: 0 } : pdfNotams(of(/NOTAM (PACKAGE|BRIEFING)/)), rep = i => wx.find(x => x.icao === i) || {}; Object.assign(nt.apt, nav.apt); for (const k of Object.keys(nav.firs).sort((a, b) => rf.indexOf(a) - rf.indexOf(b))) nt.firs[k] = nav.firs[k];
  const ap = (i, p, e) => { const a = AP[i], d = rwdb().get(i); return { icao: i, iata: iata(i) || a?.iata || d?.iata || '', name: a?.name || d?.name || i, elev: e ?? a?.elev ?? d?.elev ?? 0, ta: a?.ta || 0, tl: 0, lat: p?.lat ?? a?.lat, lon: p?.lon ?? a?.lon, rwy: '', metar: rep(i).metar || '', taf: rep(i).taf || '', notams: nt.apt[i] || [] }; };
  const from = ap(rt[1], dmF(lines.slice(rows[0], rows[0] + 3).join(' ').match(/[NS]\d{4}\.\d ?[EW]\d{5}\.\d/)[0]), elev[0]), to = ap(rt[2], last, elev[1]);
  const sid = logProc(wps[0]), star = logProc(last), rwc = [rwyOf(from, wps[0], 0, type), rwyOf(to, wps[wps.length - 2], 1, type)]; from.rwy = rwc[0].id; to.rwy = rwc[1].id;
  const altns = []; lines.forEach((l, i) => { const m = l.match(/^([A-Z]{4}) +\d{3} +(\d{4}) +(\d{3}) +([PM]\d+) +(\d{3}) +(\d\d\.\d\d) +(\d{6})\s*$/); if (!m) return; let q = ''; while (lines[++i] && /^ {9}[A-Z]/.test(lines[i])) q += ' ' + lines[i].trim();
    const w = altns.length ? [] : pdfLog(lines.slice(rows[1] + 1, rows[2]), 0, [elev[1], elev[2] || 0], []); altns.push({ ...ap(m[1], w[w.length - 1], altns.length ? undefined : elev[2]), burn: +m[7], time: sHm(m[6]), dist: +m[2], ttk: +m[3], wc: pm(m[4]), fl: +m[5], wps: w, route: q.trim().replace(new RegExp(`^${rt[2]} | ${m[1]}$`, 'g'), '') }); });
  const good = altns.filter(a => a.lat != null), toc = wps.find(w => w.id === 'TOC') || wps.reduce((a, b) => b.fl > a.fl ? b : a), top = Math.max(...wps.map(w => w.fl)), crz = g(/CRZ-(\S+)/), sch = T.match(/CLB-(\S+) +CRZ-\S+ +DSC-(\S+)/);
  const sum = [...T.matchAll(/^(\S+) +\d{6} +(\d{6}) +(\d\d:\d\d) +(\d{3})\s*$/gm)], lvls = [0, 1, 2].map(i => i && sum[i] ? { ci: crz.replace(/\D/g, ''), burn: +sum[i][2], time: sHm(sum[i][3]), fl: +sum[i][4] - top + toc.fl } : null), corr = T.match(/IN TOW (\d+)KGS\/(\d+)KGS/), pf = T.match(/TRIPF INCL +([+-]?[\d.]+)PCT (\w+)/);
  // ATC flight plan without the name in item 19, or the name behind the remarks
  let fpl = g(/^(\(FPL-[\s\S]*?\))\s*$/m); const cap = g(/PILOT IN COMMAND +: +CAPT\. (.+)/).trim(); if (cap) fpl = fpl.replace(new RegExp(cap.replace(/[^\w\s]/g, '.').split(/\s+/).join('\\s+'), 'g'), ''); fpl = fpl.replace(/\bC\/(?=[^\n]*\n?[^\n]*\)$)[\s\S]*\)$/, ')').replace(/\n [A-Z .']+\)$/, ')').replace(/\s*\)$/, ')');
  const f15 = fpl.match(/^-[NKM]\d{3,4}[FASM]\d{3,4} ([\s\S]*?)\n-/m)?.[1] || '', clock = '(\\d\\d:\\d\\d)Z', min = g(/DIVERSION TIME: (\d+)/), yes = /ETOPS FLIGHT: +YES/.test(T), era = (T.match(/ETOPS ALTERNATE:([ A-Z]*)/)?.[1] || '').trim().split(/\s+/).filter(Boolean);
  let etops = 0;
  if (yes) {
    const pts = [...T.matchAll(/^(-E\.(?:ENT|EXT)) (\S+) +\d+ NM (\d\d:\d\d) +(\w{4}) +(\S+)/gm)].map(m => { const p = dm5(m[2]), a = dm5(m[5]); return [m[1], { ...p, time: sHm(m[3]), icao: m[4], alat: a.lat, alon: a.lon }]; }), spot = i => pts.find(p => p[1].icao === i)?.[1];
    // the three cases of each equal time point stand side by side, 23 characters each
    const cs = lines.flatMap((l, i) => /^1EO +1ED/.test(l) ? [[0, 1, 2].map(k => { const c = lines.slice(i, i + 13).map(x => x.slice(k * 23, k * 23 + 23).trim()), v = n => c[n].split(/\s+/), ic = v(6), d = v(10).slice(1), w = v(11).slice(1); return [c[0], { ...dm5(c[1].slice(4)), burn: num(v(2).pop()), time: sHm(v(3)[1]), dist: num(v(4)[1]), dt: sHm(v(7)[1]), need: num(v(8)[1]), fl: num(v(9)[1]), apt: ic.map((q, j) => ({ icao: q, dist: num(d[j]), wc: pm(w[j] || 'P0') })) }]; })] : []);
    const etp = lines.flatMap((l, i) => { const m = l.match(/^ETP\d +(\w{4})\/(\w{4}) +(\d+)\/(\d+) +([PM]\d+)\/([PM]\d+) +(\d+) +(\d+) +-?\d+ +(\d{4})\/(\d{4})/); return m ? [{ ...dmF(lines[i + 1].trim()), time: sHm(m[9]), fob: +m[8], need: +m[7], dt: sHm(m[10]), db: +m[7], apt: [{ icao: m[1], dist: +m[3], wc: pm(m[5]) }, { icao: m[2], dist: +m[4], wc: pm(m[6]) }] }] : []; }); etp.forEach((p, i) => { p.cs = cs[i]; p.fl = cs[i]?.[1][1].fl || 100; });
    const cr = etp[+g(/SCENARIO AT : ETP(\d)/) - 1];
    etops = { given: 1, rule: min, pts, entry: pts[0]?.[1] || null, exit: pts[pts.length - 1]?.[1] || null, alts: era.map(i => { const w = T.match(new RegExp(`^${i} VALIDITY WINDOW ${clock} TO ${clock}`, 'm')); return { icao: i, lat: spot(i)?.alat ?? AP[i]?.lat ?? 0, lon: spot(i)?.alon ?? AP[i]?.lon ?? 0, from: w?.[1] || '..:..', to: w?.[2] || '..:..' }; }), etp, crit: cr ? { lat: cr.lat, lon: cr.lon, type: 'etp', fob: cr.fob, need: cr.need } : null };
  }
  const own = [rt[1], rt[2], ...good.map(a => a.icao)], more = k => [...new Set([...wx.filter(x => k.test(x.k)).map(x => x.icao), ...(k.test('ENROUTE') ? era : [])])].filter(i => !own.includes(i)).map(i => { const a = ap(i); return { icao: i, iata: a.iata, name: a.name, rwy: '', metar: a.metar, taf: a.taf, notams: nt.apt[i] || null }; });
  const rmk = g(/13\. REMARKS:([\s\S]*?)\nI HEREBY/).replace(/\s+/g, ' ').trim();
  const o = { src: 'OFP PDF', gen, airac: '', release: String(num(g(/REV NBR (\d+)/)) || 1), from, to, altns: good, sid, star, rwc: rwc.filter(x => x.t), route: [sid, noProc(f15.replace(/\/[NKM]\d{3,4}[FASM]\d{3,4}/g, '').replace(/\s+/g, ' ')), star].filter(Boolean).join(' '), fl: toc.fl, steps: '', ci: /^CI/.test(crz) ? String(num(crz.slice(2))) : '', mach: /^M/.test(crz) ? '.' + crz.slice(1) : '',
    dist: num(g(/ROUTE DIST +(\d+)/)) || last.dt, gc: num(g(/G\/C DIST \S+ +(\d+)/)), wc: pm(g(/AVG COMP ([PM]\d+)/) || 'P0'), tas: num(g(/AVG\.TAS +\d+ \/ (\d+)/)), std, sta, ete, taxi: Math.max(0, blk - ete), pax, px, bags: seats, cargo, frt: 1, payload: pld, pw, bw,
    f: { taxi, trip, cont, altn, res, add, hold, tank, disc, block, tkof, land: tkof - trip }, ft: { cont: tc, res: tr, add: td, hold: th, tank: tt, altn: ta, disc: ti, end: te }, wt: { dow: ezf - pld, zfw: ezf, mzfw: lim('EZF'), tow: ezf + tkof, mtow: lim('ETW'), lw: ezf + tkof - trip, mlw: lim('ELW') },
    wps, etops, era, tlr: null, rid: g(/REF PLAN (\d+)/), perf: pf ? Math.abs(+pf[1]) * (pf[2] === 'LOW' ? -1 : 1) : 0, lvls, corr: corr ? [+corr[1], +corr[2]] : [null, null], eta: sta, blk, rmk: rmk === 'NONE' ? '' : rmk, prof: sch ? [sch[1], crz, sch[2]] : null, fpl, dx: '', cpt: '', pk: { toa: more(/TAKE ?OFF/), era: more(/ENROUTE/), ...firFit(nt.firs, std, sta) } };
  return { no: r[1], callsign: r[1], type, reg: r[8], o };
}
function ofpDate(o, day) { // the same flight on another date; clock times stay
  const d = day - Math.floor(o.std / 864e5) * 864e5, x = new Date(day); if (!d) return; o.std += d; o.sta += d; o.eta += d;
  o.fpl = (o.fpl || '').replace(/DOF\/\d{6}/, 'DOF/' + String(x.getUTCFullYear()).slice(2) + p2(x.getUTCMonth() + 1) + p2(x.getUTCDate()));
}
async function pdfLive(o) { // METAR and TAF that the PDF does not have: latest real reports (BMKG, NOAA) as on the weather page
  if (Math.abs(o.std - Date.now()) > 1296e5) return;
  await Promise.all([o.from, o.to, ...o.altns.slice(0, 4)].filter(p => !p.metar || !p.taf).map(async p => { const r = await wqMetar(p.icao).catch(() => null); if (!r) return; for (const k of ['metar', 'taf']) if (!p[k] && r[k]) { p[k] = r[k].replace(/^METAR /, ''); p.live = r.src; } }));
}
async function rwyLoad() { // newest positions of the runway ends from the server, renewed there with every AIRAC cycle; rwyends.js is the start and stays without an answer
  if (rwyLoad.ok) return; try { const r = await fetch(HOME + 'api/runways', { signal: AbortSignal.timeout(5000) }), j = r.ok && await r.json(); if (j?.txt) { window.RWYPOS = j.txt; rwyLoad.ok = j.airac; } } catch (e) { /* the built-in list */ }
}
function pdfDialog(err = '') {
  const pos = rwyLoad();
  dialog('Import OFP PDF', `<p class="mu">Choose your OFP in the Garuda company layout. It is read on this device and not uploaded.</p><label class="f">OFP file<input type="file" id="opf" accept="application/pdf,.pdf"></label><p id="im" class="sm ${err ? 'bad' : 'mu'}" role="status">${esc(err)}</p>`, [['Cancel']]);
  $('#opf').onchange = async e => { const f = e.target.files[0]; if (!f) return; $('#im').className = 'mu sm'; $('#im').textContent = 'Reading…'; try { await pos; const h = parseOfp(await pdfPages(await f.arrayBuffer())); if ($('#opf')) pdfConfirm(h); } catch (x) { if ($('#opf')) pdfDialog('Not loaded: ' + (x instanceof TypeError || x instanceof RangeError ? 'the layout of this OFP could not be read.' : x.message)); } };
}
function pdfHas(o) { // what the PDF holds
  const a = [o.from, o.to, ...o.altns], w = a.filter(p => p.metar || p.taf).length, fir = Object.values(o.pk.firs).flat(), sig = fir.filter(n => /^SIGMET/.test(n.id)).length, n = a.reduce((s, p) => s + p.notams.length, 0) + fir.length - sig;
  return `Read from the PDF: weather of ${w} of ${a.length} aerodromes, ${n} NOTAMs, ${sig} SIGMETs. ${w < a.length ? 'Missing METAR and TAF are filled with the latest real reports when the flight is within 36 hours. ' : ''}${n ? '' : 'There is no source for missing NOTAMs: check them yourself.'}`;
}
function pdfConfirm(h) {
  const o = h.o, old = o.sta < Date.now(); const vb = typeof VA !== 'undefined' && VA.linked(), bk = {}; let busy = false, day = Math.floor(o.std / 864e5) * 864e5; if (old) { day = Math.floor(Date.now() / 864e5) * 864e5; if (day + o.std % 864e5 < Date.now()) day += 864e5; }
  dialog(`${h.callsign} ${o.from.icao}–${o.to.icao}`, `<p class="mu sm">Flying at another time than the OFP? Type your own ETD.</p><div class="form">${field('Flight date (UTC)', 'date', iso(day), 'type="date"')}${field('Your ETD (UTC)', 'etd', hm(o.std).replace(':', ''), 'inputmode="numeric" maxlength="5"')}</div>${vb ? '<label class="bkc"><input type="checkbox" name="book" id="bkc" disabled> Book this flight in vAMSYS</label><p id="bki" class="mu sm" role="status">Looking for the flight in vAMSYS…</p>' : ''}<p class="mu sm">${old ? 'The time of this OFP has passed, so the next possible date is filled in. ' : ''}${pdfHas(o)}</p><p id="im" class="bad sm"></p>`, [['Cancel'], ['Import', 'p', v => { const d = Date.parse(v.date + 'T00:00Z'); if (isNaN(d)) { $('#im').textContent = 'Enter the date.'; return false; } const t0 = BK.time(v.etd); if (t0 == null) { $('#im').textContent = 'Enter the ETD as HHMM.'; return false; } if (busy) return false; const go = () => { ofpDate(o, d); ofpTime(o, t0); $('#im').className = 'mu sm'; $('#im').textContent = 'Loading…'; pdfLive(o).then(() => { if ($('#im')) { setSrc('pdf'); takeSb(h); } }); }; if (!$('#bkc')?.checked) { go(); return false; }
    busy = true; $('#im').className = 'mu sm'; $('#im').textContent = 'Booking in vAMSYS…'; const pax = o.px ? o.px[0] + o.px[1] : o.pax;
    BK.book({ r: bk.r, ac: bk.a, std: d + t0, cs: h.callsign, pax, cargo: o.cargo, route: noProc(o.route), fl: o.fl * 100 }).then(() => { busy = false; if ($('#im')) { toast('Flight booked in vAMSYS'); go(); } }, e => { busy = false; if ($('#im')) { $('#im').className = 'bad sm'; $('#im').textContent = `Not booked: ${BK.why(e)} You can untick the booking and import the plan only.`; } }); return false; }]]);
  if (old) { let own = false; const D = $('#modal [name=date]'), T = $('#modal [name=etd]'); D.addEventListener('input', () => { own = true; }); T.addEventListener('input', () => { const t = BK.time(T.value); if (own || t == null) return; const d0 = Math.floor(Date.now() / 864e5) * 864e5; D.value = iso(d0 + (d0 + t < Date.now() ? 864e5 : 0)); }); } // the next possible date for the ETD typed
  if (vb) pdfBook(h, bk, () => { const e = $('#modal [name=date]'), t = $('#modal [name=etd]'); return Date.parse((e?.value || iso(day)) + 'T00:00Z') + (BK.time(t?.value) || 0); });
}
async function pdfBook(h, bk, std) { // the flight and the aircraft of the OFP in vAMSYS (user, 2026-12-27)
  const say = (t, bad) => { const e = $('#bki'); if (e) { e.className = (bad ? 'bad' : 'mu') + ' sm'; e.innerHTML = t; } }; if (!VA.more()) { say('To book from the EFB, allow bookings in vAMSYS once on this device, then import the PDF again. <button type="button" class="btn" data-a="pdfAllow">Allow bookings</button>'); return; }
  try { await BK.sched(); } catch (e) { return say(esc(e.message), true); } if (!$('#bkc')) return; const o = h.o, n = x => String(x).replace(/-/g, '');
  act.pdfAgain = () => { say('Reading the flights of vAMSYS again…'); pdfBook(h, bk, std); };
  const look = () => { bk.r = BK.find(h.callsign, o.from.icao, o.to.icao, std()); bk.a = bk.r && BK.craft(bk.r).find(a => n(a.reg) === n(h.reg)); return bk.a; }; if (!look()) { say('Reading the flights of vAMSYS again…'); await BK.sched(true).catch(() => {}); if (!$('#bkc')) return; look(); } /* staff may just have changed the route */
  if (!bk.r) return say(`${esc(h.callsign)} ${esc(o.from.icao)}–${esc(o.to.icao)} is not in vAMSYS. If staff have just added it, wait a minute and check again. You can still import the plan without a booking. <button type="button" class="btn" data-a="pdfAgain">Check again</button>`, true);
  if (!bk.a) return say(`${BK.d.ac.some(a => n(a.reg) === n(h.reg)) ? `vAMSYS does not offer ${esc(bk.r.cs)} with the fleet of ${esc(h.reg)}, only with ${esc([...new Set(BK.craft(bk.r).map(a => a.type))].join(', '))}` : `${esc(h.reg)} is out of service or not in vAMSYS`}. Please contact staff. You can still import the plan without a booking.`, true);
  $('#bkc').disabled = false; $('#bkc').checked = true; say(`${esc(bk.r.cs)} with ${esc(bk.a.reg)} will be booked when you press Import. vAMSYS cannot store the PDF itself.`);
}
act.pdfAllow = () => { const back = VA.back; VA.back = () => new URL(HOME, location.href).href.replace(/index\.html$/, ''); VA.login('write').catch(() => { VA.back = back; toast('The page of vAMSYS could not be opened'); }); };
function ofpTime(o, t) { // another ETD on the same day: the whole flight moves
  const s = t - o.std % 864e5; if (!s) return; o.etd0 ||= hm(o.std).replace(':', ''); if (o.etops?.given) for (const a of o.etops.alts) for (const k of ['from', 'to']) { const w = BK.time(a[k]); if (w != null) a[k] = hm(((w + s) % 864e5 + 864e5) % 864e5); } /* printed windows move with the flight */ o.std += s; o.sta += s; o.eta += s; o.fpl = (o.fpl || '').replace(new RegExp('-' + o.from.icao + '\\d{4}'), '-' + o.from.icao + hm(o.std).replace(':', ''));
}
// Another ETD, until off block: press STD on the dashboard (user, 2026-12-29: for all members when the aircraft is delayed, no box any more)
const etdMay = f => !!f && !f.closed && !f.t.out, etdUp = f => f.o.src === 'OFP PDF' ? !!f.o.etd0 && f.o.etd0 !== hm(f.std).replace(':', '') : !!f.std0 && f.std0 !== f.std;
function etdMove(f, std) { // the whole flight moves: plan, STA, ATC flight plan, ETOPS windows; the acceptance is open again
  const o = f.o, s = std - f.std; if (!s) return false; ofpTime(o, std % 864e5); ofpDate(o, Math.floor(std / 864e5) * 864e5); f.std = std; f.sta += s; f.sign = null; return true;
}
act.etd = () => {
  const f = F(); if (!etdMay(f)) return; const own = f.o.src === 'OFP PDF', up = etdUp(f);
  dialog('Update ETD', `<p>${esc(f.callsign)} · ${up ? `${own ? 'in the OFP ' + esc(f.o.etd0) + 'Z' : `STD ${dmy(f.std0)} ${hm(f.std0)}Z`} · ETD` : 'STD'} ${dmy(f.std)} ${hm(f.std)}Z</p><div class="form">${field('Date (UTC)', 'd', iso(f.std), 'type="date"')}${field('New ETD (UTC)', 't', '', 'inputmode="numeric" maxlength="5" placeholder="HHMM"')}</div><p class="sm mu">The whole plan moves with the ETD.${f.sign ? ' You have to accept the flight again.' : ''} The booking in vAMSYS keeps its time.</p><p id="etbM" class="bad sm" role="alert"></p>`, [['Cancel'], ['Update ETD', 'p', v => {
    const bad = t => { $('#etbM').textContent = t; return false; }, d = Date.parse(v.d + 'T00:00Z'), t = BK.time(v.t); if (!etdMay(f)) return; if (t == null) { $('#modal [name=t]').focus(); return bad('Enter the ETD as HHMM.'); } if (isNaN(d)) return bad('Enter the date.');
    if (d + t < Date.now() - 36e5) return bad('This time is in the past. Check the date.'); const was = !!f.sign, std = f.std; if (!etdMove(f, d + t)) return bad('This is already the ETD.'); if (!own) { f.std0 ||= std; if (f.std0 === f.std) delete f.std0; }
    save(); toast(`ETD ${hm(f.std)}Z, ${dmy(f.std)}${was ? '. A new acceptance is needed.' : ''}`); if (own) pdfLive(f.o).then(() => { save(); if (page === 'briefing' && !typing()) render(); });
  }]]); $('#modal [name=t]').focus();
};
