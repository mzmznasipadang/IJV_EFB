// Staff pages of the IJV home page: OCC with the aircraft database. MCC is in mcc.js, FOQA in safety.js.
// Loaded before home.js; the names $, esc, H, act, toast and show come from there and are used only when a page is open.
// The IJV ID comes from the vAMSYS sign-in, but the check runs in the browser: it hides the pages and does not protect them. Keep nothing confidential here.
'use strict';
const cleanId = v => String(v || '').toUpperCase().replace(/\s/g, '');
const ijvId = () => signedIn(H) ? cleanId(H.code) : '';
const isStaff = () => { const id = ijvId(); return !!id && (STAFF.length ? STAFF.map(cleanId).includes(id) : LOCALHOST); }; // an empty list opens the pages on the own computer only

// ---- aircraft database ----
const AC_TYPES = { A20N: 'Airbus A320neo', A320: 'Airbus A320-200', A332: 'Airbus A330-200', A333: 'Airbus A330-300', A339: 'Airbus A330-900', A345: 'Airbus A340-500', B738: 'Boeing 737-800', B38M: 'Boeing 737-8', B739: 'Boeing 737-900ER', B77W: 'Boeing 777-300ER' };
const AC_STATUS = ['Active', 'Maintenance', 'Stored'];
// key, label, kind (t text, u capitals, n whole number, b fuel bias, s list, a long text), example, list
const AC_FORM = [
  ['Aircraft', [['reg', 'Registration', 'u', 'PK-GIC'], ['airline', 'Airline', 's', '', () => Object.entries(AIRLINES).map(([k, a]) => [k, a.name])], ['type', 'ICAO type', 'u', 'B77W'], ['name', 'Type in detail', 't', 'Boeing 777-300ER'], ['eng', 'Engines', 't', 'GE90-115BL'], ['thr', 'Take-off thrust rating', 't', '26K'], ['sfp', 'Short field package (SFP)', 's', '', () => [['', 'Not set'], ['SFP1', 'Yes, SFP1'], ['SFP2', 'Yes, SFP2'], ['Yes', 'Yes, package not known'], ['No', 'No']]], ['msn', 'Serial number (MSN)', 't', ''], ['tab', 'Tabulation number', 'u', 'YL761'], ['hex', 'Mode S code', 'u', '8A0000'], ['selcal', 'SELCAL', 'u', 'AB-CD'], ['status', 'Status', 's', '', () => AC_STATUS.map(v => [v, v])]]],
  ['Seat configuration', [['sf', 'First', 'n', ''], ['sc', 'Business', 'n', ''], ['sw', 'Premium economy', 'n', ''], ['sy', 'Economy', 'n', '']]],
  ['Weights in kg', [['dow', 'Dry operating weight', 'n', ''], ['mzfw', 'Max zero fuel weight', 'n', ''], ['mtow', 'Max take-off weight', 'n', ''], ['mlw', 'Max landing weight', 'n', ''], ['fuel', 'Fuel capacity', 'n', '']]],
  ['Flight planning profile', [['sbId', 'SimBrief airframe ID', 't', 'Internal ID of the saved airframe'], ['bias', 'Fuel bias', 'b', 'P02.7 or M01.0'], ['biasOn', 'Fuel bias valid from', 'd', ''], ['ci', 'Cost index', 'n', ''], ['clb', 'Climb profile', 't', '250/300/78'], ['crz', 'Cruise profile', 't', 'CI'], ['des', 'Descent profile', 't', '84/300/250'], ['ceil', 'Max altitude in ft', 'n', '43100'], ['etops', 'ETOPS in minutes', 'n', '180'], ['wpax', 'Passenger weight in kg', 'n', ''], ['wbag', 'Bag weight in kg', 'n', '']]],
  ['ATC flight plan', [['wake', 'Wake category', 's', '', () => ['', 'L', 'M', 'H', 'J'].map(v => [v, v || 'Not set'])], ['eq', 'Equipment (item 10a)', 'u', ''], ['xpdr', 'Surveillance (item 10b)', 'u', ''], ['pbn', 'PBN', 'u', '']]],
  ['Remarks', [['rmk', 'Remarks', 'a', 'FPL item 18: NAV/RNP2, PER/C.']]]
];
const AC_KEYS = AC_FORM.flatMap(([, l]) => l);
// The database is on the server; acDb, acFind and acFetch are in gia/js/data.js, shared with vGIA
async function acSync() { if (!isStaff()) return; try { if (!await acFetch()) return; } catch (e) { return acShown(); } acShown(); if ($('#mcsv')) svShow(); }
async function acWrite(body, done) { // a change is saved on the server for everybody, or not at all
  if (!VA.linked()) return toast('The database can be changed in the online EFB only'); if (ED.busy) return; ED.busy = true;
  try { await acFetch(body); toast(done); return true; } catch (e) { toast('Not saved: ' + e.message); } finally { ED.busy = false; }
}
const biasText = v => v === '' || v == null ? '' : (v < 0 ? 'M' : 'P') + Math.abs(v).toFixed(1).padStart(4, '0');
const sfpText = a => a.sfp === 'No' ? 'Non-SFP' : a.sfp === 'Yes' ? 'SFP' : a.sfp || '';
const seatSum = d => ['sf', 'sc', 'sw', 'sy'].reduce((s, k) => s + (+d[k] || 0), 0);
const seatText = d => { const p = [['F', d.sf], ['C', d.sc], ['W', d.sw], ['Y', d.sy]].filter(x => +x[1]); return p.map(x => x.join('')).join(' '); };
function acRead(raw) { // checks typed or imported values; returns the clean aircraft and the faults by field
  const d = {}, bad = {};
  for (const [k, , t, , list] of AC_KEYS) {
    let v = String(raw[k] ?? '').trim().slice(0, t === 'a' ? 2000 : 80); if (t === 'u') v = v.toUpperCase();
    if (t === 'n' && v) { const n = v.replace(/[\s.,](?=\d{3}(\D|$))/g, ''); if (/^\d{1,7}$/.test(n)) v = +n; else bad[k] = 'Enter a whole number.'; }
    if (t === 'b' && v) { const m = /^([PM+\u2212-]?)\s*(\d{1,2}(?:[.,]\d+)?)\s*%?$/i.exec(v), n = m && +m[2].replace(',', '.'); if (m && n <= 20) v = Math.round((/[M\u2212-]/i.test(m[1]) ? -n : n) * 10) / 10 || 0; else bad[k] = 'Enter P02.7, M01.0 or a percentage up to 20.'; }
    if (t === 'd' && v && !/^\d{4}-\d\d-\d\d$/.test(v)) bad[k] = 'Enter a date.';
    if (t === 's' && !list().some(x => x[0] === v)) v = list()[0][0];
    d[k] = v;
  }
  d.reg = d.reg.replace(/\s/g, '').replace(/^PK(?=\w)/, 'PK-');
  if (!/^[A-Z0-9]{1,3}-?[A-Z0-9]{1,5}$/.test(d.reg)) bad.reg = 'Enter the registration, for example PK-GIC.';
  if (!/^[A-Z][A-Z0-9]{1,3}$/.test(d.type)) bad.type = 'Enter the ICAO type, for example B77W.';
  const over = (a, b, t) => { if (d[a] && d[b] && !bad[a] && !bad[b] && d[a] > d[b]) bad[a] = t; };
  over('dow', 'mzfw', 'Above the max zero fuel weight.'); over('mzfw', 'mtow', 'Above the max take-off weight.'); over('mlw', 'mtow', 'Above the max take-off weight.');
  return { d, bad };
}

