// Database of the Aircraft Maintenance Log (AML): pages, Hold Item List (HIL) and AOG. Used by vGIA (techlog.js) and by the MCC page of the IJV home page (mcc.js).
// One page = one slip = one discrepancy, numbered 00 to 99 for each aircraft. States: nil, review (category A, B or not in the MEL, MCC decides),
// hil (deferred), shop (AOG, wherever the aircraft stands (user, 2026-12-28: never called hangar); with p.aog = MCC has set an expected date), closed, void (withdrawn by the pilot).
// amlDb reads the copy in this browser, amlEdit changes it; amlsync.js shares it with the server. The server runs amlLate of this file too, so nothing here may need the browser when it is loaded.
'use strict';
const AMLKEY = 'ijv-aml-1', AMLWAIT = 864e5; // MCC has 24 hours to review
const amlC = { s: null, d: null };
// Technical handling per station (list of the user, 2026-12-26): maintenance organisation (AMO) and handling company. Not the ground handling, that is BPSTN in briefpkg.js.
const AMOS = Object.fromEntries(`RKSI|KOREAN AIRLINES|KOREAN AIR LINE CO. LTD
VTBS|KLM|KLM
EHAM|NAYAK-LM|NAYAK AIRCRAFT SERVICE NETHERLANDS BV
VHHH|PAPAS|PAN ASIA PACIFIC AVIATION SERVICE LIMITED
ZSPD|HAECO SHANGHAI|TAIKOO AIRCRAFT ENGINEERING SERVICES CO. LTD
WMKK|DVIATION TECHNICS|DVIATION
YSSY|CATHAY PACIFIC|CATHAY PACIFIC
YMML|CATHAY PACIFIC|CATHAY PACIFIC
RJTT|JALEC|JAPAN AIRLINES CO. LTD
RJAA|JALEC|JAPAN AIRLINES CO. LTD
OEMA|NAGS|NAGS
OEJN|NAGS|NAGS
WSSS|SIAEC|SIA ENGINEERING COMPANY LIMITED
ZGGG|AMECO|AIRCRAFT MAINTENANCE & ENGINEERING CORPORATION - BEIJING
OTHH|QATAR AIRWAYS|QATAR AIRWAYS GROUP Q.C.S.C.`.split(/\r?\n/).map(l => { const [i, amo, co] = l.split('|'); return [i, { amo, co }]; }));
const amoOf = i => /^W[AIR]/.test(i || '') ? { amo: 'GMF AEROASIA', co: 'PT GAPURA ANGKASA' } : AMOS[i] || null; // Jakarta stands for all of Indonesia (user)
const amlNew = () => ({ v: 1, pages: [], seq: {} });
function amlParse(s) { let d = null; try { d = JSON.parse(s); } catch (e) { /* damaged: start again */ } if (!Array.isArray(d?.pages)) d = amlNew(); d.seq ??= {}; return d; }
// Nobody reviewed within 24 hours: troubleshooting. An aircraft that is AOG is unserviceable until MCC returns it to service, never by itself (user, 2026-12-26).
// Done by the server, and by each browser for its own copy; the result does not depend on when it is done.
const amlDl = p => (p.rv || p.at) + AMLWAIT; // rv: an item found before the flight is reviewed from the signature after the flight
const amlLate = d => {
  for (const p of d.pages) if (p.st === 'review' && Date.now() >= amlDl(p)) amlShop(p, amlDl(p), 'AUTO', 'NO MCC REVIEW WITHIN 24 HOURS.');
  return d;
};
function amlDb() { const s = localStorage.getItem(AMLKEY); if (s !== amlC.s || !amlC.d) { amlC.d = amlParse(s); amlC.s = s; } return amlLate(amlC.d); }
function amlEdit(fn) { // reads the newest state, changes it and saves it; false = not saved
  const d = amlLate(amlParse(localStorage.getItem(AMLKEY))), net = typeof AMLNET !== 'undefined' && !!AMLNET.me(), old = new Map(net ? d.pages.map(p => [p.id, JSON.stringify(p)]) : []), r = fn(d);
  if (net) { const l = d.pages.filter(p => old.get(p.id) !== JSON.stringify(p)).map(p => p.id); if (l.length && d.q) AMLNET.note(d, l); }
  try { localStorage.setItem(AMLKEY, JSON.stringify(d)); if (net) AMLNET.touch(); return r ?? true; } catch (e) { toast('Data could not be saved in this browser'); return false; }
}
const amlPages = (reg, ...st) => amlDb().pages.filter(p => p.reg === reg && (!st.length || st.includes(p.st)));
const amlSeq = n => n == null ? '--' : String(n % 100).padStart(2, '0');
const amlDate = ms => { const d = new Date(ms); return [d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear() % 100].map(v => String(v).padStart(2, '0')).join(''); };
const amlDay = s => s ? s.slice(8) + ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][+s.slice(5, 7) - 1] + s.slice(2, 4) : '';
const amlHM = ms => { const d = new Date(ms); return String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0'); };
const amlDur = sec => { const m = Math.round((sec || 0) / 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const amlIso = ms => new Date(ms).toISOString().slice(0, 10);

// ---- MEL limits: 10d = days, 3f = flights, 15h = flight hours; flights and hours count from the signed AML pages ----
const lims = s => Object.fromEntries((s || '').split(' ').filter(Boolean).map(x => [x.slice(-1), parseInt(x)]));
const limTxt = s => { const l = lims(s), w = (n, t) => n && `${n} ${t}${n > 1 ? 's' : ''}`; return [w(l.d, 'day'), w(l.f, 'flight'), w(l.h, 'flight hour')].filter(Boolean).join(' or '); };
function amlUsed(p) { const m = new Map(); for (const q of amlDb().pages) if (q.reg === p.reg && q.fid && q.fid !== p.fid && q.st !== 'void' && q.at > p.at && !(q.pre && !q.wr)) m.set(q.fid, q.ft || 0); return { f: (p.u0?.f || 0) + m.size, h: (p.u0?.h || 0) + [...m.values()].reduce((a, b) => a + b, 0) / 3600 }; }
const amlDueTxt = p => { const l = lims(p.lim), u = l.f || l.h ? amlUsed(p) : null; return [p.due && 'due ' + amlDay(p.due), l.f && `${u.f} of ${l.f} flight${l.f > 1 ? 's' : ''} used`, l.h && `${u.h.toFixed(1)} of ${l.h} flight hours used`].filter(Boolean).join(' · ') || 'next maintenance'; };
const amlOver = p => { if (p.st !== 'hil') return false; const l = lims(p.lim), u = l.f || l.h ? amlUsed(p) : null; return !!(p.due && amlIso(Date.now()) > p.due || l.f && u.f >= l.f || l.h && u.h >= l.h); };
const amlVa = reg => amlDb().fleet?.l.find(a => a.r === reg), AMLVA = { mx: 'maintenance', aog: 'AOG', out: 'hidden' }; // aircraft in vAMSYS; k = out of service there for another reason than the AML
const amlAogOf = reg => amlPages(reg, 'shop').filter(p => p.aog).sort((a, b) => b.aog.until - a.aog.until)[0];
const amlSpan = ms => { const m = Math.max(0, Math.floor(ms / 6e4)); return m >= 2880 ? `${Math.floor(m / 1440)} days` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const amlLate2 = p => p.st === 'shop' && !!p.aog && Date.now() > p.aog.until; // AOG longer than expected
const amlLeft = p => p.st !== 'shop' ? amlSpan(amlDl(p) - Date.now()) + ' left' : p.aog ? amlLate2(p) ? amlSpan(Date.now() - p.aog.until) + ' overdue' : amlSpan(p.aog.until - Date.now()) + ' left' : amlSpan(Date.now() - (p.inAt || p.at)) + ' on ground';
function amlStatus(reg) {
  const a = amlPages(reg, 'shop', 'review', 'hil'), g = amlAogOf(reg), v = amlVa(reg)?.k, has = s => a.some(p => p.st === s);
  return g ? { k: 'bad', t: `Unserviceable · AOG, expected back ${amlDay(amlIso(g.aog.until))}` } : has('shop') ? { k: 'bad', t: 'Unserviceable · AOG' } : v === 'mx' || v === 'aog' ? { k: 'bad', t: `Unserviceable · ${AMLVA[v]} in vAMSYS` } : has('review') ? { k: 'bad', t: 'Waiting for MCC review' } : a.some(amlOver) ? { k: 'bad', t: 'Unserviceable · HIL overdue' } : v ? { k: 'warn', t: 'Hidden in vAMSYS, ask MCC' } : has('hil') ? { k: 'warn', t: 'Serviceable · MEL' } : { k: 'ok', t: 'Serviceable' };
}
const amlState = p => p.st === 'nil' ? ['', 'NIL'] : p.st === 'review' ? ['warn', 'Waiting for MCC'] : p.st === 'shop' ? ['bad', 'AOG'] : p.st === 'hil' ? amlOver(p) ? ['bad', 'HIL overdue'] : ['warn', 'HIL'] : p.st === 'void' ? ['', 'Withdrawn'] : ['ok', p.cl ? `Closed, seq ${amlSeq(p.cl.seq)}` : 'Closed'];
// ETOPS approval after the Hold Item List: '' = the type never flies under ETOPS here
function amlEtops(reg, type) { if (!/^(A33|B77)/.test(type || '')) return ''; let n = 180; for (const p of amlPages(reg, 'hil', 'review', 'shop')) { const c = p.cond || ''; if (/No ETOPS\./.test(c)) return 'NE'; const m = c.match(/No ETOPS beyond (\d+)/); if (m) n = Math.min(n, +m[1]); } return String(n); }

// ---- where a discrepancy goes ----
// melRow: [item, equipment, category, installed, required, conditions, limit]
const amlMel = m => m ? { mel: m[0], eq: m[1], cat: m[2], max: Math.max(1, m[3] - m[4]), cond: m[5], lim: m[6] || '' } : { mel: '', eq: '', cat: '', max: 0, cond: '', lim: '' };
const amlBase = x => String(x).replace(/[A-Z]$/, '');
const amlFull = (d, p) => !!p.mel && d.pages.filter(q => q.reg === p.reg && q.id !== p.id && ['hil', 'review'].includes(q.st) && q.mel && amlBase(q.mel) === amlBase(p.mel)).length >= p.max;
function amlDueOf(p) { const n = p.cat === 'A' && p.lim ? lims(p.lim).d : MELDAYS[p.cat]; return n ? amlIso(Date.parse(amlIso(p.at)) + n * 864e5) : ''; } // the day of discovery does not count
function amlFate(d, p) { // state and explanation for the pilot
  if (p.cat === '–') return ['shop', 'The MEL does not allow a flight without this item. The aircraft is AOG.'];
  if (amlFull(d, p)) return ['shop', 'This item is already deferred as often as the MEL allows. The aircraft is AOG.'];
  if (p.cat === 'C' || p.cat === 'D') return ['hil', `Category ${p.cat}: goes to the Hold Item List at once. Repair by ${amlDay(amlDueOf(p))}.`];
  return ['review', `${p.cat ? `Category ${p.cat}` : 'Not in the MEL'}: MCC decides within 24 hours between Hold Item List and troubleshooting. Without a review the aircraft is AOG.`];
}
const amlAct = (p, text, at, by) => { p.act = { text: [p.act?.text, text].filter(Boolean).join('\n'), at, by, sta: p.arr || p.dep || 'CGK' }; };
const amlStep = (p, k, at) => { (p.log ??= []).push([k, at]); }; // when the page went to review, hil, shop or aog; read by MCC, Serviceability
function amlHil(p, at, by, note = '') { p.st = 'hil'; amlStep(p, 'hil', at); p.due = amlDueOf(p); amlAct(p, `TRANSFERRED TO HIL. ${p.mel || p.cat ? `REF MEL ${p.mel || ''} CAT ${p.cat}.`.replace('  ', ' ') : 'NON-AIRWORTHINESS ITEM, NEXT MAINTENANCE.'}${p.due ? ` DUE ${amlDay(p.due)}.` : ''}${p.lim && !/^\d+d$/.test(p.lim) ? ` LIMIT ${limTxt(p.lim).toUpperCase()}.` : ''}${note ? ' ' + note : ''}`, at, by); }
function amlShop(p, at, by, note = '') { p.st = 'shop'; p.inAt = at; delete p.aog; amlStep(p, 'shop', at); amlAct(p, `${note ? note + ' ' : ''}TROUBLESHOOTING, AIRCRAFT AOG.`, at, by); }
function amlAog(p, at, by, days, part) { if (p.st !== 'shop') p.inAt = at; p.st = 'shop'; p.aog = { days, until: at + days * 864e5, part }; amlStep(p, 'aog', at); amlAct(p, `AIRCRAFT ON GROUND, SPARE PART NOT AVAILABLE${part ? ': ' + part : ''}. EXPECTED BACK ${amlDay(amlIso(p.aog.until))}.`, at, by); }
// Hard landing (user, 2026-12-26 and 29): from 2.1 g on the 737-800 and 1.8 g on the other types (hardG in worker.js holds the same limits), the landing rate does not count; the inspection takes about 24 hours. The server (hardStep in worker.js) opens a page for each PIREP beyond the limit;
// the aircraft is AOG until MCC returns it to service
const amlHardG = type => type === 'B738' ? 2.1 : 1.8;
function amlHard(p) { // p: page with hl { fpm, g }; false = within the limits
  if (!(p.hl.g >= amlHardG(p.type))) return false; const v = [p.hl.g + ' G', p.hl.fpm != null && p.hl.fpm + ' FPM'].filter(Boolean).join(' / ');
  Object.assign(p, { ata: '05', text: `HARD LANDING${p.arr ? ' AT ' + p.arr : ''}, ${v}.`, sub: 'HARD LANDING', src: 'mcc', by: 'ACARS', ...amlMel() }); amlShop(p, p.at, 'AUTO', 'INSPECTION REQUIRED, ABOUT 24 HOURS.'); return true;
}
function amlAdd(d, p) { // gives the next number of the aircraft and sends the page on its way
  const n = d.seq[p.reg] || 0; p.id ??= Date.now().toString(36) + Math.random().toString(36).slice(2, 7); p.seq = n; d.seq[p.reg] = (n + 1) % 100; p.at ??= Date.now();
  if (!p.st) { if (!p.text) p.st = 'nil'; else { const [st, why] = amlFate(d, p); if (st === 'hil') amlHil(p, p.at, 'AUTO'); else if (st === 'shop') amlShop(p, p.at, 'AUTO', p.cat === '–' ? 'NO DISPATCH UNDER MEL.' : 'MEL LIMIT REACHED.'); else { p.st = 'review'; amlStep(p, 'review', p.at); } } }
  d.pages.push(p); return p;
}
// Found before the flight and permitted by the MEL: the aircraft flies with the item on the HIL. The pilot writes the entry after the flight.
const amlCanGo = (d, p) => ['A', 'B', 'C', 'D'].includes(p.cat) && !amlFull(d, p);
function amlPre(d, p) { p.pre = true; p.st = 'hil'; amlAdd(d, p); amlHil(p, p.at, 'AUTO', p.cat === 'A' || p.cat === 'B' ? 'DISPATCHED UNDER MEL, MCC REVIEW AFTER THE FLIGHT.' : 'DISPATCHED UNDER MEL.'); return p; }
function amlWrite(d, id, x) { // the entry after the flight; category A and B then go to MCC
  const p = d.pages.find(q => q.id === id && q.st !== 'void'); if (!p) return amlAdd(d, x); const { text, st, by, ata } = p; p.pre0 = { text, st, by, ata };
  Object.assign(p, x, { wr: true, u0: { f: 1, h: (x.ft || 0) / 3600 } }); if (st === 'hil' && !p.dec && (p.cat === 'A' || p.cat === 'B')) { p.st = 'review'; p.rv = Date.now(); amlStep(p, 'review', p.rv); } return p;
}
function amlUnwrite(p) { if (!p.pre) { p.st = 'void'; return; } if (p.log?.at(-1)?.[0] === 'review') p.log.pop(); Object.assign(p, p.pre0); ['wr', 'u0', 'rv', 'pre0', 't', 'ft', 'block', 'tr'].forEach(k => delete p[k]); }
// Closing: work in the hangar is written on the same page; an item of the HIL gets a new page that refers to the old one
function amlFix(d, id, fix, by) {
  const p = d.pages.find(x => x.id === id), at = Date.now(); if (!p || !['review', 'shop', 'hil'].includes(p.st)) return null;
  if (p.st !== 'hil') { p.st = 'closed'; p.parts = fix.parts; amlAct(p, fix.text, at, by); p.rel = { at, by, sta: p.act.sta }; return p; }
  const { reg, type, ata, text, mel, cat } = p, q = amlAdd(d, { reg, type, ata, text, mel, src: 'mcc', by: 'MCC', byId: by, dep: p.arr || p.dep, sub: `REF HIL SEQ ${amlSeq(p.seq)}/${amlDate(p.at)}`, st: 'closed', parts: fix.parts, at });
  amlAct(q, `${fix.text}\nHIL SEQ ${amlSeq(p.seq)} CLOSED.`, at, by); q.rel = { at, by, sta: q.act.sta }; p.st = 'closed'; p.cl = { seq: q.seq, id: q.id, at, by }; return q;
}
const amlCanExt = p => p.st === 'hil' && !p.ext && (p.cat === 'B' || p.cat === 'C');
function amlExt(d, id, why, by) { // once only, categories B and C
  const p = d.pages.find(x => x.id === id), at = Date.now(); if (!p || !amlCanExt(p)) return null;
  const { reg, type, ata, text, mel, eq, max, cat, cond, lim } = p, due = amlIso(Date.parse(p.due) + MELDAYS[cat] * 864e5);
  const q = amlAdd(d, { reg, type, ata, text, mel, eq, max, cat, cond, lim, due, ext: true, src: 'mcc', by: 'MCC', byId: by, dep: p.arr || p.dep, sub: `REF HIL SEQ ${amlSeq(p.seq)}/${amlDate(p.at)}`, st: 'hil', at }); amlStep(q, 'hil', at);
  amlAct(q, `${why}\nHIL SEQ ${amlSeq(p.seq)} EXTENDED ONCE, CAT ${cat}. DUE ${amlDay(due)}.`, at, by); p.st = 'closed'; p.cl = { seq: q.seq, id: q.id, at, by, ext: true }; return q;
}

// ---- the page as on paper: engine trend at the left, log in the middle and at the right ----
const amlCells = (s, n, c = '') => { s = String(s ?? '').toUpperCase(); return `<span class="cl ${c}">${Array.from({ length: n }, (_, i) => `<i>${esc(s[i] ?? '')}</i>`).join('')}</span>`; };
const AMLSYS = { hyd: t => /^B77/.test(t) || /^A3[34]/.test(t) || /^B7|^B38/.test(t) ? 3 : 0, eng: () => 2 };
function amlTrend(p, ed) {
  const t = p.tr || {}, b = k => ed ? `<input data-b="f.aml.tr.${k}" value="${esc(t[k] ?? '')}" placeholder="${esc(ed.hint?.[k] ?? '')}" aria-label="${k}" maxlength="8">` : esc(t[k] ?? ''), v = k => `<td class="v">${b(k)}</td>`, e = k => [1, 2, 3, 4].map(i => i < 3 || /^A34/.test(p.type) ? `<td class="v">${b(k + '_' + i)}</td>` : '<td class="x"></td>').join(''), x = '<td class="x" colspan="5"></td>';
  const row = (l, k, q, qk) => `<td>${l}</td>${v(k)}${q ? `<td>${q}</td>${e(qk)}` : x}</tr>`, side = (n, s) => `<tr><th class="sd" rowspan="${n}"><span>${s}</span></th>`;
  return `<table class="amt"><colgroup><col style="width:5.5%"><col style="width:16.5%"><col style="width:11.5%"><col style="width:31.5%"><col><col><col><col></colgroup><tr><td colspan="2">ZF MAC</td>${v('zf')}<td>ENGINE POSITION</td><td class="c"># 1</td><td class="c"># 2</td><td class="c"># 3</td><td class="c"># 4</td></tr><tr><td colspan="3"></td><td>PEAK START EGT</td>${e('pk')}</tr>
${side(6, 'TAKE OFF')}${row('MODE', 'mode', 'N1', 'tn1')}<tr>${row('FLAPS', 'flap', 'EGT', 'teg')}<tr>${row('OAT', 'oat', 'N2', 'tn2')}<tr>${row('QFE', 'qfe')}<tr>${row('ELEV', 'elev')}<tr>${row('V2/KIAS', 'v2')}
${side(3, 'CLIMB')}<td colspan="2" rowspan="2">VIBRATION</td><td>FAN</td>${e('cfa')}</tr><tr><td>TURBINE</td>${e('ctu')}</tr><tr><td colspan="3">NACELLE TEMP</td>${e('cna')}</tr>
${side(10, 'CRUISE')}${row('OBS. TIME', 'obs')}<tr><td rowspan="2">GROSS<br>WEIGHT</td><td class="v" rowspan="2">${b('gw')}</td><td>N1</td>${e('rn1')}</tr><tr><td>EGT</td>${e('reg')}</tr><tr>${row('FL', 'fl', 'N2', 'rn2')}<tr>${row('PACK', 'pack', 'F/F', 'rff')}<tr>${row('TAT', 'tat', 'PNEU PR', 'rpn')}<tr>${row('TAS', 'tas', 'FAN VIB', 'rfv')}<tr>${row('MACH', 'mach', 'TURB VIB', 'rtv')}<tr>${row('SAT', 'sat', 'OIL PRS', 'rop')}<tr>${row('IAS', 'ias', 'OIL TMP', 'rot')}</table>`;
}
// Numbers of the maintenance side for the simulation: made up, always the same for the same page, never real part numbers. What MCC types in comes first.
function amlGen(p) {
  if (!p.act || !p.text || p.pir) return {};
  const rnd = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return n => { h = Math.imul(h ^ (h >>> 15), 2246822519) ^ 0x9e3779b9; h ^= h >>> 13; return (h >>> 0) % n; }; };
  const a = rnd(p.id), k = rnd([p.reg, p.ata, p.mel, p.text].join('|')), dg = (r, n) => Array.from({ length: n }, (_, i) => i ? r(10) : 1 + r(9)).join(''), L = 'ABCDEFGHJKLMNPRSTUVWXY', T = p.text.toUpperCase(), A = p.act.text || '';
  const g = { wo: 'WO' + amlDate(p.act.at).slice(4) + dg(a, 7), ms: 'MS' + dg(a, 6), insp: L[a(L.length)] + dg(a, 2) }, pn = (p.ata || '00') + dg(k, 5) + '-' + (1 + k(9)), e = T.match(/ENG(?:INE)?\.?\s*(?:NO\.?|#)?\s*([12])\b/);
  if (p.rel) {
    g.mh = '0' + (1 + a(6)) + ['00', '15', '30', '45'][a(4)]; if (/REPLAC|INSTALL/i.test(A) || !p.hl && !/RESET|CLEAN|NO FAULT|TEST(ED)? OK|ADJUST/i.test(A)) Object.assign(g, { pn, pos: e ? 'E' + e[1] : /\bLEFT\b|\bLH\b/.test(T) ? 'LH' : /\bRIGHT\b|\bRH\b/.test(T) ? 'RH' : '0' + (1 + k(2)), sin: L[a(L.length)] + L[a(L.length)] + dg(a, 6), sout: L[a(L.length)] + L[a(L.length)] + dg(a, 6) });
  } else if (p.st !== 'shop' || p.aog) { g.pn = pn; g.mh = ['0030', '0045', '0100'][a(3)]; } // deferred or AOG: the part is ordered, nothing is replaced yet
  return g;
}
const AMLBIRD = '<svg class="wm" viewBox="0 2860 6700 2490" aria-hidden="true"><path d="M0 3542l300 0c80,0 122,36 146,110l424 1240 440 -1350 370 0 -640 1761 -380 0 -560 -1590c-32,-92 -60,-128 -100,-171z"/><path transform="translate(1830 0)" d="M1454 5315c-142,19 -227,26 -365,26 -362,0 -592,-109 -767,-280 -256,-254 -322,-676 -322,-940 0,-213 36,-631 378,-953 158,-148 404,-274 773,-274 329,0 487,94 487,94l61 218c-13,-6 -183,-104 -466,-104 -581,0 -825,399 -825,1020 0,939 457,1013 716,1013 184,0 258,-29 258,-29l0 -933 -202 0c-136,0 -194,21 -194,21l29 -189 746 0 0 1243c-122,32 -187,51 -309,67z"/><path transform="translate(-6830 0)" d="M10878 5303c-73,0 -117,-31 -117,-120l0 -2078c0,-131 -101,-181 -101,-181l340 0c101,0 146,49 146,122l0 2258 -270 0z"/><path transform="translate(4550 0)" d="M820 2924l330 0c78,0 118,34 144,104l856 2275 -290 0c-82,0 -120,-34 -146,-108l-140 -395 -1010 0 -178 503 -386 0 820 -2379zM1070 3400l-390 1100 780 0 -390 -1100z"/></svg>';
// Form of Pelita Air (user, 2027-01-02), own wording: flight lines, oil and hydraulic uplift, maintenance release, two fields for defects
function amlSlipPas(p) {
  const no = String(p.cs || '').toUpperCase().replace(/^PAS0*(?=\d)/, 'IP'), t = p.t || {}, h = x => x ? amlHM(x) : '', d = x => x ? amlDate(x).replace(/(\d\d)(\d\d)(\d\d)/, '$1/$2/$3') : '', pr = { ...amlGen(p), ...Object.fromEntries(Object.entries(p.parts || {}).filter(x => x[1])) }, sgd = p.signed !== false && p.src === 'pilot', day = p.day || p.at || Date.now(), c = (v, k = '') => `<td class="hw ${k}">${esc(v ?? '')}</td>`, lx = (k, on) => `<td class="c${on ? ' xx' : ''}">${k}</td>`, B = n => `<td></td>`.repeat(n);
  const logo = typeof AIRLINES !== 'undefined' && AIRLINES.PAS?.logo || 'vPAS', hard = /^hl/.test(p.id || ''), up = sgd ? ['0', '0', '0', '0', '0', '0', '0', '0'] : Array(8).fill(''), rel = p.rel, act = p.act;
  const block = (n, q) => { const s = q ? (q.text ? q.text.trim().toUpperCase() : q.pir ? 'NO AML ENTRY RECEIVED FOR THIS FLIGHT. THE FLIGHT DATA IS FROM THE PIREP.' : 'NIL') : '', r = q && rel; return `<div class="pd"><div class="pl"><table><colgroup><col style="width:26px"><col><col><col style="width:20px"><col style="width:20px"></colgroup><tr><th colspan="5">DEFECTS REPORTS</th></tr><tr><td>D${n}</td><td>FLIGHT NO. <b class="hw">${q ? esc(no) : ''}</b></td><td>STATION <b class="hw">${q ? esc(q.arr || q.dep || '') : ''}</b></td>${lx('P', q && q.src === 'pilot')}${lx('M', q && q.src === 'mcc')}</tr></table><div class="hw tx">${esc(s)}</div><table class="x2"><tr><td>A.H. SIGNATURE <b class="hw">${esc(q && act?.by || '')}</b></td><td>A.H. STAMP / AUTH. NO.</td></tr><tr><td colspan="2">WORK ORDER <b class="hw">${esc(q && pr.wo || '')}</b></td></tr></table></div>
<div class="pm"><table><colgroup><col style="width:26px"><col><col style="width:56px"><col style="width:24px"><col style="width:24px"><col style="width:24px"><col style="width:24px"><col style="width:36px"><col style="width:24px"><col style="width:24px"></colgroup><tr><th colspan="10">ACTIONS TAKEN BY A.H.</th></tr><tr><td>A${n}</td><td>MEL REF. <b class="hw">${esc(q?.mel || '')}</b></td><td>MEL CAT</td>${['A', 'B', 'C', 'D'].map(k => lx(k, q?.cat === k)).join('')}<td>EXTS</td>${['B', 'C'].map(k => lx(k, q?.ext && q.cat === k)).join('')}</tr></table><div class="hw tx">${q ? esc(act?.text || '') : ''}</div><table class="x2"><tr class="s"><td>PART DESCRIPTION</td><td>PART NUMBER</td><td>SERIAL NO. OFF</td><td>SERIAL NO. ON</td><td>POS/FIN</td></tr><tr>${q ? c(pr.pn ? (CHAPTERS[q.ata] || '').toUpperCase() : '') + c(pr.pn) + c(pr.sout) + c(pr.sin) + c(pr.pos) : B(5)}</tr></table></div>
<div class="pr"><table><colgroup><col><col style="width:26px"><col style="width:30px"><col style="width:26px"></colgroup><tr><th class="rt">RETURN TO SERVICE</th><td class="c">RII</td><td class="c">YES</td>${lx('NO', r)}</tr></table><p>NAME AND SIGNATURE<b class="hw">${esc(r ? rel.by || '' : '')}</b></p><p>STAMP / AUTH. NO.</p><p>DATE (UTC)<b class="hw">${r ? d(rel.at) : ''}</b></p><p>TIME (UTC)<b class="hw">${r ? h(rel.at) : ''}</b></p><p>2ND SIGNATURE</p></div></div>`; };
  return `<div class="amw"><div class="amlp${p.st === 'void' ? ' void' : ''}"><div class="pt">${logo}<b>AIRCRAFT MAINTENANCE LOG</b><span>SERIAL NO. <b>A ${String(Math.abs([...String(p.reg || '')].reduce((a, x) => (a * 31 + x.charCodeAt(0)) % 9000, 7)) + 1000)}${amlSeq(p.seq)}</b></span></div>
<table class="p1"><tr><td>A/C TYPE</td><td>AIRCRAFT REGISTRATION</td><td>CAPTAIN'S NAME</td><td>CAPTAIN'S SIGNATURE</td><td>LIC. NO.</td><td>DATE (UTC)</td><td>AML PAGE</td><td>CREW CHANGE</td></tr><tr><td><b>AIRBUS A320</b></td>${c(p.reg)}${c(p.src === 'pilot' ? p.by : '')}${c(sgd ? p.by : '', 'sg')}${c(p.src === 'pilot' ? p.byId : '')}${c(d(day))}<td><b class="hw">1</b> OF <b class="hw">1</b></td><td class="c">☐</td></tr></table>
<div class="p2"><table><colgroup><col style="width:52px"><col style="width:30px"><col style="width:30px"><col style="width:56px"><col style="width:50px"><col style="width:48px"><col style="width:56px"><col style="width:48px"><col style="width:52px"><col style="width:40px"><col style="width:50px"><col><col><col><col><col><col><col><col></colgroup><tr><td rowspan="2">FLIGHT<br>NUMBER</td><td colspan="2">SECTOR</td><td colspan="3">DEPARTURE (UTC)</td><td colspan="3">LANDING (UTC)</td><td rowspan="2">FLIGHT<br>HOURS</td><td rowspan="2">INCIDENT<br>CODE</td><td colspan="2">ENGINE OIL</td><td rowspan="2">APU</td><td colspan="2">IDG</td><td colspan="3">HYDRAULIC</td></tr><tr><td>FROM</td><td>TO</td><td>DATE</td><td>OFF CHOCK</td><td>TAKE OFF</td><td>DATE</td><td>LANDING</td><td>ON CHOCK</td><td>#1</td><td>#2</td><td>#1</td><td>#2</td><td>G</td><td>B</td><td>Y</td></tr><tr>${c(no)}${c(p.dep)}${c(p.arr)}${c(t.out ? d(t.out) : '')}${c(h(t.out))}${c(h(t.off))}${c(t.on ? d(t.on) : '')}${c(h(t.on))}${c(h(t.in))}${c(p.ft ? amlDur(p.ft) : '')}${c(hard ? 'HL' : '')}${up.map(v => c(v)).join('')}</tr>${`<tr>${B(19)}</tr>`.repeat(3)}</table><div class="pq"><b>MAINTENANCE RELEASE</b><small>Only after a status that made the aircraft unserviceable</small><p>A.H. NAME<b class="hw">${esc(rel && p.inAt ? rel.by || '' : '')}</b></p><p>SIGN / STAMP</p><p>DATE, TIME (UTC)<b class="hw">${rel && p.inAt ? d(rel.at) + ' ' + h(rel.at) : ''}</b></p><p>AMO NO.</p></div></div>
${block(1, p)}${block(2, null)}<div class="pz">FLIGHT SIMULATION ONLY. Work on this page is made up and belongs to the virtual airline.<span><i style="background:#fff">WHITE: RECORDS</i><i style="background:#f58a4b">PINK: STATION</i><i style="background:#55d96b">GREEN: HIL</i><i style="background:#fff04a">YELLOW: BOOK</i></span></div></div></div>`;
}
function amlSlip(p, ed) { if (p.type === 'A320') return amlSlipPas(p); // ed: the open page of the pilot, with fields for the engine trend and the autoland status
  const no = String(p.cs || '').replace(/^[A-Z]{3}(?=\d)/, ''), x = (k, l) => `<span class="mk${k ? ' on' : ''}">${l}</span>`, bt = (k, l) => ed ? `<button class="mk${(k === 'II' || k === 'III' ? p.alc === k : p.al === k) ? ' on' : ''}" data-a="amlAl" data-k="${k}" aria-pressed="${k === 'II' || k === 'III' ? p.alc === k : p.al === k}">${l}</button>` : x(k === 'II' || k === 'III' ? p.alc === k : p.al === k, l);
  const sg = s => { const a = p[s]; return `<div>${amlCells(a?.sta, 3)}</div><div>${amlCells(a ? amlDate(a.at).slice(0, 4) : '', 4)}</div><div class="hw">${a ? amlHM(a.at) : ''}</div><div class="hw sn">${esc(a?.by || '')}</div>`; };
  const hyd = AMLSYS.hyd(p.type), sv = (n, on) => Array.from({ length: n }, (_, i) => `<i>${i >= on ? '–' : p.signed === false ? '' : 'Ø'}</i>`).join(''), pr = { ...amlGen(p), ...Object.fromEntries(Object.entries(p.parts || {}).filter(x => x[1])) }, sub = p.sub || (p.src === 'mcc' ? 'MAINTENANCE' : p.text ? (CHAPTERS[p.ata] || '').toUpperCase() : '');
  return `<div class="amw"><div class="aml${p.st === 'void' ? ' void' : ''}">${amlTrend(p, ed)}<div class="amb">
<div class="hd l"><div class="g4"><label>FLIGHT No</label><label>DEP.STA</label><label>A/C REG</label><label>D D M M Y Y</label><label>SEQ. No</label>${amlCells(no, 5)}${amlCells(p.dep, 3)}${amlCells(String(p.reg || '').slice(-3), 3)}${amlCells(amlDate(p.day || p.at || Date.now()), 6)}<span class="sqn">${amlSeq(p.seq)}</span></div></div>
<div class="hd"><div class="g3"><label>PART NUMBER</label><label>M.E.L.R.I</label><label>EXTS</label><label>F I C</label>${amlCells(pr.pn, 14)}<span class="cl">${['A', 'B', 'C', 'D'].map(c => `<i class="${p.cat === c ? 'xx' : 'lx'}">${c}</i>`).join('')}</span><span class="cl">${['B', 'C'].map(c => `<i class="${p.ext && p.cat === c ? 'xx' : 'lx'}">${c}</i>`).join('')}</span>${amlCells(p.text ? (p.mel || '').replace(/\D/g, '').slice(0, 4) || p.ata : '', 4)}</div></div>
<div class="bd l"><div class="sj"><label>Subject</label><b class="hw">${esc(sub)}</b></div><span class="vt">Complaint</span><div class="hw tx">${p.text ? esc(p.text.trim().toUpperCase()) + (p.mel && p.src === 'pilot' ? `${/[.!?]$/.test(p.text.trim()) ? '' : '.'} <span style="white-space:nowrap">REF MEL ATA ${esc(p.mel)}</span>` : '') : p.src === 'mcc' ? '' : p.pir ? 'NO AML ENTRY RECEIVED FOR THIS FLIGHT.\nTHE FLIGHT DATA IS FROM THE PIREP.' : 'NIL'}</div></div>
<div class="bd"><div class="ps"><label>POS</label><label>SERIAL No. IN</label><label>SERIAL No. OUT</label>${amlCells(pr.pos, 2)}${amlCells(pr.sin, 11)}${amlCells(pr.sout, 11)}</div><span class="vt">Action</span>${AMLBIRD}<div class="hw tx">${esc(p.act?.text || '')}</div></div>
<div class="ft l"><div class="f1"><div><label>Sign</label><b class="hw">${esc([p.by, p.byId].filter(Boolean).join(' / '))}</b></div><div><label>FLIGHT TIME</label>${amlCells(p.ft ? amlDur(p.ft).replace(':', '') : '', 4)}</div></div><div class="f2"><div><label>AUTO LAND STATUS</label><span class="al">${bt('Y', 'YES')}${bt('N', 'NO')}<small>CAT</small>${bt('II', 'II')}${bt('III', 'III')}</span></div><div><label>ETOPS</label><span class="al">${['NE', '90', '120', '180'].map(k => x(p.etops === k, k)).join('')}</span></div></div></div>
<div class="ft"><div class="f3"><div class="rf"><label>HYD. REFILL</label><span class="cl h">${['S1', 'S2', 'S3', 'S4'].map(k => `<i>${k}</i>`).join('')}</span><span class="cl">${sv(4, hyd)}</span></div><div class="rf"><label>OIL REFILL</label><span class="cl h">${['E1', 'E2', 'E3', 'E4', 'APU'].map(k => `<i>${k}</i>`).join('')}</span><span class="cl">${sv(4, 2)}<i>${p.signed === false ? '' : 'Ø'}</i></span></div><div class="sg"><label>Action STA</label><label>D D M M</label><label>Time</label><label>Sign. / Auth.</label>${sg('act')}<label>Release STA</label><label>D D M M</label><label>Time</label><label>Sign. / Auth.</label>${sg('rel')}</div></div></div>
<div class="bt l"><label>WORK ORDER NUMBER</label>${amlCells(pr.wo, 14)}</div>
<div class="bt b4"><div><label>MS. NUMBER</label>${amlCells(pr.ms, 8)}</div><div><label>INSP</label>${amlCells(pr.insp, 3)}</div><div><label>MHRS</label>${amlCells(pr.mh, 4)}</div><div><label>R.I.I.</label></div></div></div><div class="snag">vGIA AML</div></div></div>`;
}
