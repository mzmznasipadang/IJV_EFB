// Aircraft Maintenance Log (AML) per aircraft: overview, log page of the flight, signed pages, MEL. The overview holds the open items, the HIL and the flight history.
// The pages are in the shared database (amldb.js, on the server amlsync.js). Pilots write and sign; the decision and the release are made by MCC on the IJV home page.
'use strict';
function ac(reg, type) { const a = S.ac[reg] ??= { type, legs: [], next: '' }; if (type) a.type = type; return a; }
// Up to v119 the defects were kept in the state of vGIA: moved once to the shared database
function amlMove() {
  const old = Object.entries(S.ac).filter(([, a]) => a.def?.length || a.maint); if (old.length) amlEdit(d => {
    for (const [reg, a] of old) {
      for (const x of a.def || []) {
        if (d.pages.some(p => p.id === x.id)) continue; const legs = a.legs.slice(x.n0 || 0);
        const p = { id: x.id, reg, type: a.type, ata: x.ata, text: x.text, by: x.by, src: 'pilot', day: Date.parse(x.date), at: x.st === 'open' ? Date.now() : Date.parse(x.date), mel: x.mel || '', cat: x.cat || '', cond: x.cond || '', lim: x.lim || '', due: x.due || '', max: 1, st: x.st === 'open' ? 'review' : x.st === 'def' ? 'hil' : 'closed' };
        if (x.st === 'def') p.u0 = { f: legs.length, h: legs.reduce((s, l) => s + (l.air || 0), 0) / 3600 }; if (x.fix) amlAct(p, x.fix, Date.parse(x.cdate) || p.at, x.cby); amlAdd(d, p);
      }
      if (a.maint) { const p = amlAdd(d, { reg, type: a.type, ata: '', text: 'Sent to maintenance', src: 'mcc', by: 'MCC', st: 'shop' }); p.inAt = p.at; }
    }
  });
  for (const a of Object.values(S.ac)) { delete a.def; delete a.maint; } if (old.length) save();
}
amlMove();
AMLNET.regs = () => [F()?.reg, ...Object.values(S.flights).filter(postOk).map(f => f.reg)]; // aircraft whose closed pages are loaded too
AMLNET.load = async () => { while (typing()) await new Promise(r => setTimeout(r, 1500)); render(); };
const acName = t => FLEET[t]?.name || TYPENAME[t] || t;
const acStatus = reg => { const s = amlStatus(reg), o = acFind(reg)?.status; return s.k !== 'bad' && o && o !== 'Active' ? { k: 'bad', t: `Not in service · ${o}` } : s; }; // AML, then the status in OCC
function addLeg(f) { const t = f.t; removeLeg(f); ac(f.reg, f.type).legs.push({ id: f.id, cs: f.callsign, std: f.std, from: f.o.from.icao, to: f.o.to.icao, block: t.in > t.out && t.out ? (t.in - t.out) / 1000 : 0, air: t.on > t.off && t.off ? (t.on - t.off) / 1000 : 0, fuel: Math.max(0, num(f.fuel.out) - num(f.fuel.in)) || f.pirep?.fuel || 0, pax: load(f).pax, pf: f.rep.pf, pic: f.rep.sign || cptOf(f), pir: f.pirep?.id }); }
function removeLeg(f) { const a = S.ac[f.reg]; if (a) a.legs = a.legs.filter(l => l.id !== f.id); }
const hilList = reg => { const d = amlPages(reg, 'hil'); return d.length ? d.map(x => `<div class="chk"><i class="dot ${amlOver(x) ? 'bad' : 'warn'}"></i><div class="sm" style="flex:1"><b>${esc(x.mel || 'ATA ' + x.ata)}</b> ${esc(x.text)}<div class="mu">${x.cat ? `Category ${x.cat} · ` : ''}${amlDueTxt(x)}${x.ext ? ' · extended' : ''}</div>${x.cond ? `<div>${esc(x.cond)}</div>` : ''}${melOp(x.type, x.mel) ? `<details><summary>Operational procedure</summary>${melOpList(x.type, x.mel)}</details>` : ''}</div></div>`).join('') : '<p class="mu sm" style="margin:0">Hold Item List is empty.</p>'; };
const amlMyId = () => { try { const h = HOME && JSON.parse(localStorage.getItem(IJV)); if (h?.code) return h.code; } catch (e) { /* without the home page */ } return S.set.id; };
// The AML shows the aircraft of the current flight only (user, 2026-12-26); staff see all aircraft in MCC
const tlReg = () => { const f = F(); if (f?.reg && !S.ac[f.reg]) ac(f.reg, f.type); return f?.reg || ''; };
// Flights of this aircraft by all pilots: PIREPs in vAMSYS through the own server (api/aircraft-log), and the flights closed in this browser that are not there yet
const AL = { reg: '', at: 0, st: '', d: null, busy: false }, csKey = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
async function alLoad(reg) {
  if (AL.reg !== reg) AMLNET.touch();
  if (AL.reg !== reg) Object.assign(AL, { reg, at: 0, st: '', d: null }); if (AL.busy || Date.now() - AL.at < (AL.st === 'bad' ? 12e4 : 6e5)) return; AL.busy = true;
  let st = 'off', d = null; const old = !!AL.d;
  try {
    for (let i = 0; HOME && i < 20 && AL.reg === reg; i++) {
      const key = typeof VA !== 'undefined' && VA.linked() ? await VA.key() : '', r = await fetch(HOME + 'api/aircraft-log?reg=' + encodeURIComponent(reg), { cache: 'no-store', headers: key ? { Authorization: 'Bearer ' + key } : {} }), j = await r.json().catch(() => null);
      if (r.status === 404 || r.status === 503) break; if (!r.ok || !Array.isArray(j?.data)) { st = 'bad'; break; } st = j.known ? 'ok' : 'none'; d = j; if (!j.more) break;
      if (!old && AL.reg === reg && j.data.length) { AL.d = j; if (page === 'techlog' && !typing()) render(); } await new Promise(z => setTimeout(z, 1500));
    }
  } catch (e) { st = 'bad'; }
  AL.busy = false; if (AL.reg === reg) { AL.at = Date.now(); AL.st = st; if (d) AL.d = d; } if (page === 'techlog' && !typing()) render();
}
function acHist(reg) {
  const near = (a, b) => Math.abs(a - b) < 432e5, va = (AL.reg === reg && AL.d?.data || []).map(p => ({ cs: p.cs, std: Date.parse(p.off) || 0, from: p.from, to: p.to, block: p.block, air: p.air, fuel: p.fuel, by: p.by }));
  const own = (S.ac[reg]?.legs || []).filter(l => !va.some(v => csKey(v.cs) === csKey(l.cs) && near(v.std, l.std))).map(l => ({ ...l, by: l.pic, own: true })), slips = amlPages(reg).filter(p => p.cs && p.st !== 'void');
  return [...va, ...own].sort((a, b) => b.std - a.std).map(r => ({ ...r, aml: slips.filter(p => csKey(p.cs) === csKey(r.cs) && near(p.t?.out || p.at, r.std)) }));
}
const alNote = () => AL.st === 'ok' ? `From the PIREPs of all pilots in vAMSYS, checked at ${hm(AL.d.at)} UTC.` : AL.st === 'none' ? 'This registration is not in the fleet of vAMSYS. Only flights closed in this browser are shown.' : AL.st === 'off' ? 'vAMSYS is not connected yet. Only flights closed in this browser are shown.' : AL.st === 'bad' ? 'vAMSYS does not answer. The list may be incomplete.' : 'Loading the PIREPs from vAMSYS…';
// AML page of a flight without a signed page in this database, drawn from its PIREP
const pirId = r => 'P:' + csKey(r.cs) + r.std, stn = c => c ? iata(apFind(c) || { icao: c }) : '';
const pirPage = (reg, r) => ({ id: pirId(r), pir: true, reg, type: S.ac[reg].type, src: 'pilot', cs: r.cs, dep: stn(r.from), arr: stn(r.to), day: r.std, ft: r.air, block: r.block, by: r.by || '', text: '', seq: null, st: 'pir', signed: false });
const histT = l => `${l.length ? `<div class="tw"><table><tr><th>Date</th><th>Flight</th><th>Route</th><th class="r">Block</th><th class="r">Air</th><th class="r">Fuel used</th><th>PIC</th><th>AML</th></tr>${l.map(r => `<tr><td>${dmy(r.std)}</td><td>${esc(r.cs)}</td><td>${esc(r.from || '–')}–${esc(r.to || '–')}</td><td class="r">${dur(r.block)}</td><td class="r">${dur(r.air)}</td><td class="r">${n0(r.fuel)}</td><td>${esc(r.by || '–')}</td><td>${r.aml.map(p => { const [k, t] = amlState(p); return `<button class="btn s" data-a="amlOpen" data-id="${esc(p.id)}" title="${esc(p.text || 'NIL')}">Seq ${amlSeq(p.seq)} <span class="pill ${k}">${t}</span></button>`; }).join(' ') || `<button class="btn s" data-a="amlOpen" data-id="${esc(pirId(r))}">From PIREP</button>`}</td></tr>`).join('')}</table></div>` : AL.st ? '<p class="mu" style="margin:0">No flights yet.</p>' : ''}<p class="mu sm" style="margin:10px 0 0">${alNote()}</p>`;
TABS.techlog = () => { const n = amlPages(tlReg(), 'review', 'shop', 'hil').length; return [['overview', 'Aircraft Status', n], ['log', 'Aircraft Maintenance Log'], ['mel', 'MEL']]; };