// Current position = arrival aerodrome of the last PIREP in vAMSYS, given by api/positions on the server (same key as the live map). Never made up: without a key the column stays empty.
const POS = { d: {}, at: 0, busy: false, note: '' }, posOf = a => POS.d[a.reg.replace(/[^A-Z0-9]/g, '')];
const posText = p => p ? `${esc(p.icao || '?')}<small>${esc([p.cs, p.at && !isNaN(Date.parse(p.at)) ? new Date(p.at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : ''].filter(Boolean).join(' · '))}</small>` : '–';
async function acPos() {
  if (POS.busy || !isStaff() || Date.now() - POS.at < 3e5) return; POS.busy = true;
  try {
    for (let i = 0; i < 15; i++) { // the server collects the PIREPs in steps, because vAMSYS limits the requests
      const key = H.how === 'va' ? await VA.key() : '', r = await fetch('api/positions', { cache: 'no-store', headers: key ? { Authorization: 'Bearer ' + key } : {} }), j = await r.json().catch(() => null);
      if (!r.ok || !j?.data) { POS.note = r.status === 404 || r.status === 503 ? 'Current position stays empty until the vAMSYS Operations API key is set up on the server.' : r.status === 403 ? 'Current position: the server did not accept your staff sign-in.' : j?.error === 'key' ? 'Current position: vAMSYS does not accept the API key of the server.' : 'Current position: no answer from vAMSYS at the moment.'; break; }
      POS.d = j.data; POS.at = Date.now(); POS.note = 'Current position: arrival aerodrome of the last PIREP in vAMSYS.' + (j.more ? ' Still loading…' : ''); acShown(); if (!j.more || !$('#acl') && !$('#mcb')) break; await new Promise(f => setTimeout(f, 8000));
    }
  } catch (e) { POS.note = 'Current position: no connection.'; }
  POS.busy = false; acShown();
}
function acShown() { mcShown(); if ($('#acl') && !$('#occ').hidden) acList(); }

// ---- pages ----
const ED = { id: '', d: null, dirty: false, at: '' }, LS = { q: '', type: '', k: 'reg', d: 1 };
// Type, sizes and colours as in FOQA (css/mcc.css)
const stTheme = () => document.querySelectorAll('.staff').forEach(e => { e.dataset.theme = mcTheme(); }); // one choice for OCC, MCC and FOQA, light at first (user, 2026-12-27)
const stTime = () => { const d = new Date(); return `<i class="${navigator.onLine ? 'ok' : ''}" title="${navigator.onLine ? 'Network available' : 'Offline'}"></i>${hm(+d)} UTC · ${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })}`; };
setInterval(() => document.querySelectorAll('.stt').forEach(e => { e.innerHTML = stTime(); }), 10000);
const stHead = (t, up = '', right = '', area = 'Operational Control Center') => `<div class="sst"><div><b>${esc(ijvId())}</b> · Staff</div><b>${area}</b><div class="stt">${stTime()}</div></div><header class="shd"><button class="ib back" data-a="stUp" data-k="${up}" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><h1>${t}</h1>${right}<button class="ib" data-a="stLight" aria-label="Switch between dark and light" title="Dark or light"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a8 8 0 100 16 8 8 0 000-16z"/><path fill="currentColor" d="M12 4a8 8 0 010 16z"/></svg></button></header>`;
const stDeny = t => `${stHead(t, '', '', t)}<div class="stm"><div class="card none"><b>Staff only</b><span>${STAFF.length || LOCALHOST ? 'The IJV ID ' + esc(ijvId() || '(none)') + ' is not on the staff list.' : 'No staff list has been set up yet.'}</span></div></div>`;
const stEmpty = (id, t, s) => { $('#' + id).innerHTML = isStaff() ? `${stHead(t, '', '', t)}<div class="stm"><div class="card none"><b>Nothing here yet</b><span>${s}</span></div></div>` : stDeny(t); };
// Four tabs (user, 2026-12-27); a tab with several pages has a second row. The addresses of the pages stay the same
const OCC_TABS = [['Flight Watch', [['']]], ['ACARS', [['telex', 'Telex'], ['telex/loadsheet', 'Loadsheet']]], ['Airline Data', [['aircraft', 'Aircraft'], ['routes', 'Routes'], ['ci', 'Cost Index & Taxi'], ['stands', 'Parking Stands'], ['notams', 'Company NOTAM']]], ['Reports', [['otp', 'On-Time Performance'], ['fuel', 'Fuel']]]];
const occTabs = (on, right = '') => { const tab = OCC_TABS.find(([, l]) => l.some(x => x[0] === on)), b = (k, t, y, m = '') => `<button class="${y ? 'on' : ''}" data-a="stGo" data-k="occ${k && '/' + k}"${y ? ' aria-current="page"' : ''}>${t}${m}</button>`;
  return `<nav class="stb" aria-label="OCC">${OCC_TABS.map(x => b(x[1][0][0], x[0], x === tab, x[0] === 'ACARS' ? txMark(txUn()) : x[0] === 'Flight Watch' ? txMark(fwUrg().length, 'Urgent flights') : '')).join('')}${right ? `<span class="sr">${right}</span>` : ''}</nav>${tab[1].length > 1 ? `<nav class="ssb" aria-label="${tab[0]}">${tab[1].map(([k, t]) => b(k, t, k === on)).join('')}</nav>` : ''}`; };
