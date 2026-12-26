// Staff pages of the IJV home page: OCC with the aircraft database and the empty Safety Suite. MCC is in mcc.js.
// Loaded before home.js; the names $, esc, H, act, toast and show come from there and are used only when a page is open.
// The IJV ID comes from the vAMSYS sign-in, but the check runs in the browser: it hides the pages and does not protect them. Keep nothing confidential here.
'use strict';
const DBKEY = 'ijv-occ-1';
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
  ['Flight planning profile', [['sbId', 'SimBrief airframe ID', 't', 'Internal ID of the saved airframe'], ['nbId', 'NAVBLUE profile', 't', 'Name or tail in NAVBLUE'], ['bias', 'Fuel bias', 'b', 'P02.7 or M01.0'], ['biasOn', 'Fuel bias valid from', 'd', ''], ['ci', 'Cost index', 'n', ''], ['clb', 'Climb profile', 't', '250/300/78'], ['crz', 'Cruise profile', 't', 'CI'], ['des', 'Descent profile', 't', '84/300/250'], ['ceil', 'Max altitude in ft', 'n', '43100'], ['etops', 'ETOPS in minutes', 'n', '180'], ['wpax', 'Passenger weight in kg', 'n', ''], ['wbag', 'Bag weight in kg', 'n', '']]],
  ['ATC flight plan', [['wake', 'Wake category', 's', '', () => ['', 'L', 'M', 'H', 'J'].map(v => [v, v || 'Not set'])], ['eq', 'Equipment (item 10a)', 'u', ''], ['xpdr', 'Surveillance (item 10b)', 'u', ''], ['pbn', 'PBN', 'u', '']]],
  ['Remarks', [['rmk', 'Remarks', 'a', '']]]
];
const AC_KEYS = AC_FORM.flatMap(([, l]) => l);
const acDb = () => { const d = read(DBKEY); return Array.isArray(d?.ac) ? d.ac : []; };
const acPut = (l, seen = read(DBKEY)?.seen || {}) => { try { localStorage.setItem(DBKEY, JSON.stringify({ v: 1, ac: l, seen })); return true; } catch (e) { toast('Data could not be saved in this browser'); return false; } };
// The server gives the aircraft database of the airline to staff only (api/aircraft; on localhost the project file). New and changed aircraft of the file
// are taken over by themselves; seen = state of the file last taken over, so an aircraft deleted here stays deleted and values changed here are kept.
async function acSync() {
  if (!isStaff()) return; let j; try { const key = H.how === 'va' ? await VA.key() : '', r = await fetch('api/aircraft', { cache: 'no-store', headers: key ? { Authorization: 'Bearer ' + key } : {} }); if (!r.ok) return; j = await r.json(); } catch (e) { return; }
  if (!Array.isArray(j?.ac) || ED.id) return; const l = acDb(), seen = { ...read(DBKEY)?.seen }; let add = 0, upd = 0;
  for (const r of j.ac) {
    const { d, bad } = acRead({ ...r, bias: typeof r?.bias === 'number' ? biasText(r.bias) : r?.bias }); if (Object.keys(bad).length) continue;
    const s = JSON.stringify(d), old = seen[d.reg], i = l.findIndex(a => a.reg === d.reg); if (old === s) continue; seen[d.reg] = s;
    if (i < 0) { if (old) continue; l.push({ ...d, id: 'f' + d.reg.replace(/\W/g, '').toLowerCase(), by: 'airline database', at: Date.now() }); add++; continue; }
    const was = old ? JSON.parse(old) : null, a = l[i], n = { ...a }; for (const k in d) if (d[k] !== '' && (was ? (a[k] ?? '') === (was[k] ?? '') : true)) n[k] = d[k]; // a value typed here after the last take-over is kept
    if (Object.keys(d).some(k => n[k] !== a[k])) { l[i] = { ...n, by: 'airline database', at: Date.now() }; upd++; }
  }
  if (JSON.stringify(seen) === JSON.stringify(read(DBKEY)?.seen || {}) || !acPut(l, seen)) return;
  if (add || upd) toast([add && add + ' aircraft added', upd && upd + ' updated'].filter(Boolean).join(', ')); if ($('#acl')) acList(); if ($('#mcsv')) svShow();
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
// Same bars, type and colours as vGIA (css/occ.css). Theme: own choice, otherwise that of vGIA
const occTheme = () => H.occTheme || (read(AIRLINES.GIA.store)?.set?.theme === 'light' ? 'light' : 'dark');
const stTheme = () => document.querySelectorAll('.staff').forEach(e => { e.dataset.theme = e.id === 'mcc' ? mcTheme() : occTheme(); });
const stTime = () => { const d = new Date(); return `<i class="${navigator.onLine ? 'ok' : ''}" title="${navigator.onLine ? 'Network available' : 'Offline'}"></i>${hm(+d)} UTC · ${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })}`; };
setInterval(() => document.querySelectorAll('.stt').forEach(e => { e.innerHTML = stTime(); }), 10000);
const stHead = (t, up = '', right = '', area = 'Operational Control Center') => `<div class="sst"><div><b>${esc(ijvId())}</b> · Staff</div><b>${area}</b><div class="stt">${stTime()}</div></div><header class="shd"><button class="ib back" data-a="stUp" data-k="${up}" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><h1>${t}</h1>${right}<button class="ib" data-a="stLight" aria-label="Switch between dark and light" title="Dark or light"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a8 8 0 100 16 8 8 0 000-16z"/><path fill="currentColor" d="M12 4a8 8 0 010 16z"/></svg></button></header>`;
const stDeny = t => `${stHead(t, '', '', t)}<div class="stm"><div class="card none"><b>Staff only</b><span>${STAFF.length || LOCALHOST ? 'The IJV ID ' + esc(ijvId() || '(none)') + ' is not on the staff list.' : 'No staff list has been set up yet.'}</span></div></div>`;
const stEmpty = (id, t, s) => { $('#' + id).innerHTML = isStaff() ? `${stHead(t, '', '', t)}<div class="stm"><div class="card none"><b>Nothing here yet</b><span>${s}</span></div></div>` : stDeny(t); };
const safety = () => stEmpty('safety', 'Safety Suite', 'The safety functions will be added here.');
const OCC_TABS = [['', 'Live Map'], ['telex', 'Telex'], ['aircraft', 'Aircraft Database']];
const occTabs = (on, right = '') => `<nav class="stb" aria-label="OCC">${OCC_TABS.map(([k, t]) => `<button class="${k === on ? 'on' : ''}" data-a="stGo" data-k="occ${k && '/' + k}"${k === on ? ' aria-current="page"' : ''}>${t}${k === 'telex' ? txMark(txUn()) : ''}</button>`).join('')}${right ? `<span class="sr">${right}</span>` : ''}</nav>`;
// Wall of the control center: name in metal letters and five digital clocks (user, 2026-12-26, after a photo of a real control center); the clocks follow summer time
const OCC_CLOCKS = [['TYO', 'Asia/Tokyo'], ['AMS', 'Europe/Amsterdam'], ['JKT', 'Asia/Jakarta'], ['UTC', 'UTC'], ['JED', 'Asia/Riyadh'], ['HKG', 'Asia/Hong_Kong'], ['SYD', 'Australia/Sydney']];
const LED = (() => { const h = y => `M1.300 ${y}l1-1h5.400l1 1-1 1h-5.400z`, v = (x, y) => `M${x} ${y + .3}l1 1v5.400l-1 1-1-1v-5.400z`; return { a: h(1), b: v(9, 1), c: v(9, 9), d: h(17), e: v(1, 9), f: v(1, 1), g: h(9) }; })(); // seven segments
const LEDS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcfgd'];
const ledTime = z => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: z });
const ledDraw = t => `<svg viewBox="0 0 57 18" aria-hidden="true">${[...t.replace(':', '')].map((n, i) => `<g transform="translate(${[1, 14, 32, 45][i]} 0) skewX(-5)">${Object.entries(LED).map(([k, d]) => `<path${LEDS[n].includes(k) ? '' : ' class="off"'} d="${d}"/>`).join('')}</g>`).join('')}</svg>`;
function occClocks() { document.querySelectorAll('.led').forEach(e => { const t = ledTime(e.dataset.z); if (e.dataset.t === t) return; e.dataset.t = t; e.setAttribute('aria-label', `${e.dataset.n} ${t}`); e.firstElementChild.innerHTML = ledDraw(t); }); }
setInterval(occClocks, 1000);
const occTop = (on, up = '', right = '', title = '') => { queueMicrotask(occClocks); return `<header class="ocw"><button class="ib back" data-a="stUp" data-k="${up}" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><div class="sgn"><h1>Operational Control Center</h1></div><div class="ocr"><span><b>${esc(ijvId())}</b> · Staff</span><button class="ib" data-a="stLight" aria-label="Switch between dark and light" title="Dark or light"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a8 8 0 100 16 8 8 0 000-16z"/><path fill="currentColor" d="M12 4a8 8 0 010 16z"/></svg></button></div><div class="leds">${OCC_CLOCKS.map(([n, z]) => `<div class="led" role="img" data-n="${n}" data-z="${z}"><i></i><b>${n}</b></div>`).join('')}</div></header>${occTabs(on, title ? '' : right)}${title ? `<div class="shd"><h1>${title}</h1>${right}</div>` : ''}`; };
function occ(p) {
  const e = $('#occ'), [, mod, id] = p.split('/');
  if (!isStaff()) { e.innerHTML = stDeny('Operational Control Center'); return; }
  txListen();
  if (mod === 'telex') { ED.id = ''; OM.telex = true; e.innerHTML = `${occTop('telex', '', '<button class="btn p s" data-a="txNew">New telex</button>')}<div class="stm">${txPage()}</div>`; txThread(); return; } // occmap.js
  if (mod !== 'aircraft') { ED.id = ''; e.innerHTML = `${occTop('')}<div class="stm">${omPage()}</div>`; omMount(); omPanel(); acSync(); return; } // map and flights: occmap.js
  if (id) return acEdit(id);
  ED.id = ''; e.innerHTML = `${occTop('aircraft', '', '<button class="btn s" data-a="acImport">Import</button><button class="btn s" data-a="acExport">Export</button><button class="btn p s" data-a="stGo" data-k="occ/aircraft/new">Add aircraft</button><input type="file" id="acf" accept=".json,application/json" hidden>')}<div class="stm">
<div class="find"><input id="acq" type="search" value="${esc(LS.q)}" placeholder="Search registration, type or engine" aria-label="Search aircraft"><select id="act" aria-label="Type"></select></div><div id="acl"></div>
<p id="acn"></p><p>The aircraft come from the database of the airline. Changes made here are saved in this browser only; use Export and Import to move them to another computer. The airline EFB does not use these values yet.</p></div>`; acList(); acSync(); acPos();
}
const acState = a => amlAogOf(a.reg) ? 'AOG' : amlPages(a.reg, 'shop').length ? 'Hangar' : a.status; // the AML decides when the aircraft is in the hangar
// key, heading, value to sort by, cell. A click on the heading sorts from small to large, the next one from large to small; empty values always come last
const AC_COLS = [
  ['reg', 'Registration', a => a.reg, a => `<a class="ty" data-ty="${esc(a.type)}" href="#occ/aircraft/${esc(a.id)}">${esc(a.reg)}</a>`],
  ['type', 'Type', a => a.type, a => esc(a.type)], ['name', 'Aircraft', a => a.name, a => esc(a.name) || '–'], ['msn', 'MSN', a => a.msn, a => esc(a.msn) || '–'], ['tab', 'Tabulation Nbr', a => a.tab, a => esc(a.tab) || '–'],
  ['eng', 'Engines', a => a.eng, a => esc(a.eng) || '–'], ['thr', 'Thrust', a => a.thr, a => esc(a.thr) || '–'], ['sfp', 'SFP', a => a.sfp, a => /^SFP/.test(a.sfp) ? `Yes<small>${esc(a.sfp)}</small>` : esc(a.sfp) || '–'],
  ['seats', 'Seats', a => seatSum(a) || '', a => seatSum(a) ? `${seatSum(a)}<small>${seatText(a)}</small>` : '–'],
  ...[['mzfw', 'MZFW'], ['mtow', 'MTOW'], ['mlw', 'MLW'], ['dow', 'DOW']].map(([k, t]) => [k, t + ' (kg)', a => a[k], a => `<span class="kg">${a[k] === '' || a[k] == null ? '–' : esc(String(a[k]).replace(/\B(?=(\d{3})+$)/g, ' '))}</span>`]),
  ['pos', 'Current position', a => posOf(a)?.icao, a => posText(posOf(a))], ['bias', 'Fuel bias', a => a.bias, a => biasText(a.bias) || '–'],
  ['status', 'Status', a => acState(a), a => { const s = acState(a); return `<span class="pill ${s === 'Active' ? 'ok' : s === 'AOG' ? 'bad' : s === 'Maintenance' || s === 'Hangar' ? 'warn' : ''}">${esc(s)}</span>`; }]
];
function acSort(l) {
  const v = AC_COLS.find(c => c[0] === LS.k)[2], none = x => x === '' || x == null;
  return l.sort((a, b) => { const x = v(a), y = v(b); return (none(x) - none(y)) || (none(x) ? 0 : LS.d * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true }))) || a.reg.localeCompare(b.reg); });
}
function acList() {
  const all = acSort(acDb()), left = $('#acl .tw')?.scrollLeft || 0, types = [...new Set(all.map(a => a.type))].sort(); if (!types.includes(LS.type)) LS.type = '';
  $('#act').innerHTML = ['', ...types].map(t => `<option value="${esc(t)}"${t === LS.type ? ' selected' : ''}>${t ? esc(t) : 'All types'}</option>`).join('');
  const q = LS.q.trim().toUpperCase(), l = all.filter(a => (!LS.type || a.type === LS.type) && [a.reg, a.reg.replace('-', ''), a.type, a.name, a.eng, a.thr, a.msn, posOf(a)?.icao, sfpText(a)].some(v => String(v).toUpperCase().includes(q)));
  $('#acl').innerHTML = !all.length ? '<div class="card none"><b>No aircraft yet</b><span>Add the first aircraft, or import a database file.</span></div>' : !l.length ? '<div class="card none"><b>No match</b><span>No aircraft fits this search.</span></div>'
    : `<div class="card tw"><table><thead><tr>${AC_COLS.map(([k, t]) => `<th aria-sort="${k !== LS.k ? 'none' : LS.d > 0 ? 'ascending' : 'descending'}"><button data-a="acSortBy" data-k="${k}" title="Sort by ${t}">${t}<i aria-hidden="true">${k !== LS.k ? '↕' : LS.d > 0 ? '▲' : '▼'}</i></button></th>`).join('')}</tr></thead><tbody>${l.map(a => `<tr data-a="stGo" data-k="occ/aircraft/${esc(a.id)}">${AC_COLS.map(c => `<td>${c[3](a)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  if (left && $('#acl .tw')) $('#acl .tw').scrollLeft = left; $('#acn').textContent = all.length ? POS.note : '';
}
function acEdit(id) {
  if (ED.id === id && $('#ace')) return; // the page is open already
  const a = id === 'new' ? {} : acDb().find(x => x.id === id), e = $('#occ');
  if (!a) { e.innerHTML = `${occTop('aircraft', 'occ/aircraft', '', 'Aircraft')}<div class="stm"><div class="card none"><b>Aircraft not found</b><span>It may have been deleted.</span></div></div>`; return; }
  Object.assign(ED, { id, dirty: false });
  const box = ([k, l, t, ph, list]) => { const v = t === 'b' ? biasText(a[k]) : a[k] ?? '', at = `id="ac-${k}" data-k="${k}" aria-describedby="ae-${k}"`;
    return `<label class="fd${t === 'a' ? ' full' : ''}" for="ac-${k}"><span>${l}</span>${t === 's' ? `<select ${at}>${list().map(([o, n]) => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : t === 'a' ? `<textarea ${at} rows="3" maxlength="2000">${esc(v)}</textarea>` : `<input ${at} ${t === 'd' ? 'type="date"' : t === 'n' ? 'inputmode="numeric"' : ''}${k === 'type' ? ' list="act-l"' : ''} value="${esc(v)}" placeholder="${/\d|^AB|^PK/.test(ph) ? 'e.g. ' : ''}${esc(ph)}" maxlength="80" autocomplete="off" spellcheck="false">`}<small id="ae-${k}" class="er"></small></label>`; };
  e.innerHTML = `${occTop('aircraft', 'occ/aircraft', `${id === 'new' ? '' : '<button class="btn d" data-a="acDel">Delete</button>'}<button class="btn p" data-a="acSave">Save</button>`, id === 'new' ? 'Add aircraft' : esc(a.reg))}<div class="stm" id="ace">
<datalist id="act-l">${Object.entries(AC_TYPES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</datalist>
${AC_FORM.map(([t, l]) => `<section class="card"><h2>${t}${l[0][0] === 'sf' ? ' <em id="acs"></em>' : ''}</h2><div class="form">${l.map(box).join('')}</div></section>`).join('')}
${a.at ? `<p>Last change ${esc(new Date(a.at).toISOString().slice(0, 16).replace('T', ' '))} UTC by ${esc(a.by)}</p>` : ''}</div>`; acSeats();
}
const acVals = () => Object.fromEntries([...document.querySelectorAll('#ace [data-k][id^="ac-"]')].map(x => [x.dataset.k, x.value]));
function acSeats() { const e = $('#acs'); if (e) e.textContent = 'Total ' + seatSum(acVals()); }
// Leaving a changed aircraft asks first; false keeps the page
function occLeave(p) { if (!ED.dirty || p === 'occ/aircraft/' + ED.id) return true; if (!confirm('Leave without saving the changes to this aircraft?')) { location.hash = 'occ/aircraft/' + ED.id; return false; } ED.dirty = false; ED.id = ''; return true; }

const STAFF_ACT = {
  stLight: () => { if (!$('#mcc').hidden) { H.mccTheme = mcTheme() === 'light' ? 'dark' : 'light'; save(); return stTheme(); } H.occTheme = occTheme() === 'light' ? 'dark' : 'light'; if (H.map) delete H.map.light; save(); stTheme(); omDraw(); },
  stGo: e => { location.hash = e.dataset.k; },
  stUp: e => { if (e.dataset.k) location.hash = e.dataset.k; else act.back(); },
  acSortBy: e => { const k = e.dataset.k; LS.d = LS.k === k ? -LS.d : 1; LS.k = k; acList(); $(`#acl button[data-k="${k}"]`)?.focus({ preventScroll: true }); },
  acSave: () => {
    if (!isStaff()) return; const { d, bad } = acRead(acVals()), l = acDb(), id = ED.id;
    if (!bad.reg && l.some(x => x.reg === d.reg && x.id !== id)) bad.reg = 'This registration is already in the database.';
    for (const [k] of AC_KEYS) { $('#ae-' + k).textContent = bad[k] || ''; $('#ac-' + k).setAttribute('aria-invalid', !!bad[k]); }
    const f = AC_KEYS.find(x => bad[x[0]]); if (f) { $('#ac-' + f[0]).focus(); return toast('Check the marked fields'); }
    const a = { ...d, id: id === 'new' ? Date.now().toString(36) + Math.random().toString(36).slice(2, 6) : id, by: ijvId(), at: Date.now() };
    if (!acPut([...l.filter(x => x.id !== a.id), a])) return; ED.dirty = false; ED.id = ''; toast(a.reg + ' saved'); location.hash = 'occ/aircraft';
  },
  acDel: () => { const a = acDb().find(x => x.id === ED.id); if (!isStaff() || !a || !confirm(`Delete ${a.reg} from the aircraft database? This cannot be undone.`)) return; if (!acPut(acDb().filter(x => x.id !== a.id))) return; ED.dirty = false; ED.id = ''; toast(a.reg + ' deleted'); location.hash = 'occ/aircraft'; },
  acExport: () => { const l = acDb(); if (!l.length) return toast('There are no aircraft to export'); const u = URL.createObjectURL(new Blob([JSON.stringify({ v: 1, ac: l }, null, 1)], { type: 'application/json' })), x = document.createElement('a'); x.href = u; x.download = `ijv-aircraft-${new Date().toISOString().slice(0, 10)}.json`; x.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); },
  acImport: () => $('#acf').click()
};
function acLoad(text) { // aircraft with the same registration are replaced, the others stay
  let j; try { j = JSON.parse(text); } catch (e) { j = null; } const src = Array.isArray(j?.ac) ? j.ac : null; if (!src?.length) return toast('This is not an aircraft database file');
  const now = acDb(), good = new Map(); let no = 0; for (const r of src) { const { d, bad } = acRead({ ...r, bias: typeof r?.bias === 'number' ? biasText(r.bias) : r?.bias }); if (Object.keys(bad).length) no++; else good.set(d.reg, d); }
  const same = now.filter(a => good.has(a.reg)).length; if (!good.size) return toast('No usable aircraft in this file');
  if (!confirm(`Import ${good.size} aircraft?${same ? ` ${same} with the same registration will be replaced.` : ''}${no ? ` ${no} with faults will be left out.` : ''}`)) return;
  const add = [...good.values()].map((d, i) => ({ ...d, id: now.find(a => a.reg === d.reg)?.id || Date.now().toString(36) + 'i' + i, by: ijvId(), at: Date.now() }));
  if (acPut([...now.filter(a => !good.has(a.reg)), ...add])) { toast(`${add.length} aircraft imported`); acList(); }
}
document.addEventListener('input', ev => {
  const t = ev.target; if (t.id === 'acq') { LS.q = t.value; return acList(); }
  if (!t.closest('#ace')) return; ED.dirty = true; acSeats();
  if (t.dataset.k === 'type') { const n = $('#ac-name'), v = AC_TYPES[t.value.trim().toUpperCase()]; if (v && (!n.value || Object.values(AC_TYPES).includes(n.value))) n.value = v; }
});
document.addEventListener('change', async ev => { const t = ev.target; if (t.id === 'act') { LS.type = t.value; acList(); } else if (t.id === 'acf' && t.files[0]) { const f = t.files[0]; t.value = ''; acLoad(await f.text()); } });
window.addEventListener('beforeunload', ev => { if (ED.dirty) ev.preventDefault(); });