// ---- log page of the flight ----
const amlOf = f => f.aml ??= { al: '', alc: '', tr: {}, def: [] };
const iata = p => p.iata || p.icao || '', amlTo = f => iata(f.o.to);
const amlTimes = f => { const t = f.t, all = t.out && t.off && t.on && t.in; return { plan: f.o.wps[f.o.wps.length - 1]?.ttot || f.o.ft || 0, all, ok: !!all && t.out <= t.off && t.off < t.on && t.on <= t.in, block: t.out && t.in > t.out ? (t.in - t.out) / 1000 : 0, ft: t.off && t.on > t.off ? (t.on - t.off) / 1000 : 0 }; };
const amlOdd = t => t.ok && t.plan && Math.abs(t.ft - t.plan) > Math.max(3600, t.plan * 0.4) ? `Flight time ${dur(t.ft)}, planned ${dur(t.plan)}. Check the times.` : '';
const melRow = (type, k) => melOf(type).find(m => m[0] === k);
function amlMake(f, d) { // d: discrepancy of the pilot, none = NIL
  const a = amlOf(f), t = amlTimes(f), m = d && melRow(f.type, d.mel);
  return { reg: f.reg, type: f.type, src: 'pilot', fid: f.id, cs: f.callsign, dep: iata(f.o.from), arr: amlTo(f), day: f.std, t: { ...f.t }, block: t.block, ft: t.ft, al: a.al, alc: a.alc, etops: amlEtops(f.reg, f.type), tr: { ...amlAuto(f), ...a.tr }, by: cptOf(f), byId: amlMyId(), ...(d ? { ata: d.ata, text: d.text, ...(m ? amlMel(m) : { ...amlMel(), cat: d.cat || '' }) } : { ata: '', text: '' }) };
}
// Left side of the page, as far as the EFB knows it: load sheet, take-off data (or METAR and runway analysis of the plan), OFP at the first cruise point after TOC. An entry of the pilot, also an empty one, comes first. Engine values are never filled in.
function amlAuto(f) {
  const o = f.o, w = o.wps, i = w.findIndex(x => /TOC/.test(x.id)), c = w.slice(i + 1, -1).find(x => x.fl === o.fl && !/TOD/.test(x.id)) || w[i], r = {}, put = (k, v) => { if (v !== undefined && v !== null && v !== '' && !Number.isNaN(v)) r[k] = String(v); };
  if (o.from.elev) put('elev', Math.round(o.from.elev)); put('fl', o.fl || '');
  if (isB738(f)) put('zf', lsCalc(f).mzfw.toFixed(1));
  const to = f.to, x = { to: {} }, L = o.tlr, T = L?.rw?.find(q => q.id === (to.rwy || L.rwy)), pick = (...a) => a.find(v => v !== undefined && v !== null && v !== ''), own = !!to.v2; preset(x, 'to', o.from);
  const flex = own ? num(to.flex) : 0, rt = isB777(f) && f.tk?.res?.in ? B777.RT[f.tk.res.in.r] : 'TO', qnh = num(pick(to.qnh, x.to.qnh, L?.qnh));
  if (own) put('mode', isA330(f) ? flex ? 'FLEX' : 'TOGA' : flex ? 'D-' + rt : rt);
  put('flap', pick(to.flap, own ? '' : (T?.conf || '').replace(/^\D+/, ''))); put('oat', pick(to.oat, x.to.oat, L?.oat)); put('v2', pick(to.v2, T?.v2 || ''));
  if (qnh > 800) put('qfe', Math.round(qnh * Math.pow(1 - 0.0065 * num(o.from.elev) * 0.3048 / 288.15, 5.2559)));
  put('pack', amlPages(f.reg, 'hil').some(p => /conditioning pack/i.test(p.eq || '')) ? '1' : '2');
  if (c) {
    const tas = c.tas === undefined ? 0 : /TOC/.test(c.id) ? o.tas || c.tas : c.tas; if (c.rem > 0) put('gw', ((load(f).zfw + c.rem) / 1000).toFixed(1)); // tonnes, the box is small
    if (f.t.off && c.ttot) put('obs', hm(f.t.off + c.ttot * 1000).replace(':', ''));
    if (tas > 0) { put('tas', Math.round(tas)); if (Number.isFinite(c.oat) && c.oat < 0) { put('sat', Math.round(c.oat)); const K = c.oat + 273.15, M = tas / (38.968 * Math.sqrt(K)), hf = c.fl * 100, dl = hf < 36089 ? Math.pow(1 - 6.8756e-6 * hf, 5.2559) : 0.22336 * Math.exp((36089 - hf) / 20806);
      put('mach', M.toFixed(2).replace(/^0/, '')); put('tat', Math.round(K * (1 + 0.2 * M * M) - 273.15)); put('ias', Math.round(661.47 * Math.sqrt(5 * (Math.pow(dl * (Math.pow(1 + 0.2 * M * M, 3.5) - 1) + 1, 2 / 7) - 1)))); } }
  }
  return r;
}
const amlHead = p => { const [k, t] = p.pir ? ['', 'From PIREP'] : amlState(p), T = p.t || {}; return `<div class="amh"><b>Seq ${amlSeq(p.seq)}</b><span class="pill ${k}">${t}</span>${p.t?.out ? `<span class="num">Off blocks ${hm(T.out)} · Take-off ${hm(T.off)} · Landing ${hm(T.on)} · On blocks ${hm(T.in)} · Block ${dur(p.block)}</span>` : ''}${p.st === 'hil' ? `<span class="num">${amlDueTxt(p)}</span>` : ''}</div>`; };
// One tab for the page of the flight and the pages of all flights before it (user, 2026-12-29): point 5 turns the pages, the list stands below point 6
function amlBook(f, reg) {
  const near = (cs, at) => csKey(cs) === csKey(f.callsign) && Math.abs(at - f.std) < 432e5, all = amlPages(reg), own = all.filter(p => p.fid === f.id && p.st !== 'void');
  const l = [...all.filter(p => !own.includes(p)), ...acHist(reg).filter(r => !r.aml.length && !near(r.cs, r.std)).map(r => pirPage(reg, r))].sort((x, y) => (y.pir ? y.day : y.at) - (x.pir ? x.day : x.at));
  return { own, l, i: l.findIndex(p => p.id === U.ap) };
}
function amlTurn(f, B, cur) { // cur: the page of this flight
  const p = B.l[B.i], nb = (d, k, t) => `<button class="btn" data-a="amlPg" data-d="${d}" aria-label="${t}" ${k ? '' : 'disabled'}>${d > 0 ? '‹' : '›'}</button>`;
  return `<div class="amn" id="amln"><h2>5. AML page</h2>${B.l.length ? `<div class="row">${nb(1, B.i < B.l.length - 1, 'Older page')}<span class="num">${p ? `${esc(p.cs || 'No flight')} · ${dmy(p.day || p.at)}` : 'This flight'}<small>${B.i + 2} of ${B.l.length + 1}</small></span>${nb(-1, B.i >= 0, 'Newer page')}</div>` : ''}</div><div id="amlp">${p ? amlHead(p) + amlSlip(p) : cur}</div>`;
}
function amlList(f, B, seq) {
  const p = B.l[B.i], N = 12, row = (q, on, a, st) => `<tr><td class="b">${amlSeq(q.seq)}</td><td>${dmy(q.day || q.at)}</td><td>${esc(q.cs || '–')}</td><td>${a}</td><td>${st}</td><td class="r">${on ? 'Shown above' : `<button class="btn s" data-a="amlOpen" data-id="${esc(q.id || '')}">Open</button>`}</td></tr>`, pill = (k, t) => `<span class="pill ${k}">${t}</span>`, ent = x => esc((x.sub ? x.sub + ': ' : '') + (x.pir ? 'No AML entry received' : x.text || 'NIL'));
  const me = B.own.length ? B.own.map(x => row({ ...x, id: '' }, !p, ent(x), pill(...amlState(x)))).join('') : row({ seq, day: f.std, cs: f.callsign }, !p, 'This flight', pill('warn', 'Not signed'));
  return `<div class="card"><h2>AML history of ${esc(f.reg)}</h2><div class="tw"><table><tr><th>Seq</th><th>Date</th><th>Flight</th><th>Entry</th><th>Status</th><th></th></tr>${me}${B.l.slice(0, U.aall ? 100 : N).map(x => row(x, x === p, ent(x), x.pir ? pill('', 'From PIREP') : pill(...amlState(x)))).join('')}</table></div>${B.l.length > N && !U.aall ? `<div class="row" style="margin-top:10px"><button class="btn" data-a="amlAll">Show all (${B.l.length + (B.own.length || 1)})</button></div>` : ''}</div>`;
}
act.amlAll = () => { U.aall = 1; render(); };
act.amlPg = e => { const f = F(), B = amlBook(f, tlReg()), i = B.i + +e.dataset.d; if (i < -1 || i >= B.l.length) return; U.ap = i < 0 ? '' : B.l[i].id; render(); };
let amSw = null; // swipe on the page: to the right = older. Not while the page itself can still be moved that way
document.addEventListener('touchstart', ev => { const w = ev.touches.length === 1 && ev.target.closest?.('#amlp'), s = w && ev.target.closest('.amw'); amSw = w ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY, l: !s || s.scrollLeft < 2, r: !s || s.scrollLeft + s.clientWidth > s.scrollWidth - 2 } : null; }, { passive: true });
document.addEventListener('touchend', ev => { const s = amSw; amSw = null; if (!s || !ev.changedTouches[0]) return; const x = ev.changedTouches[0].clientX - s.x, y = ev.changedTouches[0].clientY - s.y; if (Math.abs(x) > 70 && Math.abs(x) > 2 * Math.abs(y) && (x > 0 ? s.l : s.r)) act.amlPg({ dataset: { d: x > 0 ? 1 : -1 } }); }, { passive: true });
function amlLog(f, reg) {
  const B = amlBook(f, reg);
  const a = amlOf(f), t = amlTimes(f), db = amlDb();
  if (a.sign) {
    const l = db.pages.filter(p => p.fid === f.id && p.st !== 'void'), free = postOk(f) && l.every(p => !p.dec && p.st !== 'closed');
    return `<div class="card"><div class="row sb"><p class="ok" style="margin:0">Signed by ${esc(a.sign.name)}, ${dmy(a.sign.at)} ${hm(a.sign.at)} UTC${AMLNET.wait(l.map(p => p.id)) ? ' <span class="warn">· not sent to MCC yet, sent by itself as soon as there is a connection</span>' : ''}</p><div class="row">${free ? '<button class="btn" data-a="amlUndo">Withdraw signature</button>' : ''}</div></div></div>${navRec(f) ? `<div style="margin-top:14px">${navRec(f)}</div>` : ''}<div class="grid">${repCards(f)}</div>${amlTurn(f, B, l.map(p => amlHead(p) + amlSlip(p)).join(''))}<div style="margin-top:14px">${closeCard(f)}</div>${amlList(f, B)}`;
  }
  const tm = (k, l) => `<label class="f">${l}<input data-c="oooi" data-k="${k}" value="${f.t[k] ? hm(f.t[k]) : ''}" placeholder="HHMM" inputmode="numeric" ${postOk(f) ? '' : 'disabled'}></label>`, n = db.seq[reg] || 0, l = a.def.length ? a.def : [null], pp = d => d?.pid && db.pages.find(p => p.id === d.pid); let nn = n;
  return `${pirNote(f)}<div class="card"><h2>1. Times in UTC</h2><div class="form">${tm('out', 'Block off')}${tm('off', 'Take-off')}${tm('on', 'Landing')}${tm('in', 'Block on')}</div><div class="tiles" style="margin-top:12px">${tile('Block time', t.block ? dur(t.block) : '–')}${tile('Flight time', t.ft ? dur(t.ft) : '–')}${tile('Departure delay', f.t.out ? delay(f) + ' min' : '–', delay(f) > 15 ? 'warn' : '')}</div>${t.all && !t.ok ? '<p class="bad sm" style="margin:10px 0 0">The times are not in order.</p>' : amlOdd(t) ? `<p class="warn sm" style="margin:10px 0 0">${amlOdd(t)}</p>` : ''}<p class="sm mu" style="margin:10px 0 0">Times entered in the navigation log (In Flight) stand here by themselves. A change here also changes them there.</p></div>
<div class="grid">${repCards(f)}</div>
<div class="card"><div class="row sb"><h2 style="margin:0">4. Aircraft defects</h2><button class="btn p" data-a="amlDef" ${postOk(f) ? '' : 'disabled'}>Add defect</button></div>${a.def.map((d, i) => { const q = amlMake(f, d), pg = pp(d), why = pg ? `Found before the flight, ${pg.eq || 'ATA ' + d.ata}. ${d.cat === 'A' || d.cat === 'B' ? `Category ${d.cat}: MCC reviews it after you sign.` : `Category ${d.cat}: stays on the Hold Item List.`}` : amlFate(db, { at: Date.now(), ...q })[1]; return `<div class="chk" style="align-items:flex-start"><div style="flex:1"><div><b>${esc(d.mel ? 'REF MEL ATA ' + d.mel : 'ATA ' + d.ata)}</b> ${d.text ? esc(d.text) : '<span class="warn">Entry not written yet</span>'}</div><div class="sm mu">${why}</div></div>${d.pid && !f.t.out ? '' : `<button class="btn s${d.text ? '' : ' p'}" data-a="amlDef" data-i="${i}">${d.text ? 'Edit' : 'Write entry'}</button>`}${d.pid && f.t.out ? '' : `<button class="btn s" data-a="amlDel" data-i="${i}">Remove</button>`}</div>`; }).join('') || '<p class="mu" style="margin:8px 0 0">None. The AML page is signed as NIL.</p>'}</div>
${amlTurn(f, B, `${l.map((d, i) => amlSlip({ ...amlMake(f, d), act: pp(d)?.act, seq: pp(d)?.seq ?? nn++, signed: false, at: Date.now() }, i ? null : {})).join('')}<p class="sm mu">${f.type === 'A320' ? 'The EFB fills in the page from the times and defects above. Oil and hydraulic uplift stand as 0 when you sign.' : `Flight, aircraft, date, sequence, ETOPS status and flight time are filled in by the EFB. The left column is filled in from the load sheet (ZF MAC, 737 only), the take-off data and the OFP. Gross weight is in tonnes. The cruise values are planned: replace them with the values you read. ACARS does not send engine data, so the pilot enters all engine values.`}</p>`)}
${closeCard(f)}${amlList(f, B, n)}`;
}
act.amlAl = e => { const a = amlOf(F()), k = e.dataset.k; if (k === 'II' || k === 'III') { a.alc = a.alc === k ? '' : k; if (a.alc) a.al = 'Y'; } else { a.al = a.al === k ? '' : k; if (a.al !== 'Y') a.alc = ''; } save(); render(); };
act.amlDel = e => { const f = F(), l = amlOf(f).def, x = l[+e.dataset.i]; if (x.pid && !amlEdit(d => { const p = d.pages.find(q => q.id === x.pid); if (p && !p.dec) p.st = 'void'; })) return; if (x.pid) f.sign = null; l.splice(+e.dataset.i, 1); save(); render(); };
act.amlSign = () => { // without a complete Nav Log the pilot is told first that there are no bonus points for it (user, 2026-12-28)
  const f = F(), miss = f.std >= NAVBON0 && navMiss(f, f.o.wps); if (discrepancies(f).some(x => x[0] === 'bad')) return; if (!miss) return amlSignDo();
  dialog('Nav Log not complete', `<p>${esc(miss)}</p><p><b>No bonus points for the Nav Log.</b> Please fill in the Nav Log at least every 1 hour, with ATA, AFOB and AFL, to get ${NAVBON} bonus points. Refer to OM Part A 13.6.1, Fuel Checks.</p><p class="mu sm">The EFB fills in the missing record from ACARS after you sign. Signing the AML still gives ${NAVBON} bonus points.</p>`, [['Back to Nav Log', '', () => { if (f.closed) { reopen(f); toast('Flight reopened for the Nav Log.'); } setTimeout(() => { go('briefing', 'nav'); }); }], ['Continue without bonus', 'p', () => { setTimeout(amlSignDo); }]]);
};
const amlSignDo = () => {
  const f = F(), a = amlOf(f), n = a.def.length; dialog('Sign the AML and close the flight', `<p>${n ? `${n} defect${n > 1 ? 's' : ''} for ${esc(f.reg)}.` : `No defect: ${esc(f.reg)} is signed as NIL.`} Block time ${dur(amlTimes(f).block)}, flight time ${dur(amlTimes(f).ft)}.</p>${amlOdd(amlTimes(f)) ? `<p class="warn">${amlOdd(amlTimes(f))}</p>` : ''}${amlEngGap(f) ? `<p class="warn">${amlEngGap(f)} of ${AMLENG.length} engine values are empty. Enter the values you read before you sign.</p>` : ''}${field('Name of the PIC', 'n', f.sign?.name || cptOf(f))}<p id="as" class="bad sm"></p>`, [['Cancel'], ['Sign and close', 'p', v => {
    if (!v.n) { $('#as').textContent = 'Enter your name.'; return false; } if (a.sign) return;
    const done = amlEdit(d => { for (const x of n ? a.def : [null]) { const p = { ...amlMake(f, x), by: v.n }; if (x?.pid) amlWrite(d, x.pid, p); else amlAdd(d, p); } }); if (!done) return false;
    a.sign = { name: v.n, at: Date.now() }; f.cpt ||= v.n; const st = n ? ` ${f.reg}: ${acStatus(f.reg).t}.` : ''; toast('AML signed, flight closed.' + st + closeDo(f, v.n));
  }]]);
};
act.amlUndo = () => { const f = F(); dialog('Withdraw the signature?', '<p>The signed pages are crossed out and keep their numbers. Items found before the flight stay on the Hold Item List. You can correct the entries and sign again.</p>', [['Cancel'], ['Withdraw', 'p', () => {
  const ok = amlEdit(d => { const l = d.pages.filter(p => p.fid === f.id && p.st !== 'void'); if (l.some(p => p.dec || p.st === 'closed')) return 'no'; l.forEach(amlUnwrite); }); if (ok === 'no') { toast('MCC has already worked on this page'); return; } if (ok) f.aml.sign = null;
}]]); };