// Wall of the control center: name in metal letters and five digital clocks (user, 2026-12-26, after a photo of a real control center); the clocks follow summer time
const OCC_CLOCKS = [['TYO', 'Asia/Tokyo'], ['AMS', 'Europe/Amsterdam'], ['JKT', 'Asia/Jakarta'], ['UTC', 'UTC'], ['JED', 'Asia/Riyadh'], ['HKG', 'Asia/Hong_Kong'], ['SYD', 'Australia/Sydney']];
const LED = (() => { const h = y => `M1.300 ${y}l1-1h5.400l1 1-1 1h-5.400z`, v = (x, y) => `M${x} ${y + .3}l1 1v5.400l-1 1-1-1v-5.400z`; return { a: h(1), b: v(9, 1), c: v(9, 9), d: h(17), e: v(1, 9), f: v(1, 1), g: h(9) }; })(); // seven segments
const LEDS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcfgd'];
const ledTime = z => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: z });
const ledDraw = t => `<svg viewBox="0 0 57 18" aria-hidden="true">${[...t.replace(':', '')].map((n, i) => `<g transform="translate(${[1, 14, 32, 45][i]} 0) skewX(-5)">${Object.entries(LED).map(([k, d]) => `<path${LEDS[n].includes(k) ? '' : ' class="off"'} d="${d}"/>`).join('')}</g>`).join('')}</svg>`;
function occClocks() { document.querySelectorAll('.led').forEach(e => { const t = ledTime(e.dataset.z); if (e.dataset.t === t) return; e.dataset.t = t; e.setAttribute('aria-label', `${e.dataset.n} ${t}`); e.firstElementChild.innerHTML = ledDraw(t); }); }
setInterval(occClocks, 1000);
const occTop = (on, up = '', right = '', title = '') => { queueMicrotask(occClocks); return `<header class="ocw"><button class="ib back" data-a="stUp" data-k="${up}" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><div class="sgn"><h1>Operational Control Center</h1></div><div class="ocr"><span><b>${esc(ijvId())}</b> · Staff</span><button class="ib" data-a="stLight" aria-label="Switch between dark and light" title="Dark or light"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a8 8 0 100 16 8 8 0 000-16z"/><path fill="currentColor" d="M12 4a8 8 0 010 16z"/></svg></button></div><div class="leds">${OCC_CLOCKS.map(([n, z]) => `<div class="led" role="img" data-n="${n}" data-z="${z}"><i></i><b>${n}</b></div>`).join('')}</div></header>${occTabs(on, title ? '' : right)}${title ? `<div class="shd"><h1>${title}</h1>${right}</div>` : ''}`; };
// Parking Stand: the stands that the server has read from the flight schedule of Gapura (user, 2026-12-26). The server reads a station when a pilot has a flight there or when staff choose it here, once a day
const PS = { al: '', ap: '', dir: '', cs: '', day: 'last', wait: false, d: null, err: '', no: 0 }, psDay = d => d.split('-').reverse().join('-');
// Airports that airports.js does not have (it needs runway data)
const PSNAME = { AAP: 'Aji Pangeran Tumenggung Pranoto', AMQ: 'Pattimura', BDJ: 'Syamsudin Noor', BDO: 'Husein Sastranegara', BPN: 'Sultan Aji Muhammad Sulaiman Sepinggan', BTH: 'Hang Nadim', BTJ: 'Sultan Iskandar Muda', DJB: 'Sultan Thaha', DJJ: 'Sentani', GTO: 'Djalaluddin', KDI: 'Haluoleo', PGK: 'Depati Amir', PKY: 'Tjilik Riwut', PLW: 'Mutiara SIS Al-Jufrie', SOC: 'Adi Soemarmo', SOQ: 'Domine Eduard Osok', TIM: 'Mozes Kilangin', TKG: 'Radin Inten II', TTE: 'Sultan Babullah', UPG: 'Sultan Hasanuddin', YIA: 'Yogyakarta Intl' };
const psOpt = (l, v, all, t = x => x) => `<option value="">${all}</option>` + l.map(x => `<option value="${esc(x)}"${x === v ? ' selected' : ''}>${esc(t(x))}</option>`).join('');
const psPage = () => `<div class="find psf"><div class="psb"><span id="psal">Airline</span><div role="group" aria-labelledby="psal">${[['', 'Garuda Indonesia'], ['ip', 'Pelita Air']].map(([k, t]) => `<button type="button" data-a="psAl" data-k="${k}" aria-pressed="${PS.al === k}">${t}</button>`).join('')}</div></div><label>Airport<select id="psa"></select></label><div class="psb"><span id="psbl">Flight</span><div role="group" aria-labelledby="psbl">${[['', 'All'], ['departure', 'Departure'], ['arrival', 'Arrival']].map(([k, t]) => `<button type="button" data-a="psDir" data-k="${k}" aria-pressed="${PS.dir === k}">${t}</button>`).join('')}</div></div><label>Call sign<input id="psc" value="${esc(PS.cs)}" placeholder="${PS.al ? 'PAS100' : 'GIA420'}" maxlength="8" autocomplete="off" spellcheck="false"></label><label>Date<select id="psd"></select></label></div><div id="psl" role="status"></div>`;
const psFlt = () => PS.cs.toUpperCase().replace(/\s/g, '').match(PS.al ? /^(?:PAS|IP)?0*(\d{0,4})$/ : /^(?:GIA|GA)?0*(\d{0,4})$/)?.[1]; // undefined = not a flight number of this airline
async function psLoad() {
  psShow(); if (H.how !== 'va') { PS.err = 'The table works in the online EFB only.'; return psShow(); } const no = ++PS.no, flt = psFlt(); if (flt === undefined) { PS.d = PS.d && { ...PS.d, n: 0, rows: [] }; PS.err = ''; return psShow(); }
  try { const r = await fetch('api/stands?' + new URLSearchParams({ al: PS.al, ap: PS.ap, dir: PS.dir, flt, day: PS.day }), { cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key() }, signal: AbortSignal.timeout(90000) }), j = await r.json().catch(() => null); if (no !== PS.no) return; if (!r.ok) throw new Error(j?.error || 'no answer'); PS.d = j; PS.err = ''; } catch (e) { if (no !== PS.no) return; PS.err = 'The table could not be loaded. Open the tab again.'; }
  PS.wait = false; psShow();
}
function psShow() {
  const e = $('#psl'), d = PS.d; if (!e) return; if (d) { $('#psa').innerHTML = psOpt(d.aps, PS.ap, 'All airports', a => { const n = AIRPORTS.find(x => x.iata === a)?.name || PSNAME[a], c = CITIES[rAp(a).c]; return n ? `${a} · ${n}${c && !n.includes(c) ? ', ' + c : ''}` : a; }); $('#psd').innerHTML = psOpt(d.days, PS.day === 'last' ? d.day : PS.day, 'All dates', psDay); }
  e.innerHTML = PS.err ? `<div class="card none"><b>${esc(PS.err)}</b></div>` : !d || PS.wait ? `<div class="card none"><b>Loading…</b>${PS.wait ? 'The first time in a day the list of an airport is read from Gapura. This can take up to a minute.' : ''}</div>` : !d.rows.length ? `<div class="card none"><b>No stands for this filter</b>${d.none ? 'Gapura publishes no parking stands for this airport.' : d.miss ? 'Gapura did not answer. Try again in half an hour.' : 'Change the airport, flight, call sign or date.'}</div>`
    : `<div class="card tw"><p>${d.n} flight${d.n > 1 ? 's' : ''}${d.n > d.rows.length ? `, the first ${d.rows.length} are shown` : ''}. Source: public flight schedule of Gapura, ${PS.al ? 'Pelita Air' : 'Garuda'} flights at Indonesian airports. Dates are local.</p><table><thead><tr><th>Date</th><th>Airport</th><th>Call sign</th><th>Flight</th><th>Route</th><th>Parking stand</th></tr></thead><tbody>${d.rows.map(([day, ap, dir, n, o, s]) => `<tr><td>${psDay(day)}</td><td>${esc(ap)}</td><td><b>${PS.al ? 'PAS' : 'GIA'}${esc(n)}</b></td><td>${dir === 'departure' ? 'Departure' : 'Arrival'}</td><td>${dir === 'departure' ? `${esc(ap)} → ${esc(o)}` : `${esc(o)} → ${esc(ap)}`}</td><td><b>${esc(s)}</b></td></tr>`).join('')}</tbody></table></div>`;
}
document.addEventListener('change', ev => { const k = { psa: 'ap', psd: 'day' }[ev.target.id]; if (k) { PS[k] = ev.target.value; PS.wait = k === 'ap' && !!PS.ap; psLoad(); } });
document.addEventListener('input', ev => { if (ev.target.id !== 'psc') return; PS.cs = ev.target.value; clearTimeout(PS.t); PS.t = setTimeout(psLoad, 300); });
function occ(p) {
  const e = $('#occ'), [, mod, id] = p.split('/');
  if (!isStaff()) { e.innerHTML = stDeny('Operational Control Center'); return; }
  txListen();
  if (mod === 'telex') { ED.id = ''; OM.telex = true; OM.tab = id === 'loadsheet' ? '/loadsheet' : ''; if (OM.tab && txOn()) { clearTimeout(OM.poll); OM.poll = setTimeout(omPoll, 300); } e.innerHTML = `${occTop('telex' + OM.tab, '', OM.tab ? '' : '<button class="btn p s" data-a="txNew">New telex</button>')}<div class="stm">${txPage()}</div>`; txThread(); return; } // occmap.js
  if (mod === 'otp' || mod === 'fuel') { ED.id = ''; reports(mod); return; } // reports.js
  if (mod === 'stands') { ED.id = ''; e.innerHTML = `${occTop('stands')}<div class="stm">${psPage()}</div>`; psLoad(); return; }
  if (mod === 'routes') { ED.id = ''; CDB.tab = CDB_TAB.some(t => t[0] === id) ? id : ''; e.innerHTML = `${occTop('routes', '', '<button class="btn s" data-a="cdbPick">Import</button><input type="file" id="cdf" accept=".json,application/json" hidden>')}<div class="stm">${cdbPage()}</div>`; CDB.d ? cdbShow() : cdbLoad(); return; } // companyroutes.js
  if (mod === 'notams') { ED.id = ''; cnPage(id || ''); return; } // notams.js
  if (mod === 'ci') { ED.id = ''; e.innerHTML = `${occTop('ci')}<div class="stm">${ciPage()}</div>`; ciShow(); txLoad(); return; } // costindex.js
  if (mod !== 'aircraft') { ED.id = ''; e.innerHTML = `${occTop('')}<div class="stm">${omPage()}${fwPage()}</div>`; omMount(); omPanel(); acSync(); return; } // map and flights: occmap.js, warnings below them: watch.js
  if (id && !AC_TABS.some(t => t[0] === id)) return acEdit(id);
  LS.va = id || ''; ED.id = ''; e.innerHTML = `${occTop('aircraft', '', acVf(LS.va) ? '' : '<button class="btn s" data-a="vaAll">Send all to vAMSYS</button><button class="btn s" data-a="acImport">Import</button><button class="btn s" data-a="acExport">Export</button><button class="btn p s" data-a="stGo" data-k="occ/aircraft/new">Add aircraft</button><input type="file" id="acf" accept=".json,application/json" hidden>')}<div class="stm"><nav class="txn" id="actb" aria-label="Aircraft Database"></nav>
<div class="find"><input id="acq" type="search" value="${esc(LS.q)}" placeholder="${acVf(LS.va) ? 'Search registration, type or fleet' : 'Search registration, type or engine'}" aria-label="Search aircraft"><select id="act" aria-label="Type"></select></div><div id="acl"></div>
<p id="acn"></p><p>${acVf(LS.va) ? `${LS.va === 'history' ? 'Garuda aircraft of vAMSYS that are not in the current fleet, kept for heritage tours.' : 'Aircraft of the other airlines in vAMSYS.'} The list comes from vAMSYS and is read again every 10 minutes; change it there. The airline is taken from the name of the fleet, otherwise from the registration.` : 'This is the only aircraft database of the airline. OCC, MCC and vGIA use it, and a change here applies to everybody. Flights with a signed load sheet, accepted and started flights keep their values. Export makes a backup file.'}</p></div>`; acList(); acSync(); acPos();
}
const acState = a => amlPages(a.reg, 'shop').length ? 'AOG' : a.status; // the AML decides when the aircraft is AOG
// key, heading, value to sort by, cell. A click on the heading sorts from small to large, the next one from large to small; empty values always come last
const AC_COLS = [
  ['reg', 'Registration', a => a.reg, a => `<a class="ty" data-ty="${esc(a.type)}" href="#occ/aircraft/${esc(a.id)}">${esc(a.reg)}</a>`],
  ['type', 'Type', a => a.type, a => esc(a.type)], ['name', 'Aircraft', a => a.name, a => esc(a.name) || '–'], ['msn', 'MSN', a => a.msn, a => esc(a.msn) || '–'], ['tab', 'Tabulation Nbr', a => a.tab, a => esc(a.tab) || '–'],
  ['eng', 'Engines', a => a.eng, a => esc(a.eng) || '–'], ['thr', 'Thrust', a => a.thr, a => esc(a.thr) || '–'], ['sfp', 'SFP', a => a.sfp, a => /^SFP/.test(a.sfp) ? `Yes<small>${esc(a.sfp)}</small>` : esc(a.sfp) || '–'],
  ['seats', 'Seats', a => seatSum(a) || '', a => seatSum(a) ? `${seatSum(a)}<small>${seatText(a)}</small>` : '–'],
  ...[['mzfw', 'MZFW'], ['mtow', 'MTOW'], ['mlw', 'MLW'], ['dow', 'DOW']].map(([k, t]) => [k, t + ' (kg)', a => a[k], a => `<span class="kg">${a[k] === '' || a[k] == null ? '–' : esc(String(a[k]).replace(/\B(?=(\d{3})+$)/g, ' '))}</span>`]),
  ['pos', 'Current position', a => posOf(a)?.icao, a => posText(posOf(a))], ['bias', 'Fuel bias', a => a.bias, a => biasText(a.bias) || '–'],
  ['status', 'Status', a => acState(a), a => { const s = acState(a); return `<span class="pill ${s === 'Active' ? 'ok' : s === 'AOG' ? 'bad' : s === 'Maintenance' ? 'warn' : ''}">${esc(s)}</span>`; }]
];
function acSort(l) {
  const v = AC_COLS.find(c => c[0] === LS.k)[2], none = x => x === '' || x == null;
  return l.sort((a, b) => { const x = v(a), y = v(b); return (none(x) - none(y)) || (none(x) ? 0 : LS.d * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true }))) || a.reg.localeCompare(b.reg); });
}
// Aircraft of vAMSYS that are not in the database, by airline and fleet (user, 2026-12-26): own tab, read only
const AC_TABS = [['', 'Current Garuda Fleet'], ['pelita', 'Current Pelita Fleet'], ['history', 'History Garuda Fleet'], ['others', 'Other Airlines']];
const acOwn = () => LS.va === 'pelita' ? 'PAS' : 'GIA', acMine = tab => acDb().filter(a => (a.airline === 'PAS') === (tab === 'pelita')), acVf = tab => !!tab && tab !== 'pelita'; // the database has the current fleets of Garuda (with everything that is not Pelita) and Pelita
const vfAll = tab => { const k = r => r.replace(/[^A-Z0-9]/g, ''), have = new Set(acDb().map(a => k(a.reg))); return (amlDb().fleet?.l || []).filter(a => a.t !== undefined && (a.o || !have.has(k(a.r))) && (mcAir(a.r) === 'GIA') === (tab === 'history')); };
const VF = { GIA: 'History Garuda Fleet', CTV: 'Citilink', PAS: 'Pelita Air', SJY: 'Sriwijaya Air and NAM Air', '': 'Other aircraft' };
function vfCard(k, l) {
  let f = null; const rows = l.map(a => { const g = a.f || a.t || 'Fleet without a name', p = a.o ? '–' : posText(posOf({ reg: a.r })), h = g === f ? '' : `<tr class="acg"><th colspan="8" scope="colgroup">${esc(g)} <small>${l.filter(x => (x.f || x.t || 'Fleet without a name') === g).length}</small></th></tr>`; f = g;
    return `${h}<tr data-a="stGo" data-k="mcc/ac/${esc(a.r)}/data"><td><a href="#mcc/ac/${esc(a.r)}/data">${esc(a.r)}</a></td><td>${esc(a.t || '–')}</td><td>${esc(a.n || '–')}${a.c ? `<small>${a.o ? `same registration as ${esc(amlVa(a.r)?.n || '')}, ` : ''}created ${esc(a.c)}</small>` : ''}</td><td>${esc(a.p === '' ? '–' : a.p)}</td><td>${esc(a.s || '–')}</td><td>${esc(a.x || '–')}</td><td>${p}</td><td><span class="pill ${!a.k ? 'ok' : a.k === 'out' ? 'warn' : 'bad'}">${{ mx: 'Maintenance', aog: 'AOG', out: 'Hidden' }[a.k] || 'In service'}</span></td></tr>`; }).join('');
  return `<div class="card tw"><h2>${VF[k]} <em>${l.length}</em></h2><table><thead><tr>${['Registration', 'Type', 'Aircraft', 'Seats', 'SELCAL', 'Mode S', 'Current position', 'Status in vAMSYS'].map(t => `<th>${t}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
function vfList() {
  const all = vfAll(LS.va), types = [...new Set(all.map(a => a.t).filter(Boolean))].sort(), q = LS.q.trim().toUpperCase(); if (!types.includes(LS.type)) LS.type = '';
  $('#act').innerHTML = ['', ...types].map(t => `<option value="${esc(t)}"${t === LS.type ? ' selected' : ''}>${t ? esc(t) : 'All types'}</option>`).join('');
  const l = all.filter(a => (!LS.type || a.t === LS.type) && [a.r, a.r.replace('-', ''), a.t, a.f, a.n, posOf({ reg: a.r })?.icao].some(v => String(v || '').toUpperCase().includes(q))).sort((a, b) => (a.f || a.t).localeCompare(b.f || b.t) || a.r.localeCompare(b.r));
  $('#acl').innerHTML = Object.keys(VF).map(k => [k, l.filter(a => mcAir(a.r) === k)]).filter(x => x[1].length).map(x => vfCard(...x)).join('') || `<div class="card none"><b>${all.length ? 'No match' : amlDb().fleet ? 'No other aircraft' : 'Not loaded yet'}</b><span>${all.length ? 'No aircraft fits this search.' : amlDb().fleet ? 'vAMSYS has no aircraft for this list.' : 'The list comes from vAMSYS through the server, normally within a minute. It works in the online EFB only.'}</span></div>`;
  $('#acn').textContent = all.length ? POS.note : '';
}
function acList() {
  $('#actb').innerHTML = AC_TABS.map(([k, t]) => `<button class="${k === (LS.va || '') ? 'on' : ''}" data-a="stGo" data-k="occ/aircraft${k && '/' + k}"${k === (LS.va || '') ? ' aria-current="page"' : ''}>${t} (${acVf(k) ? vfAll(k).length : acMine(k).length})</button>`).join('');
  if (acVf(LS.va)) return vfList();
  const all = acSort(acMine(LS.va)), left = $('#acl .tw')?.scrollLeft || 0, types = [...new Set(all.map(a => a.type))].sort(); if (!types.includes(LS.type)) LS.type = '';
  $('#act').innerHTML = ['', ...types].map(t => `<option value="${esc(t)}"${t === LS.type ? ' selected' : ''}>${t ? esc(t) : 'All types'}</option>`).join('');
  const q = LS.q.trim().toUpperCase(), l = all.filter(a => (!LS.type || a.type === LS.type) && [a.reg, a.reg.replace('-', ''), a.type, a.name, a.eng, a.thr, a.msn, posOf(a)?.icao, sfpText(a)].some(v => String(v).toUpperCase().includes(q)));
  const fl = amlDb().fleet?.l, no = fl ? acDb().filter(a => a.airline === acOwn() && !fl.some(x => x.r === a.reg)) : [], add = no.map(a => `<div class="card" style="margin-bottom:12px"><b>${esc(a.reg)} is not in vAMSYS.</b> Pilots cannot book it. <button class="btn s" data-a="vaAdd" data-k="${esc(a.reg)}">Add to vAMSYS</button></div>`).join('');
  $('#acl').innerHTML = add + (!all.length ? `<div class="card none"><b>No aircraft yet</b><span>${ACC.err ? 'The database could not be loaded: ' + esc(ACC.err) : 'Add the first aircraft, or import a database file.'}</span></div>` : !l.length ? '<div class="card none"><b>No match</b><span>No aircraft fits this search.</span></div>'
    : `<div class="card tw"><table><thead><tr>${AC_COLS.map(([k, t]) => `<th aria-sort="${k !== LS.k ? 'none' : LS.d > 0 ? 'ascending' : 'descending'}"><button data-a="acSortBy" data-k="${k}" title="Sort by ${t}">${t}<i aria-hidden="true">${k !== LS.k ? '↕' : LS.d > 0 ? '▲' : '▼'}</i></button></th>`).join('')}</tr></thead><tbody>${l.map(a => `<tr data-a="stGo" data-k="occ/aircraft/${esc(a.id)}">${AC_COLS.map(c => `<td>${c[3](a)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
  if (left && $('#acl .tw')) $('#acl .tw').scrollLeft = left; $('#acn').textContent = all.length ? POS.note : '';
}
function acEdit(id) {
  if (ED.id === id && $('#ace')) return; // the page is open already
  const a = id === 'new' ? {} : acDb().find(x => x.id === id), e = $('#occ');
  if (!a) { e.innerHTML = `${occTop('aircraft', 'occ/aircraft', '', 'Aircraft')}<div class="stm"><div class="card none"><b>Aircraft not found</b><span>It may have been deleted.</span></div></div>`; return; }
  Object.assign(ED, { id, dirty: false, at: a.at || 0 });
  const box = ([k, l, t, ph, list]) => { const v = t === 'b' ? biasText(a[k]) : a[k] ?? '', at = `id="ac-${k}" data-k="${k}" aria-describedby="ae-${k}"`;
    return `<label class="fd${t === 'a' ? ' full' : ''}" for="ac-${k}"><span>${l}</span>${t === 's' ? `<select ${at}>${list().map(([o, n]) => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : t === 'a' ? `<textarea ${at} rows="3" maxlength="2000">${esc(v)}</textarea>` : `<input ${at} ${t === 'd' ? 'type="date"' : t === 'n' ? 'inputmode="numeric"' : ''}${k === 'type' ? ' list="act-l"' : ''} value="${esc(v)}" placeholder="${/\d|^AB|^PK/.test(ph) ? 'e.g. ' : ''}${esc(ph)}" maxlength="80" autocomplete="off" spellcheck="false">`}<small id="ae-${k}" class="er"></small></label>`; };
  e.innerHTML = `${occTop('aircraft', 'occ/aircraft', `${id === 'new' ? '' : `<button class="btn" data-a="vaSend">Send to vAMSYS</button><button class="btn d" data-a="acDel">Delete</button>`}<button class="btn p" data-a="acSave">Save</button>`, id === 'new' ? 'Add aircraft' : esc(a.reg))}<div class="stm" id="ace">
<datalist id="act-l">${Object.entries(AC_TYPES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</datalist>
${AC_FORM.map(([t, l]) => `<section class="card"><h2>${t}${l[0][0] === 'sf' ? ' <em id="acs"></em>' : ''}</h2><div class="form">${l.map(box).join('')}</div></section>`).join('')}
${a.at ? `<p>Last change ${esc(new Date(a.at).toISOString().slice(0, 16).replace('T', ' '))} UTC by ${esc(a.by)}</p>` : ''}</div>`; acSeats();
}
const acVals = () => Object.fromEntries([...document.querySelectorAll('#ace [data-k][id^="ac-"]')].map(x => [x.dataset.k, x.value]));
function acSeats() { const e = $('#acs'); if (e) e.textContent = 'Total ' + seatSum(acVals()); }
// Leaving a changed aircraft asks first; false keeps the page
function occLeave(p) { if (!ED.dirty || p === 'occ/aircraft/' + ED.id) return true; if (!confirm('Leave without saving the changes to this aircraft?')) { location.hash = 'occ/aircraft/' + ED.id; return false; } ED.dirty = false; ED.id = ''; return true; }

const VS_NAMES = { oew: 'DOW', mzfw: 'MZFW', mtow: 'MTOW', mlw: 'MLW', maxfuel: 'Fuel capacity', paxwgt: 'Passenger weight', bagwgt: 'Bag weight', fuelfactor: 'Fuel factor', contpct: 'Contingency', resvrule: 'Final reserve', cruisemode: 'Cruise', cruisesub: 'Cost index', climb: 'Climb', descent: 'Descent', ceiling: 'Max altitude', etopsruleselector: 'ETOPS', selcal: 'SELCAL', hexcode: 'Mode S', cat: 'Wake category', engines: 'Engines', equip: 'Equipment', transponder: 'Surveillance', pbn: 'PBN', per: 'Performance category', extrarmk: 'Item 18' };
const vsText = (k, v) => v == null ? 'not set' : k === 'fuelfactor' ? `${v} (${biasText(Math.round((v - 1) * 1000) / 10)})` : k === 'contpct' && v === '0.05/15' ? '5 % or 15 min' : /^(resvrule|etopsruleselector)$/.test(k) ? v + ' min' : typeof v === 'number' ? `${String(v).replace(/\B(?=(\d{3})+$)/g, ' ')} ${k === 'ceiling' ? 'ft' : 'kg'}` : v;
const vsLeft = j => Object.keys(VS_NAMES).filter(k => k in j.next && j.now[k] !== j.next[k]), vsLine = (j, k) => `${VS_NAMES[k]}: ${j.now[k] == null ? '' : vsText(k, j.now[k]) + '  →  '}${vsText(k, j.next[k])}`;
async function vsAsk(reg, body) { // without body: values in vAMSYS (now) and of OCC (next)
  const r = await fetch('api/aircraft-state' + (body ? '' : `?sb&reg=${encodeURIComponent(reg)}`), { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key(), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }), j = await r.json().catch(() => null); if (r.ok && j?.next) return j;
  throw Object.assign(new Error({ unknown: 'the aircraft is not in vAMSYS', loading: 'the fleet is loading, try again in a minute', unit: 'vAMSYS holds the values of this aircraft in pounds', changed: 'the values have changed in the meantime, try again', 'read only': 'changes are switched off on the server' }[j?.error] || (j?.why ? 'vAMSYS refused it. ' + j.why : body ? 'vAMSYS did not take the values' : 'no answer from vAMSYS')), { busy: j?.error === 'loading' || /^429/.test(j?.why || '') || /429/.test(j?.error || '') });
}
async function vaSend(reg) { // data of the saved aircraft to vAMSYS; SimBrief plans made from a vAMSYS booking use them
  if (ED.dirty) return toast('Save the aircraft first'); if (!VA.linked()) return toast('This works in the online EFB only'); if (ED.busy) return; ED.busy = true;
  try {
    const j = await vsAsk(reg), l = vsLeft(j); if (!l.length) return toast(`vAMSYS already has the values of ${reg}`); if (!j.write) throw new Error('changes are switched off on the server');
    if (!confirm(`Send ${reg} to vAMSYS?\n\n${l.map(k => vsLine(j, k)).join('\n')}${l.length < Object.keys(j.next).length ? `\n\n${Object.keys(j.next).length - l.length} other values stay the same.` : ''}\n\nNew SimBrief plans from a vAMSYS booking of this aircraft use these values.`)) return;
    const bad = vsLeft(await vsAsk(reg, { reg, sb: true, now: j.now, next: j.next })); toast(bad.length ? `Check ${reg} in vAMSYS. Not taken over: ${bad.map(k => VS_NAMES[k]).join(', ')}` : `${reg}: vAMSYS has the values of OCC`);
  } catch (e) { alert('Not sent: ' + e.message); } finally { ED.busy = false; }
}
// All aircraft in one go (user, 2026-12-27): first read and compare, then the staff member sees every change and sends the ticked aircraft. One at a time with a pause, because vAMSYS limits the number of requests
async function vaAll() {
  if (!VA.linked()) return toast('This works in the online EFB only'); const all = acDb().filter(a => a.airline === acOwn()).map(a => a.reg).sort(), d = document.createElement('dialog'), res = new Map(); let run = true, busy = true;
  d.className = 'vsd'; d.innerHTML = '<h2>Send all aircraft to vAMSYS</h2><p id="vsm" role="status"></p><div id="vsl"></div><div class="vsb"><button class="btn" data-k="x">Close</button><button class="btn p" data-k="go" hidden></button></div>'; document.body.append(d); d.showModal();
  const q = s => d.querySelector(s), say = m => { q('#vsm').textContent = m; }, wait = ms => new Promise(r => setTimeout(r, ms)), pick = () => [...d.querySelectorAll('input:checked')].map(x => x.value), btn = () => { const n = pick().length; q('[data-k=go]').textContent = `Send ${n} aircraft`; q('[data-k=go]').disabled = !n || busy; };
  const tries = async f => { for (let i = 0; ; i++) try { return await f(); } catch (e) { if (!e.busy || i > 3 || !run) throw e; await wait(20000); } };
  const row = (reg, s, cls = '') => { const j = res.get(reg), l = j ? vsLeft(j) : [], e = d.querySelector(`[data-r="${reg}"]`), h = `<label>${j && !s && l.length ? `<input type="checkbox" value="${esc(reg)}" checked>` : ''}<b>${esc(reg)}</b> <span class="${cls}">${esc(s || (l.length > 1 ? l.length + ' changes' : '1 change'))}</span></label>${l.length ? `<details><summary>Show</summary>${l.map(k => esc(vsLine(j, k))).join('<br>')}</details>` : ''}`; if (e) e.innerHTML = h; else q('#vsl').insertAdjacentHTML('beforeend', `<div data-r="${esc(reg)}">${h}</div>`); };
  d.onclose = () => { run = false; d.remove(); }; d.onchange = btn; d.oncancel = e => { if (busy && q('[data-k=x]').textContent === 'Stop') { e.preventDefault(); run = false; } };
  d.onclick = async e => {
    const k = e.target.closest('button')?.dataset.k; if (k === 'x') { if (e.target.textContent === 'Stop') run = false; else d.close(); } if (k !== 'go' || busy) return;
    const l = pick(); let ok = 0, n = 0; busy = true; btn(); q('[data-k=x]').textContent = 'Stop'; d.querySelectorAll('input').forEach(x => { x.disabled = true; });
    for (const reg of l) {
      if (!run) break; say(`Sending ${++n} of ${l.length}: ${reg}`); const j = res.get(reg);
      try { const a = await tries(() => vsAsk(reg, { reg, sb: true, now: j.now, next: j.next })), bad = vsLeft(a); res.set(reg, a); row(reg, bad.length ? 'Not taken over: ' + bad.map(x => VS_NAMES[x]).join(', ') : 'Sent', bad.length ? 'bad' : 'ok'); if (!bad.length) ok++; } catch (x) { row(reg, 'Not sent: ' + x.message, 'bad'); }
      await wait(1200);
    }
    say(`${ok} of ${l.length} aircraft sent.${run ? '' : ' Stopped, the others were not sent.'}${ok < n ? ' Look at the lines in red.' : ''}`); q('[data-k=x]').textContent = 'Close'; q('[data-k=go]').hidden = true;
  };
  let same = 0, n = 0, write = true;
  for (const reg of all) {
    if (!run) return; say(`Comparing ${++n} of ${all.length}: ${reg}. Nothing is sent yet.`);
    try { const j = await tries(() => vsAsk(reg)); write &&= j.write; if (vsLeft(j).length) { res.set(reg, j); row(reg); } else same++; } catch (x) { row(reg, 'Left out: ' + x.message, 'bad'); }
    await wait(600);
  }
  if (!run) return; busy = false; say(`${res.size} aircraft differ from OCC, ${same} already the same.${!write ? ' Changes are switched off on the server.' : res.size ? ' Check the changes, take away the tick where nothing should be sent.' : ''}`); q('[data-k=go]').hidden = !res.size || !write; btn();
}
async function vaAdd(reg) { // shows what will be created and asks before it is sent
  const ask = async body => { const r = await fetch('api/aircraft-state' + (body ? '' : `?add&reg=${encodeURIComponent(reg)}`), { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key(), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }), j = await r.json().catch(() => null); if (!r.ok || !j?.ac) throw new Error({ exists: 'it is already in vAMSYS', loading: 'the fleet is loading, try again in a minute', 'no fleet': 'vAMSYS has no fleet for this type', 'read only': 'changes are switched off on the server' }[j?.error] || 'no answer from vAMSYS, look there before you try again'); return j; };
  try {
    const { ac, fleet, write } = await ask(); if (!write) throw new Error('changes are switched off on the server');
    if (!confirm(`Add ${ac.registration} to vAMSYS?\n\nFleet: ${fleet}\nName: ${ac.name}\nSeats: ${ac.passengers || 'as the fleet'}\nSELCAL: ${ac.selcal || 'none'}\nMode S: ${ac.hexcode || 'none'}\n\nPilots can book it at once.`)) return;
    await ask({ reg, add: true }); toast(`${reg} added to vAMSYS. The list follows in about a minute.`);
  } catch (e) { toast('Not added: ' + e.message); }
}
const STAFF_ACT = {
  vaAdd: b => vaAdd(b.dataset.k), txSend: () => txSend(),
  vaAll: () => { if (isStaff()) vaAll(); },
  vaSend: () => { const a = acDb().find(x => x.id === ED.id); if (isStaff() && a) vaSend(a.reg); },
  psAl: b => { if (PS.al === b.dataset.k) return; Object.assign(PS, { al: b.dataset.k, ap: '', cs: '', day: 'last', d: null }); b.closest('.stm').innerHTML = psPage(); psLoad(); },
  psDir: b => { PS.dir = b.dataset.k; b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); psLoad(); },
  stLight: () => { H.mccTheme = mcTheme() === 'light' ? 'dark' : 'light'; if (H.map) delete H.map.light; save(); stTheme(); if (!$('#occ').hidden) omDraw(); },
  stGo: e => { location.hash = e.dataset.k; },
  stUp: e => { if (e.dataset.k) location.hash = e.dataset.k; else act.back(); },
  acSortBy: e => { const k = e.dataset.k; LS.d = LS.k === k ? -LS.d : 1; LS.k = k; acList(); $(`#acl button[data-k="${k}"]`)?.focus({ preventScroll: true }); },
  acSave: async () => {
    if (!isStaff()) return; const { d, bad } = acRead(acVals()), l = acDb(), id = ED.id;
    if (!bad.reg && l.some(x => x.reg === d.reg && x.id !== id)) bad.reg = 'This registration is already in the database.';
    for (const [k] of AC_KEYS) { $('#ae-' + k).textContent = bad[k] || ''; $('#ac-' + k).setAttribute('aria-invalid', !!bad[k]); }
    const f = AC_KEYS.find(x => bad[x[0]]); if (f) { $('#ac-' + f[0]).focus(); return toast('Check the marked fields'); }
    if (await acWrite({ put: [d], old: id === 'new' ? '' : id, at: ED.at }, d.reg + ' saved')) { ED.dirty = false; ED.id = ''; location.hash = 'occ/aircraft'; }
  },
  acDel: async () => { const a = acDb().find(x => x.id === ED.id); if (!isStaff() || !a || !confirm(`Delete ${a.reg} from the aircraft database? It is removed for OCC, MCC and vGIA. This cannot be undone.`)) return; if (await acWrite({ old: a.reg, at: ED.at }, a.reg + ' deleted')) { ED.dirty = false; ED.id = ''; location.hash = 'occ/aircraft'; } },
  acExport: () => { const l = acDb(); if (!l.length) return toast('There are no aircraft to export'); const u = URL.createObjectURL(new Blob([JSON.stringify({ v: 1, ac: l }, null, 1)], { type: 'application/json' })), x = document.createElement('a'); x.href = u; x.download = `ijv-aircraft-${new Date().toISOString().slice(0, 10)}.json`; x.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); },
  acImport: () => $('#acf').click()
};
async function acTake(text) { // aircraft with the same registration are replaced, the others stay
  let j; try { j = JSON.parse(text); } catch (e) { j = null; } const src = Array.isArray(j?.ac) ? j.ac : null; if (!src?.length) return toast('This is not an aircraft database file');
  const now = acDb(), good = new Map(); let no = 0; for (const r of src) { const { d, bad } = acRead({ ...r, bias: typeof r?.bias === 'number' ? biasText(r.bias) : r?.bias }); if (Object.keys(bad).length) no++; else good.set(d.reg, d); }
  const same = now.filter(a => good.has(a.reg)).length; if (!good.size) return toast('No usable aircraft in this file');
  if (!confirm(`Import ${good.size} aircraft?${same ? ` ${same} with the same registration will be replaced.` : ''}${no ? ` ${no} with faults will be left out.` : ''}`)) return;
  const l = [...good.values()]; for (let i = 0; i < l.length; i += 50) if (!await acWrite({ put: l.slice(i, i + 50), all: true }, `${Math.min(l.length, i + 50)} aircraft imported`)) break; acList();
}
document.addEventListener('input', ev => {
  const t = ev.target; if (t.id === 'acq') { LS.q = t.value; return acList(); }
  if (!t.closest('#ace')) return; ED.dirty = true; acSeats();
  if (t.dataset.k === 'type') { const n = $('#ac-name'), v = AC_TYPES[t.value.trim().toUpperCase()]; if (v && (!n.value || Object.values(AC_TYPES).includes(n.value))) n.value = v; }
});
document.addEventListener('change', async ev => { const t = ev.target; if (t.id === 'act') { LS.type = t.value; acList(); } else if (t.id === 'acf' && t.files[0]) { const f = t.files[0]; t.value = ''; acTake(await f.text()); } });
window.addEventListener('beforeunload', ev => { if (ED.dirty) ev.preventDefault(); });
