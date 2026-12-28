// OCC, Flight Watch (user, 2026-12-27): below the map of occmap.js, on the same page: all live flights with their warnings, the ones that need attention first. A click on a flight shows its route on the map and its details.
// The server adds times, alternates and fuel of the flights that are flown with vGIA (watchOf in worker.js); the weather comes from the weather page of vGIA, hold items from the AML.
// Nothing is made up: what is not known gives no warning and is shown as a dash.
'use strict';
const FW = { flt: '', wx: {}, hop: {}, busy: false, bg: 0, rung: new Set(), seen: JSON.parse(localStorage.getItem('ijv-fw-1') || '{}') }, FWLV = ['', 'Information', 'Check', 'Urgent'], FWMIN = 6e4;
const fwEta = f => { const m = /^(\d+):(\d\d)/.exec(f.ete || ''), t = m ? (m[1] * 60 + +m[2]) * FWMIN : f.rem != null && f.gs > 100 ? f.rem / f.gs * 36e5 : 0; return t && !omGround(f) ? OM.at + t : 0; };
const fwIn = f => omGround(f) && (!!f.efb?.on || f.rem != null && f.dist > 0 && f.rem < Math.min(20, f.dist / 2)); // landed
const fwXw = f => FLEET[acFind(f.reg)?.type]?.xw?.Wet || 25; // as in booking.js
const fwPort = i => (window.AIRPORTS || []).find(a => a.icao === i);
// The METAR read like a forecast for now, so that the same rules count as for a TAF
const fwNow = (p, metar, now, xw) => { const m = /\b\d{6}Z (?:AUTO |COR )?(.*?)(?= (?:Q\d{4}|A\d{4}|NOSIG|TEMPO|BECMG|RMK)\b|=|$)/.exec(metar || ''), z = ms => new Date(ms).toISOString().slice(8, 13).replace('T', ''); return m ? alLook(p, `${p?.icao || 'XXXX'} ${z(now - 36e5)}/${z(now + 108e5)} ${m[1]}`, now, false, xw) : { k: 'none', t: '' }; };
// All findings of one flight: { k, n: 3 urgent, 2 check, 1 information, t }. x = { wx: { ICAO: { metar, taf } }, aml: pages of the aircraft, tx: messages with this call sign }
function fwFind(f, x, now) {
  const l = [], add = (k, n, t) => l.push({ k, n, t }), e = f.efb, eta = fwEta(f), arr = fwIn(f), left = eta - now, min = ms => Math.round(ms / FWMIN), dur = m => m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m + ' min';
  if (omEm(f)) add('sq', 3, `Squawk ${f.sq}: ${omEm(f)}`);
  const m = x.tx.at(-1); if (m && !m.out) add('tx', 2, `Telex from ${hm(m.at)} UTC not answered`);
  if (eta) {
    const w = x.wx[f.to.icao], p = fwPort(f.to.icao), c = w && left < 36e5 ? fwNow(p, w.metar, now, fwXw(f)) : null, a = w ? alLook(p, w.taf, eta, false, fwXw(f)) : null;
    if (c?.k === 'low') add('wx', 3, `${f.to.icao} now ${c.t}`); else if (a?.k === 'low') add('wx', 3, `${f.to.icao} at ETA: ${a.t}`); else if (c?.ts) add('wx', 2, `${f.to.icao}: showers or thunderstorms now`); else if (a?.k === 'near') add('wx', 2, `${f.to.icao} at ETA: ${a.t}`); else if (a?.ts) add('wx', 1, `${f.to.icao}: showers or thunderstorms in the forecast`);
    const alt = (e?.alt || []).map(i => [i, x.wx[i] ? alLook(fwPort(i), x.wx[i].taf, eta + 27e5, true, fwXw(f)) : null]).filter(([, q]) => q?.k === 'low'); if (alt.length && alt.length === e.alt.length) add('alt', l.some(q => q.k === 'wx' && q.n > 1) ? 3 : 2, `No alternate above planning minima (${alt.map(q => q[0]).join(', ')})`); // 45 min later than the destination
    if (e?.sta && min(eta - e.sta) >= 15) add('late', 2, `Arrival ${dur(min(eta - e.sta))} late`);
  } else if (!arr && e?.std && !e.out && min(now - e.std) >= 15) add('late', 2, `Departure ${dur(min(now - e.std))} late`);
  if (!arr && e?.fuel != null) { const t = `Expected landing fuel ${omNum(e.fuel)} kg, `; if (e.res && e.fuel < e.res) add('fuel', 3, t + `below final reserve ${omNum(e.res)} kg`); else if (e.need && e.fuel < e.need) add('fuel', 2, t + `below alternate and reserve ${omNum(e.need)} kg`); }
  const st = k => x.aml.filter(q => q.st === k), over = st('hil').filter(amlOver); if (st('shop').length) add('ac', arr ? 1 : 3, `${f.reg} is ${st('shop').some(q => q.aog) ? 'AOG' : 'in the hangar'} in MCC`); else if (over.length) add('ac', 2, `${over.length} hold item${over.length > 1 ? 's' : ''} overdue`); else if (st('review').length) add('ac', 2, 'Defect waits for MCC'); else if (st('hil').length) add('ac', 1, `${st('hil').length} hold item${st('hil').length > 1 ? 's' : ''}`);
  return l.sort((a, b) => b.n - a.n);
}
const fwCtx = f => ({ wx: FW.wx, aml: OM.sample ? f.aml || [] : amlPages(f.reg), tx: TX.filter(m => m.cs === f.cs) });
const fwAll = () => { const now = Date.now(); return OM.l.map(f => { const l = fwFind(f, fwCtx(f), now); return { f, l, n: Math.max(0, ...l.map(x => x.n)), eta: fwEta(f), arr: fwIn(f) }; }).sort((a, b) => b.n - a.n || (a.eta || 9e15) - (b.eta || 9e15) || a.f.cs.localeCompare(b.f.cs)); };
async function fwLoad(hand) { // flights, then the weather of their destinations and alternates; a report is kept for 10 minutes
  if (FW.busy) return; FW.busy = true; await omLoad(hand);
  if (OM.sample) FW.wx = fwSampleWx(); else {
    const l = [...new Set(OM.l.filter(f => !fwIn(f)).flatMap(f => [f.to.icao, ...(f.efb?.alt || [])]))].filter(i => /^[A-Z]{4}$/.test(i) && !(Date.now() - FW.wx[i]?.at < 6e5));
    for (let i = 0; i < l.length; i += 4) await Promise.all(l.slice(i, i + 4).map(async id => { try { const r = await fetch('gia/wxdata?k=metar&id=' + id, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('no data'); FW.wx[id] = { ...await r.json(), at: Date.now() }; } catch (e) { if (Date.now() - FW.wx[id]?.at > 36e5) delete FW.wx[id]; } })); // an old report counts for one hour
  }
  await fwHop(); FW.busy = false; fwShow(); fwAlarm();
}
async function fwHop() { // who is logged on to Hoppie, only for the open page
  if (OM.sample) { FW.hop = Object.fromEntries(OM.l.map((f, i) => [f.cs, i % 2 ? [] : ['VATSIM']])); return; } const l = [...new Set(OM.l.map(f => f.cs))].filter(c => /^[A-Z0-9]{3,10}$/.test(c)); if (!omOpen() || document.hidden || !l.length) return;
  try { FW.hop = (await txApi('?on=' + l.join(','))).on; } catch (e) { FW.hop = {}; }
}
const fwHopTag = f => { const on = FW.hop[f.cs]; return !on ? '<span class="fwo" title="Not known: Hoppie has not answered">Hoppie –</span>' : on.length ? `<span class="fwo on" title="${esc(f.cs)} is logged on to Hoppie (${esc(on.join(', '))})">Hoppie On</span>` : `<span class="fwo" title="${esc(f.cs)} is not logged on to Hoppie">Hoppie Off</span>`; };
// ---- alarm ---- a new urgent finding gives a sound, a banner on the other pages and a red number on the icon, also while OCC is not open (user, 2026-12-27). Seen = opened or closed on this device
const fwUrg = () => OM.l.length ? fwAll().filter(x => x.n === 3) : [], fwOn = () => H.fwa !== false, fwKeys = () => fwUrg().flatMap(x => x.l.filter(q => q.n === 3).map(q => ({ key: x.f.id + '|' + q.k, f: x.f, t: q.t })));
const fwSaw = l => { const now = Date.now(); for (const q of l) FW.seen[q.key] = now; for (const k in FW.seen) if (now - FW.seen[k] > 72e5) delete FW.seen[k]; try { localStorage.setItem('ijv-fw-1', JSON.stringify(FW.seen)); } catch (e) { /* until the page is closed */ } }; // a finding that comes back after 2 hours is new
function fwAlarm() {
  const l = isStaff() && H.src ? fwKeys() : [], on = fwOn(), here = omOpen() && !document.hidden; if (here) fwSaw(l); else fwSaw(l.filter(q => FW.seen[q.key])); const add = l.filter(q => !FW.rung.has(q.key) && (here || !FW.seen[q.key])); for (const q of l) FW.rung.add(q.key);
  if (on && add.length) { txBeep([[1320, 0], [990, .2], [1320, .4], [990, .6]]); if (document.hidden && window.Notification?.permission === 'granted') try { const n = new Notification('Urgent: ' + add[0].f.cs, { body: add[0].t, tag: 'ijv-fw-' + add[0].key, icon: 'img/favicon.png' }); n.onclick = () => { window.focus(); n.close(); STAFF_ACT.fwOpen({ dataset: { k: String(add[0].f.id) } }); }; } catch (e) { /* phones allow it for installed pages only */ } }
  let b = $('#fwb'); if (!b) { b = document.createElement('div'); b.id = 'fwb'; b.setAttribute('role', 'alert'); document.body.append(b); } const m = on && !omOpen() ? l.filter(q => !FW.seen[q.key]) : [], n = new Set(m.map(q => q.f.id)).size;
  b.hidden = !m.length; mcPut(b, m.length ? `<div><b>Urgent: ${esc(m[0].f.cs)}</b><small>${esc(m[0].f.from.icao)} → ${esc(m[0].f.to.icao)}${n > 1 ? ` · ${n} flights` : ''}${OM.sample ? ' · sample' : ''}</small><p>${esc(m[0].t)}</p></div><button data-a="fwOpen" data-k="${esc(m[0].f.id)}">Open</button><button data-a="fwHide" aria-label="Close">×</button>` : ''); txShow();
}
function fwListen() { // every 2 minutes on the other pages; the open page has its own timer
  if (FW.bg || !fwOn() || !isStaff() || !H.src || H.how !== 'va' && !LOCALHOST) return; const go = async () => { if (!fwOn() || !isStaff() || !H.src) { FW.bg = 0; fwAlarm(); return; } if (!omOpen() || document.hidden) await fwLoad(); FW.bg = setTimeout(go, 12e4); }; FW.bg = setTimeout(go, 3000);
}
const fwPage = () => `<div id="fwl"></div><details class="card fwi"><summary>What is checked</summary><p><b>Urgent:</b> squawk 7500, 7600 or 7700, destination below minima or outside the crosswind limit of the type (now, or in the forecast for the ETA), expected landing fuel below final reserve, aircraft in the hangar or AOG.<br><b>To check:</b> telex without an answer, destination only just above minima, showers or thunderstorms at the destination within one hour of landing, no usable alternate, 15 minutes or more late, landing fuel below alternate and reserve, hold item overdue, defect waiting for MCC.</p><p>Minima are standard values: ILS 200 ft and 800 m, others 500 ft and 1600 m. Delay, alternates and fuel are known only for flights flown with vGIA; fuel only after the pilot has entered it in the Nav Log. Updated every minute, weather every 10 minutes.</p></details>`;
const fwChips = l => l.map(x => `<span class="fwc n${x.n}">${x.n > 1 ? `<b>${FWLV[x.n]}</b> ` : ''}${esc(x.t)}</span>`).join('');
function fwMore({ f, eta }) { // everything known about one flight
  const e = f.efb, r = (a, v) => `<div><span>${a}</span><b>${v}</b></div>`, t = ms => ms ? hm(ms) + 'Z' : '–', kg = v => v == null || v === '' ? '–' : omNum(v) + ' kg', on = FW.wx, aml = fwCtx(f).aml.filter(p => ['shop', 'review', 'hil'].includes(p.st));
  const wx = (i, h, at, alt) => { const w = on[i], a = w && at ? alLook(fwPort(i), w.taf, at, alt, fwXw(f)) : null; return `<div class="fwx"><h3>${esc(i)} <small>${h}${a?.t ? ' · ' + esc(a.t) : at && w ? ' · no forecast for this time' : ''}</small></h3><p>${esc(w?.metar || 'No METAR')}</p><p>${esc(w?.taf || 'No TAF')}</p></div>`; };
  return `<div class="fwm"><div class="fwk">${r('Pilot', omPilot(f))}${r('Aircraft', `${esc(f.reg)}, ${esc(f.type)}`)}${r('Status', esc(f.phase) || '–')}${r('Level', omLevel(f))}${r('Distance left', f.rem == null ? '–' : omNum(f.rem) + ' NM')}${r('Time left', esc(f.ete) || '–')}${r('Squawk', esc(f.sq) || '–')}${r('Network', esc(f.net) || 'Offline')}</div>
<div class="fwk">${r('STD', t(e?.std))}${r('Off blocks', t(e?.out))}${r('Airborne', t(e?.off))}${r('STA', t(e?.sta))}${r('ETA', t(eta))}${r('Expected landing fuel', kg(e?.fuel))}${r('Alternate and reserve', kg(e?.need))}</div>
<div>${wx(f.to.icao, 'Destination', eta)}${(e?.alt || []).map(i => wx(i, 'Alternate', eta && eta + 27e5, true)).join('')}</div>${aml.length ? `<div class="fwx"><h3>Aircraft</h3>${aml.map(p => `<p><b>${esc(amlState(p)[1])}</b> ${esc([p.mel || (p.ata && 'ATA ' + p.ata), p.text].filter(Boolean).join(' · '))}</p>`).join('')}</div>` : ''}${e ? '' : '<p class="fwn">This flight is not flown with vGIA: times, alternates and fuel are not known here.</p>'}</div>`;
}
function fwShow() {
  const b = $('#fwl'); if (!b || !omOpen()) return; const all = fwAll(), on = k => all.filter(x => !k || (k === 'air' ? !omGround(x.f) : k === 'gnd' ? omGround(x.f) : x.n === +k)), l = on(FW.flt);
  const tile = (k, t, c = '') => `<button class="svt ${c}" data-a="fwFlt" data-k="${k}" aria-pressed="${FW.flt === k}"><span>${t}</span><b>${on(k).length}</b></button>`;
  const a = b.contains(document.activeElement) ? document.activeElement.dataset : null; // the focus stays on the same button
  mcPut(b, `${OM.sample ? '<div class="svx" role="note"><b>Example with sample flights.</b> Flights, weather and defects on this page are made up.</div>' : ''}<div class="svk fwt">${tile('', 'All flights')}${tile('3', 'Urgent', 'r')}${tile('2', 'To check', 'a')}${tile('air', 'Airborne')}${tile('gnd', 'On the ground')}</div>
<div class="omb"><h2>${FW.flt ? `${l.length} of ${all.length}` : all.length} ${OM.sample ? 'sample' : 'live'} flight${all.length === 1 ? '' : 's'}</h2><span>${OM.at ? 'Updated ' + hm(OM.at) + ' UTC' + (OM.sqe ? ' · no squawk from ' + OM.sqe : '') : 'Loading…'}</span><button class="btn s" data-a="omLoad">Update</button></div>
${l.map(x => { const { f, eta, arr } = x, k = f.dist > 0 && f.rem != null ? Math.max(0, Math.min(100, 100 - f.rem / f.dist * 100)) : 0, open = OM.sel === f.id; return `<article class="fw n${x.n}"><div class="fwh" data-a="fwPick" data-k="${esc(f.id)}"><div class="fwa"><button data-a="fwPick" data-k="${esc(f.id)}" aria-expanded="${open}">${esc(f.cs)}</button><small>${esc(f.reg)} · ${esc(f.user)}</small></div><div class="fwu"><b>${esc(f.name)}</b><small>${esc(f.rank) || '–'}</small></div><div class="fwp"><div><b>${esc(f.from.icao)}</b><i style="--k:${k.toFixed(0)}%"></i><b>${esc(f.to.icao)}</b></div><small>${arr ? 'Arrived' : esc(f.phase) || '–'}${omGround(f) ? '' : ' · ' + omLevel(f)}${eta ? ' · ETA ' + hm(eta) + 'Z' : ''}</small></div><div class="fwl">${fwChips(x.l) || '<span class="fwc ok">Nothing to report</span>'}</div><div class="fwb">${fwHopTag(f)}<button class="btn s p" data-a="txGo" data-k="${esc(f.cs)}">Telex</button><i class="fwv" aria-hidden="true"></i></div></div>${open ? fwMore(x) : ''}</article>`; }).join('') || `<div class="card none"><b>${!OM.at ? 'Loading…' : FW.flt ? 'No flight in this group' : 'No active flights at the moment'}</b></div>`}`);
  if (a) [...b.querySelectorAll('button')].find(e => e.dataset.a === a.a && e.dataset.k === a.k)?.focus({ preventScroll: true });
}
Object.assign(STAFF_ACT, {
  fwFlt: e => { FW.flt = FW.flt === e.dataset.k ? '' : e.dataset.k; fwShow(); },
  fwPick: e => { const f = OM.l.find(x => String(x.id) === e.dataset.k); if (!f) return; if (OM.sel === f.id) return STAFF_ACT.omClose(); Object.assign(OM, { sel: f.id, telex: false, to: f.cs, text: '', on: '' }); omPanel(); omShow(); omDraw('see'); },
  fwOpen: e => { const f = OM.l.find(x => String(x.id) === e.dataset.k); fwSaw(fwKeys()); if (f) Object.assign(OM, { sel: f.id, telex: false, to: f.cs, text: '', on: '' }); if (location.hash === '#occ') show('occ'); else location.hash = 'occ'; $('#fwb').hidden = true; },
  fwHide: () => { fwSaw(fwKeys()); fwAlarm(); },
  fwSet: () => { H.fwa = !fwOn(); save(); fwListen(); fwAlarm(); SHEETS.settings(); $('[data-a=fwSet]').focus(); }
});
// ---- sample ---- on the own computer only, together with the sample flights of occmap.js
function fwSample(l) {
  const now = Date.now(), T = (a, b) => ({ std: now + a * FWMIN, sta: now + b * FWMIN });
  const E = { TEST01: { ...T(-10, 95), out: now - 9e5, alt: ['WARR'], fuel: 4100, res: 1100, need: 2600 }, TEST02: { ...T(-95, 60), out: now - 54e5, off: now - 48e5, alt: ['WARR'], fuel: 3900, res: 1150, need: 2900 }, TEST03: { ...T(-170, 400), out: now - 96e5, off: now - 90e5, alt: ['OEMA'], fuel: 8600, res: 4300, need: 9900 }, TEST05: { ...T(-25, 85), alt: ['WICC'] } };
  return l.map(f => ({ ...f, efb: E[f.cs] || null, aml: f.cs === 'TEST03' ? [{ st: 'hil', mel: '21-51-01', text: 'Left pack inoperative', due: '2020-01-01' }] : f.cs === 'TEST01' ? [{ st: 'hil', mel: '33-41-01', text: 'Logo light inoperative', due: '2099-01-01' }] : [] }));
}
function fwSampleWx() {
  const z = ms => new Date(ms).toISOString().slice(8, 13).replace('T', ''), n = Date.now(), v = `${z(n - 72e5)}/${z(n + 792e5)}`, d = z(n) + '00Z', w = (i, m, t) => ({ metar: `METAR ${i} ${d} ${m}`, taf: `TAF ${i} ${d} ${v} ${t}`, at: n }), ok = '09008KT 9999 SCT020';
  return { WADD: w('WADD', ok + ' 30/24 Q1010', ok), WARR: w('WARR', ok + ' 31/24 Q1009', ok), WIII: w('WIII', '27012KT 0500 +TSRA BKN001CB 25/24 Q1008', '27012KT 0500 +TSRA BKN001CB'), OEJN: w('OEJN', '33010KT CAVOK 33/20 Q1008', '33010KT CAVOK'), OEMA: w('OEMA', '18006KT CAVOK 34/08 Q1009', '18006KT CAVOK'), WICC: w('WICC', ok + ' 27/21 Q1011', ok) };
}