// Engine values that the pilot has not entered yet
const AMLENG = ['pk', 'tn1', 'teg', 'tn2', 'cfa', 'ctu', 'cna', 'rn1', 'reg', 'rn2', 'rff', 'rpn', 'rfv', 'rtv', 'rop', 'rot'].flatMap(k => [k + '_1', k + '_2']), amlEngGap = f => AMLENG.filter(k => !filled(amlOf(f).tr[k])).length;

// ---- discrepancy: from the log page, or at once when it is found on the ground ----
const melInfo = m => m ? `<b>${m[2] === '–' ? 'Must work' : `Category ${m[2]}${m[6] ? ', ' + limTxt(m[6]) : ''}`}</b> · installed ${m[3]}, required ${m[4]}<br>${esc(m[5])}` : '';
const melLbl = m => `REF MEL ATA ${m[0]} · ${m[1]} (${m[2] === '–' ? 'no dispatch' : 'cat. ' + m[2]})`;
function melOpts(type, v, text) { // the items that fit the words of the pilot come first
  const l = melOf(type), w = [...new Set(String(text || '').toLowerCase().match(/[a-z]{3,}/g) || [])].filter(x => !/^(the|and|not|was|has|inop|inoperative|fail|failed|during|after|before|with|for|from|does|work|working|fault|light)$/.test(x)), sc = m => w.filter(x => m[1].toLowerCase().includes(x)).length, o = m => `<option value="${m[0]}"${m[0] === v ? ' selected' : ''}>${esc(melLbl(m))}</option>`;
  const best = l.map(m => [sc(m), m]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).slice(0, 8).map(x => x[1]), grp = (t, a) => a.length ? `<optgroup label="${esc(t)}">${a.map(o).join('')}</optgroup>` : '';
  return `<option value=""${v ? '' : ' selected'}>Not in the MEL</option>${grp('Best match with your text', best)}${Object.entries(CHAPTERS).map(([k, t]) => grp(`${k} ${t}`, l.filter(m => m[0].startsWith(k) && !best.includes(m)))).join('')}`;
}
const mq = n => $(`#modal [name=${n}]`);
const amlForm = () => ({ reg: U.ad.reg, type: U.ad.type, at: Date.now(), ...(mq('mel') ? amlMel(melRow(U.ad.type, mq('mel').value)) : { ...amlMel(), cat: mq('cat').value }) });
const amlGo = p => U.ad.pre && amlCanGo(amlDb(), p); // before the flight and permitted by the MEL
function amlFormInfo() {
  const p = amlForm(); $('#dc').innerHTML = melInfo(p.mel && melRow(U.ad.type, p.mel)) + (p.mel ? melOpList(U.ad.type, p.mel) : ''); if (mq('mel')) mq('ata').closest('label').hidden = !!p.mel;
  $('#dw').textContent = U.ad.pid ? '' : amlGo(p) ? 'Permitted: the aircraft flies with this item on the Hold Item List.' : amlFate(amlDb(), p)[1];
}
act.amlText = e => { const s = mq('mel'); if (s && !s.disabled) { s.innerHTML = melOpts(U.ad.type, s.value, e.value); amlFormInfo(); } };
act.amlPick = () => amlFormInfo();
const amlHere = (f, reg) => f && f.reg === reg ? iata(f.t.in ? f.o.to : f.o.from) : '';
const amlPreOk = f => !!f && !f.t.out && !f.closed && !f.aml?.sign;
// Found before the flight: on the HIL at once, the flight has to be accepted again, the entry is written after the flight
function amlPreAdd(f, m, x = {}) {
  const p = { reg: f.reg, type: f.type, at: Date.now(), src: 'pilot', fid: f.id, cs: f.callsign, dep: iata(f.o.from), day: f.std, by: cptOf(f), byId: amlMyId(), etops: amlEtops(f.reg, f.type), ...(m ? amlMel(m) : amlMel()), ...x }; p.ata = m ? m[0].slice(0, 2) : x.ata; p.text = `${p.eq || 'Item'}${m ? ' inoperative' : ''}, found before the flight`;
  if (!amlEdit(d => { if (!amlCanGo(d, p)) return 'no'; amlPre(d, p); })) return false; if (!p.id) { toast('The MEL does not permit this any more'); return false; }
  amlOf(f).def.push({ pid: p.id, ata: p.ata, mel: p.mel, cat: p.cat, text: '' }); f.sign = null; toast('On the Hold Item List. Accept the flight again.'); go('techlog', 'overview');
}
act.amlDsp = e => {
  const f = F(), m = melRow(f?.type, e.dataset.k); if (!amlPreOk(f) || !m) return; const p = { reg: f.reg, type: f.type, at: Date.now(), ...amlMel(m) }, ok = amlCanGo(amlDb(), p), lim = ok ? hilCheck(f, f.reg, [p]) : [];
  dialog(`${m[0]} ${m[1]}`, `<p class="sm">${melInfo(m)}</p>${melOp(f.type, m[0]) ? `<h3>Operational procedure</h3><div class="sm">${melOpList(f.type, m[0])}</div>` : ''}${/\(M\)/.test(m[5]) ? '<p class="sm mu">The engineer does the maintenance procedure (M) before departure. If a spare part is missing, MCC sets the aircraft AOG.</p>' : ''}${lim.length ? `<h3>Compared with this OFP</h3>${lim.map(hilLine).join('')}${lim.some(x => x.k === 'bad') ? '<p class="sm">After you continue, the AML gives two options: change the aircraft, or ask the dispatcher to revise the OFP.</p>' : ''}` : ''}<p style="font-weight:600" class="${ok ? '' : 'bad'}">${ok ? `Permitted. Repair by ${m[6] && !lims(m[6]).d ? limTxt(m[6]) : amlDay(amlDueOf(p))}. Write the entry in the AML after the flight.` : amlFate(amlDb(), p)[1]}</p>`, [['Cancel'], ok ? ['Continue with HIL', 'p', () => amlPreAdd(f, m)] : ['Enter in the AML', 'd', () => {
    if (!amlEdit(d => { amlAdd(d, { ...p, src: 'pilot', ata: m[0].slice(0, 2), text: `${m[1]} inoperative, found before the flight`, by: cptOf(f), byId: amlMyId(), dep: iata(f.o.from), etops: amlEtops(f.reg, f.type) }); })) return false; f.sign = null; toast('Entered in the AML. ' + acStatus(f.reg).t); go('techlog', 'overview');
  }]]);
};
function amlAsk(reg, f, i = -1) {
  const d = f && i >= 0 ? amlOf(f).def[i] : {}, type = S.ac[reg].type, chs = Object.entries(CHAPTERS).map(([k, v]) => [k, k + ' ' + v]), ata = d.ata || chs[0][0], c = F(), pre = !f && c?.reg === reg && amlPreOk(c); U.ad = { reg, type, pre, pid: d.pid };
  const at = `<label class="f" style="margin-top:10px">ATA chapter<select name="ata" ${d.pid ? 'disabled' : ''}>${options(chs, ata)}</select></label>`;
  dialog(`${i < 0 ? 'Add' : d.text ? 'Edit' : 'Write'} defect · ${reg}`, `<label class="f">Complaint in your own words, one item only<textarea name="text" rows="3" maxlength="400" data-c="amlText">${esc(d.text || '')}</textarea></label>${melOf(type).length ? `<label class="f" style="margin-top:10px">MEL reference<select name="mel" data-c="amlPick" ${d.pid ? 'disabled' : ''}>${melOpts(type, d.mel, d.text)}</select></label>${at}` : `${at}<label class="f" style="margin-top:10px">MEL category<select name="cat" data-c="amlPick" ${d.pid ? 'disabled' : ''}>${options([['', 'Not known'], 'A', 'B', 'C', 'D'], d.cat)}</select></label><p class="sm mu">The EFB has no MEL for the ${esc(acName(type))} yet. Take the category from the MEL of your simulated aircraft.</p>`}<div id="dc" class="sm" style="margin:10px 0"></div>${f ? '' : `<div style="margin-top:10px">${field('Reported by', 'by', S.set.name || (F() && cptOf(F())) || '')}</div>`}<p id="dw" class="sm" style="margin:12px 0 0;font-weight:600"></p><p id="df" class="bad sm"></p>`, [['Cancel'], [f ? 'Save' : 'Enter in the AML', 'p', v => {
    if (v.text.length < 4) { $('#df').textContent = 'Describe the defect.'; return false; }
    if (f) { const l = amlOf(f).def; if (d.pid) d.text = v.text; else { const x = { ata: v.mel ? v.mel.slice(0, 2) : v.ata, mel: v.mel || '', cat: v.cat || '', text: v.text }; if (i >= 0) l[i] = x; else l.push(x); } go('techlog', 'log'); return; }
    if (!v.by) { $('#df').textContent = 'Enter your name.'; return false; } const q = amlForm(); if (amlGo(q)) return amlPreAdd(c, q.mel && melRow(type, q.mel), q.mel ? {} : { ata: v.ata, cat: q.cat, eq: v.text.slice(0, 60) });
    const p = { ...q, src: 'pilot', ata: v.mel ? v.mel.slice(0, 2) : v.ata, text: v.text, by: v.by, byId: amlMyId(), dep: amlHere(c, reg), etops: amlEtops(reg, type) };
    if (!amlEdit(d => { amlAdd(d, p); })) return false; if (c && c.reg === reg && !c.t.out) c.sign = null; toast('Entered in the AML. ' + acStatus(reg).t);
  }]]); amlFormInfo();
}
act.amlDef = e => { const f = F(); amlAsk(f.reg, f, e.dataset.i === undefined ? -1 : +e.dataset.i); };
// Before the flight the pilot first looks the item up in the MEL; during and after the flight the entry is written on the log page
act.defect = e => { const reg = e.dataset.reg, f = F(); if (amlPreOk(f) && f.reg === reg && melOf(f.type).length) return go('techlog', 'mel'); amlAsk(reg, f && f.reg === reg && f.t.out && postOk(f) && !f.aml?.sign ? f : null); };
act.amlOther = () => { const f = F(); if (f) amlAsk(f.reg, null); };

PAGES.techlog = (f, tab) => {
  if (!f) return '<div class="card empty"><h2>No current flight set</h2><p>The AML opens for the aircraft of your flight. Set a flight in the Flight Manager.</p></div>';
  const reg = tlReg(); alLoad(reg);
  const a = S.ac[reg], st = acStatus(reg), legs = acHist(reg), tot = AL.st === 'ok' && AL.d.total, last = legs[0], all = amlPages(reg), of = (...s) => all.filter(p => s.includes(p.st)), hil = of('hil'), wait = of('review'), shop = of('shop');
  const head = `<div class="card"><div class="row sb"><div class="row"><b>${esc(reg)}</b><span class="mu">${esc(acName(a.type))}</span><span class="pill ${st.k}">${st.t}</span></div><button class="btn${tab === 'log' ? '' : ' p'}" data-a="defect" data-reg="${esc(reg)}">Report defect</button></div></div>`;
  const dRow = d => { const [k, t] = amlState(d); return `<div class="chk" style="align-items:flex-start"><i class="dot ${k || 'ok'}" style="margin-top:6px"></i><div style="flex:1"><div><b>${esc(d.mel || (d.ata ? 'ATA ' + d.ata : 'AML'))}</b> ${esc(d.text)}</div><div class="sm mu">Seq ${amlSeq(d.seq)} · ${dmy(d.day || d.at)}${d.cs ? ' · ' + esc(d.cs) : ''}${d.cat && d.cat !== '–' ? ' · category ' + d.cat : ''}${d.st === 'hil' ? ' · ' + amlDueTxt(d) + (amlOver(d) ? ' (overdue)' : '') : d.st === 'closed' ? ' · ' + t : ''}</div>${d.st === 'hil' && d.cond ? `<div class="sm">${esc(d.cond)}</div>` : ''}</div><button class="btn s" data-a="amlOpen" data-id="${esc(d.id)}">Open page</button></div>`; };
  const list = (t, l) => `<div class="card"><h2>${t}</h2>${l.map(dRow).join('') || '<p class="mu" style="margin:0">None</p>'}</div>`;
  let b = '';
  if (tab === 'overview') b = `${hilCard(f)}<div class="tiles" style="margin-bottom:12px">${tile('Total flights', tot ? n0(tot.flights) : legs.length)}${tile('Total air time', dur(tot ? tot.air : legs.reduce((s, l) => s + (l.air || 0), 0)))}${tile('Last route', last ? `${esc(last.from || '–')}–${esc(last.to || '–')}` : '–')}${tile('Flown on', last ? dmy(last.std) : '–')}</div>${wait.length ? list('Waiting for MCC', wait) : ''}${shop.length ? list('AOG', shop) : ''}<div class="card"><h2>Hold Item List</h2>${hilList(reg)}</div>${f ? `<div class="card"><h2>Technical handling</h2><div class="tw"><table><tr><th>Station</th><th>AMO</th><th>Technical handling</th></tr>${[f.o.from, f.o.to, ...f.o.altns].filter((a, i, l) => l.findIndex(x => x.icao === a.icao) === i).map(a => { const m = amoOf(a.icao); return `<tr><td><b>${esc(a.icao)}</b>${a.iata ? ' / ' + esc(a.iata) : ''}</td><td>${esc(m?.amo || '–')}</td><td>${m ? esc(m.co) : 'Not in the list, ask MCC'}</td></tr>`; }).join('')}</table></div></div>` : ''}<div class="card"><h2>Flight and AML history</h2>${histT(legs)}</div>`;
  if (tab === 'log') b = amlLog(f, reg);
  if (tab === 'mel') {
    const all = melOf(a.type), q = (U.mq || '').toLowerCase(), chs = Object.entries(CHAPTERS).filter(([k]) => all.some(m => m[0].startsWith(k))), ch = chs.some(([k]) => k === U.mc) ? U.mc : (U.mc = ''), l = all.filter(m => (!ch || m[0].startsWith(ch)) && (!q || (m.join(' ') + ' ' + melOp(a.type, m[0])).toLowerCase().includes(q)));
    b = !all.length ? `<div class="card"><h2>${esc(acName(a.type))}</h2><p>There is no MEL for this type in the EFB yet. Choose the category from the MEL of your simulated aircraft when you enter a discrepancy.</p></div>` : `<div class="note i"><b>${esc(acName(a.type))}</b> · ${all.length} items. Simplified training list, written for simulation. It is not the MEL of an airline or manufacturer.</div>${amlPreOk(f) ? `<div class="note"><b>Something inoperative before the flight?</b> Find the item, read the conditions and the operational procedure, then choose Inoperative. If the MEL permits it, the flight continues with the item on the Hold Item List. <button class="btn s" data-a="amlOther">Not in the MEL</button></div>` : ''}<div class="card"><div class="form">${bind('Search', 'u.mq')}${bindSel('Chapter', 'u.mc', [['', 'All chapters'], ...chs.map(([k, v]) => [k, k + ' ' + v])])}</div></div><div class="card"><div class="tw"><table class="melt"><tr><th>Item</th><th>Equipment</th><th>Cat.</th><th class="r">Installed</th><th class="r">Required</th><th>Conditions</th><th>Operational procedure (O)</th>${amlPreOk(f) ? '<th></th>' : ''}</tr>${l.map(m => `<tr><td class="b" style="white-space:nowrap">${m[0]}</td><td>${esc(m[1])}</td><td>${m[2]}</td><td class="r">${m[3]}</td><td class="r">${m[4]}</td><td>${m[6] ? `<b>${limTxt(m[6])}.</b> ` : ''}${esc(m[5])}</td><td>${melOpList(a.type, m[0]) || '<span class="mu">None</span>'}</td>${amlPreOk(f) ? `<td class="r"><button class="btn s" data-a="amlDsp" data-k="${m[0]}">Inoperative</button></td>` : ''}</tr>`).join('')}</table></div>${l.length ? '' : '<p class="mu">No item matches.</p>'}<p class="mu sm">Repair interval: A as stated, B 3 days, C 10 days, D 120 days, not counting the day of discovery. A dash means no dispatch without the item. (O) crew procedure, (M) maintenance procedure. The procedures are shortened for simulation.</p></div>`;
  }
  return `<div class="wrap${['log', 'mel'].includes(tab) ? ' wide' : ''}">${head}${b}</div>`;
};
act.amlOpen = e => { go('techlog', 'log'); U.ap = e.dataset.id; render(); $('#amln')?.scrollIntoView({ block: 'start' }); };
// MCC decides in another window, and the 24 hours run on
window.addEventListener('storage', ev => { if (ev.key === AMLKEY && !typing()) render(); });
setInterval(() => { if (page === 'techlog' && !typing() && !document.hidden) render(); }, 60000);
