// Maintenance Control Center (staff) in the look of Skywise: board of all aircraft with a panel for each one, review of category A and B discrepancies, Hold Item List, AOG and all AML pages.
// Look and board after the page Fleet Performance of the IJV staff tool vamsys-tdz (only that page was taken over). Data: aircraft from OCC (occ.js), AML, HIL and AOG from gia/js/amldb.js
// (shared with vGIA), live flights from occmap.js, last PIREP from api/positions. Loaded after occ.js, before home.js.
'use strict';
const MC = { grp: new Set(), q: '', id: '', st: '', back: 'mcc', ac: '', sub: '', live: 0, y: 0, f: { air: '', type: '', reg: '', prio: '', disp: '', mov: '', sort: 'prio', view: 'cards' } };
// Airline of MCC (user, 2027-01-02): chosen on the first page, kept in this browser, for the board and all lists
const mcOf = reg => mcAir(reg) || 'GIA', mcOwn = p => !MC.f.air || mcOf(p.reg) === MC.f.air, mcLine = () => `<div class="mcal" role="group" aria-label="Airline">${[['GIA', 'Garuda Indonesia'], ['PAS', 'Pelita Air'], ['', 'All airlines']].map(([k, t]) => `<button data-a="mcLine" data-k="${k}" aria-pressed="${MC.f.air === k}">${t}</button>`).join('')}</div>`;
const MC_NAV = [['mcc', 'Maintenance', [['', 'Operability'], ['review', 'Review'], ['hil', 'Hold Item List'], ['hangar', 'AOG'], ['serv', 'Serviceability']]], ['mcc/pages', 'Tech Records', [['pages', 'AML Pages']]]];
const SKYMARK = '<path fill="#fff" d="M204 72C180 54 155 47 127 47 85 47 57 72 57 108c0 37 33 47 63 56 28 8 41 20 41 53h45c0-52-18-74-66-88-24-7-37-13-37-25s10-18 25-18c20 0 36 8 53 21z"/><circle fill="#e82a87" cx="85" cy="194" r="28.500"/>';
const mcBy = (...st) => amlDb().pages.filter(p => st.includes(p.st));
const mcAir = r => { const f = amlVa(r)?.f || ''; return /citilink/i.test(f) ? 'CTV' : /pelita/i.test(f) ? 'PAS' : /sriwijaya|nam air/i.test(f) ? 'SJY' : /^PK-G[LQT]/.test(r) ? 'CTV' : /^PK-PW/.test(r) ? 'PAS' : /^PK-(C[LMR]|NA)/.test(r) ? 'SJY' : /^PK-G/.test(r) ? 'GIA' : ''; }; // airline: name of the fleet in vAMSYS, otherwise the registration
const mcType = r => acDb().find(a => a.reg === r)?.type || amlVa(r)?.t || amlDb().pages.findLast(p => p.reg === r)?.type || '';
const mcWhen = ms => new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }) + ' ' + hm(ms) + 'Z';
const mcMark = n => n ? ` <span class="bdg" aria-label="${n} to review">${n}</span>` : '';
const mcTheme = () => H.mccTheme || 'light'; // Skywise is light; one choice for MCC, FOQA and OCC
const mcPill = p => { const [k, t] = amlState(p); return `<span class="pill ${k}">${esc(t)}</span>`; };
const mcTable = (heads, rows, none) => rows.length ? `<div class="card tw"><table><thead><tr>${['Aircraft', 'Entry', ...heads].map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(([p, ...c]) => `<tr data-a="stGo" data-k="mcc/p/${esc(p.id)}"><td><a href="#mcc/p/${esc(p.id)}">${esc(p.reg)}</a><small>Seq ${amlSeq(p.seq)}</small></td><td>${esc(p.text || 'NIL')}<small>${esc([p.mel ? 'MEL ' + p.mel : p.ata && 'ATA ' + p.ata, p.eq].filter(Boolean).join(' · '))}</small></td>${c.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<div class="card none"><b>${none[0]}</b><span>${none[1]}</span></div>`;
function mcVaList() { // out of service in vAMSYS for another reason than the AML
  const l = (amlDb().fleet?.l || []).filter(a => a.k && mcOwn({ reg: a.r })).sort((a, b) => a.k.localeCompare(b.k) || a.r.localeCompare(b.r)); if (!l.length) return '';
  return `<div class="ttl" style="margin-top:18px"><h2>Out of service in vAMSYS</h2></div><div class="card tw"><table><thead><tr><th>Aircraft</th><th>Type</th><th>Status</th><th>Reason</th></tr></thead><tbody>${l.map(a => `<tr data-a="stGo" data-k="mcc/ac/${esc(a.r)}/hangar"><td><a href="#mcc/ac/${esc(a.r)}/hangar">${esc(a.r)}</a></td><td>${esc(mcType(a.r))}</td><td><span class="pill ${a.k === 'out' ? 'warn' : 'bad'}">${{ mx: 'Maintenance', aog: 'AOG', out: 'Hidden' }[a.k]}</span></td><td>${esc(a.w || 'No reason given')}</td></tr>`).join('')}</tbody></table></div>`;
}
// AML pages by registration (user, 2026-12-30): one line per aircraft, the latest entry first; a click opens its pages. A search opens every aircraft that fits
function mcGroups(q) {
  const m = new Map(); for (const p of [...amlDb().pages].reverse()) if (mcOwn(p) && [p.reg, p.cs, p.text, p.mel].some(v => String(v || '').toUpperCase().includes(q))) m.get(p.reg)?.push(p) || m.set(p.reg, [p]);
  const l = [...m].map(([r, a]) => [r, a.sort((x, y) => y.at - x.at)]).sort((a, b) => b[1][0].at - a[1][0].at); if (!l.length) return q ? mcTable([], [], ['No match', 'No page fits this search.']) : mcTable([], [], ['No AML pages yet', 'Pages signed by pilots appear here.']);
  return `<p class="mgn">${l.length} aircraft · ${l.reduce((n, x) => n + x[1].length, 0)} pages</p><div class="card mgr">` + l.map(([r, a]) => {
    const on = !!q || MC.grp.has(r), st = a.filter(p => ['review', 'hil', 'shop'].includes(p.st)), f = a.find(p => p.cs), id = 'mg-' + esc(r);
    return `<div><button data-a="mcGrp" data-k="${esc(r)}" aria-expanded="${on}"${on ? ` aria-controls="${id}"` : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg><b>${esc(r)}</b><span>${esc(mcType(r))}</span><span>${a.length} page${a.length > 1 ? 's' : ''}</span><span class="la">Latest ${f === a[0] ? esc(f.cs) + ' · ' : ''}${mcWhen(a[0].at)}</span><span class="ps">${[...new Set(st.map(mcPill))].join('')}</span></button>`
      + (on ? `<div class="tws" id="${id}"><table><thead><tr>${['Seq', 'Entry', 'Flight', 'Date', 'Status'].map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${a.slice(0, 50).map(p => `<tr data-a="stGo" data-k="mcc/p/${esc(p.id)}"><td><a href="#mcc/p/${esc(p.id)}">${amlSeq(p.seq)}</a></td><td>${esc(p.text || 'NIL')}${p.mel || p.ata || p.eq ? `<small>${esc([p.mel ? 'MEL ' + p.mel : p.ata && 'ATA ' + p.ata, p.eq].filter(Boolean).join(' · '))}</small>` : ''}</td><td>${esc(p.cs || '–')}</td><td>${mcWhen(p.at)}</td><td>${mcPill(p)}</td></tr>`).join('')}</tbody></table>${a.length > 50 ? `<button class="btn" data-a="stGo" data-k="mcc/ac/${esc(r)}/pages">More pages of ${esc(r)}</button>` : ''}</div>` : '') + '</div>';
  }).join('') + '</div>';
}
function mcList(t) {
  if (t === 'hil') return mcTable(['Category', 'Due', 'Status'], mcBy('hil').filter(mcOwn).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).map(p => [p, p.cat || '–', esc(amlDueTxt(p)) + (p.ext ? '<small>Extended</small>' : ''), mcPill(p)]), ['Hold Item List is empty', 'Deferred discrepancies of all aircraft appear here.']);
  if (t === 'hangar') return mcTable(['Status', 'AOG since', 'Expected back', 'Sent by'], mcBy('shop').filter(mcOwn).sort((a, b) => a.inAt - b.inAt).map(p => [p, mcPill(p) + (p.aog?.part ? `<small>${esc(p.aog.part)}</small>` : ''), mcWhen(p.inAt || p.at), p.aog ? `${mcWhen(p.aog.until)}<small${amlLate2(p) ? ' class="bad"' : ''}>${amlLeft(p)}</small>` : `Return to service by MCC<small>${amlLeft(p)}</small>`, esc(p.act?.by || 'MCC')]), ['No aircraft AOG', 'Aircraft sent to troubleshooting appear here. They are unserviceable until MCC returns them to service.']) + `<p>A hard landing comes here by itself from the PIREP, from ${AMLHARD} g.</p>` + mcVaList();
  if (t === 'pages') { const q = MC.q.trim().toUpperCase(); return `<div class="find"><input id="mcq" type="search" value="${esc(MC.q)}" placeholder="Search registration, flight or text" aria-label="Search AML pages"></div>` + mcGroups(q); }
  return `<p>Category C and D go to the Hold Item List by themselves. Category A and B, and items that are not in the MEL, are decided here within 24 hours. An item that was found before a flight and permitted by the MEL comes here after that flight. Without a decision the aircraft is AOG.</p>` + mcTable(['Category', 'Reported', 'Time left'], mcBy('review').filter(mcOwn).sort((a, b) => amlDl(a) - amlDl(b)).map(p => [p, p.cat || 'Not in MEL', `${mcWhen(p.at)}<small>${esc([p.cs, p.byId].filter(Boolean).join(' · '))}</small>`, `<span class="pill ${amlDl(p) - Date.now() < 216e5 ? 'bad' : 'warn'}">${amlLeft(p)}</span>`]), ['Nothing to review', 'New category A and B discrepancies appear here.']);
}
const mcBox = (id, l, ph = '', max = 20) => `<label class="fd"><span>${l}</span><input id="${id}" placeholder="${ph}" maxlength="${max}" autocomplete="off"></label>`;
function mcPage(p) {
  const list = melOf(p.type), sel = (v, l, on) => `<option value="${esc(v)}"${v === on ? ' selected' : ''}>${esc(l)}</option>`, open = ['review', 'shop', 'hil'].includes(p.st);
  const item = list.length ? `<label class="fd full"><span>MEL item</span><select id="mc-mel">${sel('', 'Not in the MEL: non-airworthiness item, until the next maintenance', p.mel)}${[...list.filter(m => m[0].startsWith(p.ata || '?')), ...list.filter(m => !m[0].startsWith(p.ata || '?'))].filter(m => m[2] !== '–').map(m => sel(m[0], `${m[0]} ${m[1]} (cat. ${m[2]})`, p.mel)).join('')}</select></label>` : `<label class="fd"><span>MEL category</span><select id="mc-cat">${[['', 'Non-airworthiness item'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['D', 'D']].map(x => sel(x[0], x[1], p.cat)).join('')}</select></label>`;
  const defer = `<section class="card"><h2>${p.st === 'shop' ? 'Return to service with a hold item' : 'Decision'}</h2><div class="form">${item}<label class="fd full"><span>Note for the action column (optional)</span><input id="mc-note" maxlength="120" placeholder="For example NIL SPARE AT DPS"></label></div>${p.cond ? `<p style="margin-top:10px">${esc(p.cond)}</p>` : ''}<div class="mcb"><button class="btn p" data-a="mcHil">${p.st === 'shop' ? 'Defer and return to service' : 'Move to Hold Item List'}</button>${p.st === 'review' ? '<button class="btn d" data-a="mcShop">Troubleshooting, set AOG</button>' : ''}</div></section>`;
  const fix = `<section class="card"><h2>${p.st === 'hil' ? 'Close the hold item' : 'Return to service'}</h2><div class="form"><label class="fd full"><span>Action taken</span><textarea id="mc-fix" rows="3" maxlength="400"></textarea><small class="er" id="mc-er"></small></label>${mcBox('mc-pos', 'Position', '', 2)}${mcBox('mc-pn', 'Part number', '', 14)}${mcBox('mc-in', 'Serial number in', '', 11)}${mcBox('mc-out', 'Serial number out', '', 11)}${mcBox('mc-mh', 'Man-hours (HHMM)', '', 4)}</div><div class="mcb"><button class="btn p" data-a="mcFix">${p.st === 'hil' ? 'Close item' : 'Return to service'}</button></div></section>`;
  const more = p.st !== 'hil' ? '' : `<section class="card"><h2>Other</h2><div class="form"><label class="fd full"><span>Reason</span><input id="mc-why" maxlength="160" placeholder="For example spare part not available"></label></div><div class="mcb">${amlCanExt(p) ? '<button class="btn" data-a="mcExt">Extend once</button>' : ''}<button class="btn d" data-a="mcShop">Set AOG</button></div>${amlCanExt(p) ? `<p style="margin-top:10px">An extension adds one repair interval of ${MELDAYS[p.cat]} days. Categories B and C can be extended once.</p>` : p.ext ? '<p style="margin-top:10px">This item has already been extended.</p>' : ''}</section>`;
  const aog = `<section class="card"><h2>${p.aog ? 'Change the AOG time' : 'Spare part not available: AOG with an expected date'}</h2><div class="form"><label class="fd"><span>Days until the part is installed</span><input id="mc-days" type="number" min="1" max="60" step="1" inputmode="numeric" placeholder="1 to 60"></label>${mcBox('mc-part', 'Spare part (optional)', 'For example PACK VALVE', 60)}</div><div class="mcb"><button class="btn d" data-a="mcAog">${p.aog ? 'Save new time' : 'Set AOG with date'}</button></div><p style="margin-top:10px">The days count from now. Pilots see AOG with the expected date. The aircraft stays unserviceable until MCC returns it to service, also after this time.</p></section>`;
  return `<div class="amh"><b>${esc(p.reg)} · Seq ${amlSeq(p.seq)}</b>${mcPill(p)}<span class="num">Reported ${mcWhen(p.at)}${p.byId ? ' by ' + esc(p.byId) : ''}</span>${p.st === 'review' ? `<span class="num">${amlLeft(p)}</span>` : p.st === 'shop' ? `<span class="num">${p.aog ? `Expected back ${mcWhen(p.aog.until)} · ` : ''}${amlLeft(p)}</span>` : p.st === 'hil' ? `<span class="num">${esc(amlDueTxt(p))}</span>` : ''}${p.t ? `<span class="num">Off ${hm(p.t.out)} · Take-off ${hm(p.t.off)} · Landing ${hm(p.t.on)} · On ${hm(p.t.in)} · Block ${amlDur(p.block)}</span>` : ''}</div>${amlSlip(p)}${open ? (p.st === 'review' ? defer + aog + fix : p.st === 'shop' ? fix + aog + defer : fix + more + aog) : ''}`;
}
const mcAdd = (reg = '') => { const regs = [...new Set([...acDb().map(a => a.reg), ...amlDb().pages.map(p => p.reg)])].sort(); return `<section class="card"><h2>Finding of maintenance</h2><div class="form"><label class="fd"><span>Aircraft</span><input id="mc-reg" value="${esc(decodeURIComponent(reg))}" list="mc-l" placeholder="e.g. PK-GFA" autocomplete="off" autocapitalize="characters"><datalist id="mc-l">${regs.map(r => `<option value="${esc(r)}">`).join('')}</datalist></label><label class="fd"><span>ATA chapter</span><select id="mc-ata">${Object.entries(CHAPTERS).map(([k, v]) => `<option value="${k}">${k} ${esc(v)}</option>`).join('')}</select></label><label class="fd full"><span>Finding</span><textarea id="mc-fix" rows="3" maxlength="400"></textarea><small class="er" id="mc-er"></small></label></div><div class="mcb"><button class="btn p" data-a="mcSave">Save and decide</button></div></section>`; };

// ---- board: one card for each aircraft ----
const mcIata = c => { c = String(c || '').toUpperCase(); return c.length === 4 ? (mcIata.m ??= new Map(AIRPORTS.map(a => [a.icao, a.iata]))).get(c) || c : c; };
const mcMs = v => typeof v === 'number' ? v : Date.parse(v) || 0;
const mcKey = r => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const mcDay = ms => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const mcLines = p => [p.ata, p.text].filter(Boolean).join(' · ').toUpperCase();
const MC_PRIO = { H: 'High', M: 'Medium', L: 'Low', N: 'None' }, MC_DISP = { nogo: 'NO GO', goif: 'GO IF', go: 'GO' };
function mcItem(a, pages) { // state, priority and last flight of one aircraft
  const by = s => pages.filter(p => p.st === s), shop = by('shop'), rev = by('review'), hil = by('hil').sort((x, y) => (x.due || '9').localeCompare(y.due || '9')), over = hil.filter(amlOver), aog = shop.find(p => p.aog), occ = a.status && a.status !== 'Active' ? a.status : '', va = amlVa(a.reg), vk = va?.k || '';
  const disp = shop.length || rev.length || over.length || occ || vk ? 'nogo' : hil.length ? 'goif' : 'go';
  const u = [...shop, ...rev, ...hil].map(mcUrg), prio = ['H', 'M', 'L'].find(k => u.includes(k)) || (vk && vk !== 'out' ? 'M' : occ || vk ? 'L' : 'N');
  const label = shop.length ? 'Unserviceable, AOG' : vk ? vk === 'out' ? 'Hidden in vAMSYS' : `Unserviceable, ${AMLVA[vk]}` : rev.length ? 'Waiting for MCC' : over.length ? 'HIL overdue' : occ || (hil.length ? 'Serviceable, MEL' : 'Serviceable');
  const f = OM.sample || Date.now() - OM.at > 9e5 ? null : OM.l.find(x => mcKey(x.reg) === mcKey(a.reg)), g = pages.reduce((m, p) => p.cs && p.dep && p.st !== 'void' && p.t?.in > (m?.t.in || 0) ? p : m, null), q = POS.d[mcKey(a.reg)], qa = q && mcMs(q.at);
  const fl = f ? { live: true, cs: f.cs, dep: mcIata(f.from.icao), arr: mcIata(f.to.icao), ph: f.phase, ete: f.ete, k: f.dist > 0 && f.rem != null ? Math.max(0, Math.min(1, 1 - f.rem / f.dist)) : 0, air: !omGround(f) && f.gs != null }
    : q && qa > (g ? g.t.in : 0) ? { cs: q.cs, dep: mcIata(q.from), arr: mcIata(q.icao), off: mcMs(q.off), on: qa } : g ? { cs: g.cs, dep: g.dep, arr: g.arr, off: g.t.out, on: g.t.in } : null;
  return { a, reg: a.reg, pages, shop, rev, hil, over, aog, va, disp, prio, label, fl, open: [...shop, ...rev, ...hil], due: hil[0]?.due || '9' };
}
function mcFleet() { // aircraft of the OCC database, of vAMSYS and every aircraft with an AML page
  const m = new Map(), by = new Map(), db = acDb(); for (const p of amlDb().pages) by.has(p.reg) ? by.get(p.reg).push(p) : by.set(p.reg, [p]);
  for (const a of db) m.set(a.reg, a);
  for (const [reg, l] of by) if (!m.has(reg)) m.set(reg, { reg, type: l.at(-1).type, airline: mcOf(reg), name: AC_TYPES[l.at(-1).type] || '' });
  for (const a of amlDb().fleet?.l || []) if (!m.has(a.r)) m.set(a.r, { reg: a.r, type: mcType(a.r), airline: mcAir(a.r), name: a.n }); // only in vAMSYS
  return [...m.values()].map(a => mcItem(a, by.get(a.reg) || []));
}
const mcDisp = d => `<span class="dsp ${d === 'nogo' ? '' : d === 'goif' ? 'if' : 'no'}">${{ nogo: 'NO<br>GO', goif: 'GO<br>IF', go: '' }[d]}</span>`, mcPrio = k => `<span class="pri ${k}" title="Priority: ${MC_PRIO[k]}">${k}</span>`;
function mcRoute(f) {
  if (!f) return '<div class="nofl">No flight data yet</div>'; const k = f.live ? f.k : 1, at = v => `calc(4px + (100% - 8px) * ${v})`, dot = v => `<i style="left:calc((100% - 10px) * ${v})"></i>`;
  return `<div class="rte"><span>${esc(f.dep || '–')}<small>${f.off ? hm(f.off) : ''}</small></span><span class="trk"><u style="width:calc((100% - 8px) * ${k.toFixed(3)})"></u>${dot(0)}${dot(1)}${f.live && f.air ? `<svg viewBox="0 0 24 24" style="left:${at(k.toFixed(3))}" aria-hidden="true"><path d="M22 12c0-1-1-1.700-2.200-1.700H15L10 3H8l2.300 7.300H5.500L3.800 8H2.300l1 4-1 4h1.500l1.700-2.300h4.800L8 21h2l5-7.300h4.800C21 13.700 22 13 22 12z"/></svg>` : ''}</span><span>${esc(f.arr || '–')}<small>${f.on ? hm(f.on) + ' ON' : f.live && f.ete ? esc(f.ete) : ''}</small></span></div>`;
}
const mcTell = p => p.st === 'hil' ? `${amlOver(p) ? 'OVERDUE · ' : ''}${mcLines(p)}` : `${p.st === 'review' ? 'REVIEW' : 'AOG'} · ${mcLines(p)}`;
function mcCard(i) {
  const m = i.open, f = i.fl, l = m.slice(0, m.length > 2 ? 1 : 2).map(p => `<div>${esc(mcTell(p))}</div>`).join('') + (m.length > 2 ? `<div class="more">+ ${m.length - 1} more</div>` : '');
  return `<button class="mca${MC.ac === i.reg ? ' on' : ''}" data-a="mcAc" data-k="${esc(i.reg)}" aria-label="${esc(`${i.reg}, ${MC_DISP[i.disp]}, ${i.label}`)}"><span class="sd">${mcDisp(i.disp)}${mcPrio(i.prio)}</span><span class="mn"><span class="tp"><span>${esc(i.reg)}</span><span>${esc(f?.cs || '')}</span></span><span class="sb"><span>${esc(i.a.type)}${i.a.airline && i.a.airline !== 'GIA' ? ' · ' + esc(AIRLINES[i.a.airline]?.name || i.a.airline) : ''}</span><span>${f?.live ? esc(f.ph || 'In flight') : f?.off || f?.on ? mcDay(f.off || f.on) : ''}</span></span><span class="ms">${i.va?.k && !i.shop.length ? `<div>${esc(`VAMSYS · ${i.va.w || 'hidden, no reason given'}`)}</div>` : ''}${l || i.va?.k ? l : `<div class="q">${esc(i.a.status && i.a.status !== 'Active' ? 'OCC status: ' + i.a.status : 'No open items')}</div>`}</span>${mcRoute(f)}<span class="ft">${i.hil.length ? `<span class="${i.over.length ? 'b' : 'h'}">HIL ${i.hil.length}</span>` : ''}${i.aog ? `<span class="b">Back ${amlDay(amlIso(i.aog.aog.until))}</span>` : i.shop.length ? `<span class="b">${amlLeft(i.shop[0])}</span>` : i.rev.length ? `<span class="b">${amlLeft(i.rev[0])}</span>` : i.hil[0]?.due ? `<span>Due ${amlDay(i.hil[0].due)}</span>` : ''}</span></span></button>`;
}
const MC_SORT = { prio: (a, b) => 'HMLN'.indexOf(a.prio) - 'HMLN'.indexOf(b.prio) || a.reg.localeCompare(b.reg), reg: (a, b) => a.reg.localeCompare(b.reg), due: (a, b) => a.due.localeCompare(b.due) || a.reg.localeCompare(b.reg), last: (a, b) => (b.fl?.live ? 9e15 : b.fl?.on || 0) - (a.fl?.live ? 9e15 : a.fl?.on || 0) || a.reg.localeCompare(b.reg) };
const mcPut = (e, h) => { if (e && e._h !== h) { e._h = h; e.innerHTML = h; } }; // drawn again only when something has changed
function mcBoard() { // cards, numbers and panel; the filters stay as they are
  if (!$('#mcb')) return; const F = MC.f, all = mcFleet(), q = mcKey(F.reg), l = all.filter(i => (!F.air || i.a.airline === F.air) && (!F.type || i.a.type === F.type) && mcKey(i.reg).includes(q) && (!F.prio || i.prio === F.prio) && (!F.mov || i.fl?.live)), s = l.filter(i => !F.disp || i.disp === F.disp).sort(MC_SORT[F.sort]);
  const n = k => l.filter(i => i.disp === k).length; $('#mcn').textContent = `${s.length} aircraft`; mcPut($('#mcv'), mcMark(mcBy('review').length)); $('#mcu').textContent = !AMLNET.me() ? 'AML of this browser only' : AMLNET.ok ? `AML updated ${hm(AMLNET.ok)} UTC` : 'AML not loaded from the server yet';
  mcPut($('#mcs'), Object.entries(MC_DISP).map(([k, t]) => `<button data-a="mcDispBy" data-k="${k}" aria-pressed="${F.disp === k}"><b>${n(k)}</b>${t}</button>`).join(''));
  $('#mcb').className = 'mcs' + (F.view === 'list' && !MC.ac ? ' list' : ''); const h = document.activeElement?.dataset?.a === 'mcAc' && document.activeElement.dataset.k;
  mcPut($('#mcb'), s.map(mcCard).join('') || '<div class="pne"><b>No aircraft</b>No aircraft matches these filters.</div>'); if (h) $(`#mcb [data-k="${CSS.escape(h)}"]`)?.focus({ preventScroll: true });
  if (MC.ac) mcPut($('#mcd'), mcPanel(all.find(i => i.reg === MC.ac)));
}

// ---- panel of one aircraft ----
const mcNone = (t, s) => `<div class="pne"><b>${t}</b>${s}</div>`, mcRow = (p, c, cells) => `<tr${c ? ` class="${c}"` : ''} data-a="stGo" data-k="mcc/p/${esc(p.id)}" style="cursor:pointer">${cells.map(x => `<td>${x}</td>`).join('')}</tr>`, mcTab2 = (h, r) => `<div class="tws"><table><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${r.join('')}</tbody></table></div>`;
const mcCase = p => /^REF HIL SEQ/.test(p.sub || '') && p.st === 'closed' && !p.cl ? false : !!p.text && p.st !== 'void'; // the page that closes a hold item is no new case
const mcFlow = p => p.st === 'review' ? '<span class="wf rev">Review</span>' : p.st === 'shop' ? `<span class="wf shp">AOG</span>` : p.st === 'hil' ? `<span class="wf ${amlOver(p) ? 'shp' : 'def'}">${amlOver(p) ? 'Overdue' : 'Deferred'}</span>` : '<span class="wf cls">Closed</span>';
function mcOcc(p, l) { // days of the last 15 on which the same ATA chapter was reported
  const d = Array.from({ length: 15 }, (_, i) => amlIso(Date.now() - (14 - i) * 864e5)), n = d.map(x => l.filter(q => q.ata === p.ata && amlIso(q.at) === x).length), s = n.reduce((a, b) => a + b, 0);
  return `<span class="occ" role="img" aria-label="ATA ${esc(p.ata)}: ${s} in 15 days" title="ATA ${esc(p.ata)}: ${s} in 15 days">${n.map(v => `<i${v ? ' class="y"' : ''}></i>`).join('')}</span>`;
}
const mcUrg = p => p.aog || amlOver(p) || p.st === 'review' && amlDl(p) - Date.now() < 216e5 ? 'H' : p.st !== 'hil' || /[AB]/.test(p.cat) || p.due && Date.parse(p.due) - Date.now() < 2 * 864e5 ? 'M' : 'L';
const MC_SUB = [['', 'Fault cases', i => i.open.length], ['hil', 'Hold items', i => i.hil.length], ['hangar', 'AOG', i => i.shop.length], ['pages', 'AML pages', i => i.pages.length], ['data', 'Aircraft data']];
function mcPanel(i) {
  if (!i) return `<div class="pnh"><h2>${esc(MC.ac)}</h2><button class="x" data-a="stGo" data-k="mcc" aria-label="Close">×</button></div>${mcNone('Aircraft not found', 'It is not in the OCC database and has no AML page.')}`;
  const f = i.fl, a = i.a, c = i.disp === 'nogo' ? 'bad' : i.disp === 'goif' ? 'warn' : 'ok', g = i.aog || i.shop[0], base = 'mcc/ac/' + i.reg;
  const body = MC.sub === 'hil' ? mcHold(i) : MC.sub === 'hangar' ? mcShops(i) : MC.sub === 'pages' ? mcPagesOf(i) : MC.sub === 'data' ? mcData(i) : mcCases(i);
  return `<div class="pnh"><h2>${esc(i.reg)} (${esc(a.type)})${f?.cs ? ' · ' + esc(f.cs) : ''}</h2><button data-a="stGo" data-k="mcc/new/${esc(i.reg)}">New finding</button><button class="x" data-a="stGo" data-k="mcc" aria-label="Close">×</button></div>
<div class="pns"><div><span>Status</span><b class="${c}">${esc(i.label)}</b>${g ? `<small>${g.aog ? `expected back ${mcWhen(g.aog.until)}` : amlLeft(g)}</small>` : i.rev[0] ? `<small>${amlLeft(i.rev[0])}</small>` : ''}</div><div><span>Dispatch</span><b class="${c}">${MC_DISP[i.disp]}</b>${i.hil.length ? `<small>${i.hil.length} hold item${i.hil.length > 1 ? 's' : ''}</small>` : ''}</div><div><span>Current position</span><b>${f?.live ? 'In flight' : esc(f?.arr || '–')}</b>${f?.on ? `<small>since ${mcWhen(f.on)}</small>` : ''}</div><div><span>${f?.live ? 'Live flight' : 'Last flight'}</span><b>${f ? `${esc(f.cs)} ${esc(f.dep || '–')}–${esc(f.arr || '–')}` : '–'}</b>${f?.live ? `<small>${esc(f.ph)}</small>` : f?.on ? `<small>on blocks ${mcWhen(f.on)}</small>` : ''}</div>${mcVaCell(i)}</div>
<nav class="pnt" aria-label="${esc(i.reg)}">${MC_SUB.map(([k, t, n]) => `<button class="${k === MC.sub ? 'on' : ''}" data-a="stGo" data-k="${base}${k && '/' + k}"${k === MC.sub ? ' aria-current="page"' : ''}>${t}${n ? ` (${n(i)})` : ''}</button>`).join('')}</nav>${body}`;
}
function mcCases(i) {
  const l = i.pages.filter(mcCase), o = p => 'HMLN'.indexOf(p.st === 'closed' ? 'N' : mcUrg(p)), r = [...l].sort((a, b) => o(a) - o(b) || b.at - a.at).slice(0, 60);
  return r.length ? mcTab2(['P.', 'Event date', 'Source', 'Message', 'MEL', 'Occurrences (15 days)', 'Cat.', 'AML', 'Workflow'], r.map(p => { const on = p.st !== 'closed', u = on ? mcUrg(p) : 'N'; return mcRow(p, on ? 'iss ' + u : '', [on ? mcPrio(u) : '', mcWhen(p.at) + (p.cs ? `<br><small>${esc(p.cs)}</small>` : ''), p.src === 'mcc' ? 'MCC' : 'Pilot', `<b>${esc(p.text.toUpperCase())}</b><br><small>${esc([p.ata && `ATA ${p.ata} ${CHAPTERS[p.ata] || ''}`, p.eq].filter(Boolean).join(' · '))}</small>`, esc(p.mel || '–'), mcOcc(p, l), esc(p.cat || '–'), `Seq ${amlSeq(p.seq)}`, mcFlow(p)]); })) : mcNone('No fault cases', 'Discrepancies from the AML of this aircraft appear here.');
}
const mcHold = i => i.hil.length ? mcTab2(['P.', 'Hold item', 'MEL', 'Cat.', 'Due', 'Conditions', 'Workflow'], i.hil.map(p => mcRow(p, 'iss ' + mcUrg(p), [mcPrio(mcUrg(p)), `<b>${esc(p.text.toUpperCase())}</b><br><small>Seq ${amlSeq(p.seq)} · ${mcWhen(p.at)}</small>`, esc(p.mel || '–'), esc(p.cat || '–'), esc(amlDueTxt(p)) + (p.ext ? '<br><small>Extended</small>' : ''), `<small>${esc(p.cond || 'None')}</small>`, mcFlow(p)]))) : mcNone('No hold items', 'Items deferred under the MEL appear here.');
function mcShops(i) {
  const now = Date.now(), h = i.pages.filter(p => p.inAt && p.st !== 'shop' && p.st !== 'void').reverse(), run = i.shop.map(p => { const k = p.aog ? Math.max(0, Math.min(1, (now - p.inAt) / Math.max(1, p.aog.until - p.inAt))) : 0; return `<section class="pnb"><b>${p.aog ? `AOG${p.aog.part ? ' · waiting for ' + esc(p.aog.part) : ' · waiting for a spare part'}` : 'AOG · troubleshooting'}</b><div>${esc(mcLines(p))}</div>${p.aog ? `<div class="prg"><i style="width:${(k * 100).toFixed(1)}%"></i></div>` : ''}<small class="mu">AOG since ${mcWhen(p.inAt)}${p.aog ? ` · expected back ${mcWhen(p.aog.until)}` : ''} · ${amlLeft(p)}</small><div class="mcb"><button class="btn p" data-a="stGo" data-k="mcc/p/${esc(p.id)}">Return to service, defer or change the time</button></div></section>`; }).join('');
  return mcVaBox(i) + (run || mcNone('Not AOG', 'Use New finding to report a defect and set this aircraft AOG.')) + (h.length ? mcTab2(['In', 'Out', 'Reason', 'Result'], h.map(p => mcRow(p, '', [mcWhen(p.inAt), p.rel ? mcWhen(p.rel.at) : '–', esc(mcLines(p)), mcFlow(p)]))) : '');
}
const mcPagesOf = i => i.pages.length ? mcTab2(['Seq', 'Date', 'Flight', 'Route', 'Entry', 'Status'], [...i.pages].reverse().slice(0, 100).map(p => mcRow(p, '', [amlSeq(p.seq), mcWhen(p.at), esc(p.cs || (p.src === 'mcc' ? 'MCC' : '–')), p.dep && p.arr ? `${esc(p.dep)}–${esc(p.arr)}` : '–', esc(p.text ? p.text.toUpperCase() : 'NIL'), mcPill(p)]))) : mcNone('No AML pages yet', 'Pages signed for this aircraft appear here.');
function mcData(i) {
  const a = i.a, kg = v => v === '' || v == null ? '' : String(v).replace(/\B(?=(\d{3})+$)/g, ' ') + ' kg', l = [['Airline', AIRLINES[a.airline]?.name || a.airline], ['Type', a.name || a.type], ['Serial number', a.msn], ['Tabulation number', a.tab], ['Engines', a.eng], ['Thrust', a.thr], ['Short field package', sfpText(a)], ['Seats', seatSum(a) ? `${seatSum(a)} (${seatText(a)})` : ''], ['Dry operating weight', kg(a.dow)], ['Max zero fuel weight', kg(a.mzfw)], ['Max take-off weight', kg(a.mtow)], ['Max landing weight', kg(a.mlw)], ['ETOPS', a.etops ? a.etops + ' min' : ''], ['Fuel bias', biasText(a.bias)], ['Status in OCC', a.status]];
  return a.id ? `<div class="pnd">${l.map(([k, v]) => `<div><span>${k}</span><b>${esc(v || '–')}</b></div>`).join('')}</div><div class="pnb"><button class="btn" data-a="stGo" data-k="occ/aircraft/${esc(a.id)}">Open in OCC</button></div>` : (i.va ? `<div class="pnd">${[['Type', `${i.va.t} ${i.va.n}`], ['Seats', i.va.p], ['SELCAL', i.va.s], ['Mode S code', i.va.x]].map(([k, v]) => `<div><span>${k}</span><b>${esc(v || '–')}</b></div>`).join('')}</div>` : '') + mcNone('Not in the OCC database', i.va ? 'These values come from vAMSYS. Add the aircraft in OCC, tab Aircraft Database, for weights and performance.' : 'Add the aircraft in OCC, tab Aircraft Database.');
}

// ---- page frame ----
function mcHead(k, up) {
  const n = MC_NAV.find(x => x[2].some(t => t[0] === k)) || MC_NAV[0];
  return `<header class="mch"><button class="ib back" data-a="stUp" data-k="${up}" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><svg width="26" height="34" viewBox="50 40 162 190" style="align-self:center;flex:none" aria-hidden="true">${SKYMARK}</svg><h1>Maintenance Control Center</h1><nav aria-label="MCC">${MC_NAV.map(x => `<button class="${x === n ? 'on' : ''}" data-a="stGo" data-k="${x[0]}">${x[1]}</button>`).join('')}</nav><span class="stt">${stTime()}</span><button class="ib" data-a="stLight" aria-label="Switch between dark and light" title="Dark or light"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a8 8 0 100 16 8 8 0 000-16z"/><path fill="currentColor" d="M12 4a8 8 0 010 16z"/></svg></button></header><nav class="stb" aria-label="${n[1]}">${n[2].map(([t, l]) => `<button class="${t === k ? 'on' : ''}" data-a="stGo" data-k="mcc${t && '/' + t}"${t === k ? ' aria-current="page"' : ''}>${l}${t === 'review' ? `<span id="mcv">${mcMark(mcBy('review').length)}</span>` : ''}</button>`).join('')}</nav>`;
}
const mcPick = (k, l, o) => `<label>${l}<select data-mf="${k}">${o.map(([v, t]) => `<option value="${esc(v)}"${v === MC.f[k] ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
function mcOps(up) {
  const F = MC.f, all = mcFleet(), u = k => [...new Set(all.map(i => i.a[k]).filter(Boolean))].sort(), any = ['', 'All'];
  if (F.type && !u('type').includes(F.type)) F.type = '';
  return `${mcHead('', up)}${mcLine()}<div class="mcf">${mcPick('type', 'A/C type', [any, ...u('type').map(k => [k, k])])}<label>Aircraft<input data-mf="reg" value="${esc(F.reg)}" placeholder="PK-…" autocomplete="off" spellcheck="false"></label>${mcPick('prio', 'Priority', [any, ...Object.entries(MC_PRIO)])}${mcPick('disp', 'Dispatch', [any, ...Object.entries(MC_DISP)])}${mcPick('mov', 'Flights', [any, ['live', 'In flight only']])}<button class="btn" data-a="mcReset">Reset</button></div>
<div class="stm"><div class="mcr"><b id="mcn"></b><span class="sum" id="mcs"></span><span id="mcu"></span><div class="rt">${mcPick('sort', 'Sort by', [['prio', 'Priority'], ['reg', 'Registration'], ['due', 'Next HIL due'], ['last', 'Last flight']])}${MC.ac ? '' : `<span class="vw">${[['cards', 'Cards'], ['list', 'List']].map(([k, t]) => `<button data-a="mcView" data-k="${k}" aria-pressed="${F.view === k}">${t}</button>`).join('')}</span>`}</div></div><div class="mbd${MC.ac ? ' open' : ''}"><div id="mcb" class="mcs"></div><aside id="mcd" aria-label="Aircraft"${MC.ac ? '' : ' hidden'}></aside></div></div>`;
}
function mcc(path = location.hash.slice(1)) {
  const e = $('#mcc'), t = 'Maintenance Control Center', [, k0 = '', id = '', sub = ''] = path.split('/'); if (!isStaff()) { e.innerHTML = stDeny(t); return; } const k = k0 === 'ac' || !MC_NAV.some(n => n[2].some(x => x[0] === k0)) && !['p', 'new'].includes(k0) ? '' : k0;
  const was = MC.ac, wasB = $('#mcb') && !e.hidden, y = wasB ? (was ? $('#mcb') : $('#mcc .stm')).scrollTop : 0; if (wasB && !was) MC.y = y; MC.id = ''; MC.ac = '';
  if (k0 === 'new') { e.innerHTML = `${mcHead('', MC.back)}<div class="stm"><div class="ttl"><h2>New finding</h2></div>${mcAdd(id)}</div>`; return; }
  if (k0 === 'p' && id) { const p = amlDb().pages.find(x => x.id === id), b = MC.back.split('/')[1] || ''; MC.id = p ? id : ''; MC.st = p?.st; e.innerHTML = `${mcHead(b === 'ac' ? '' : b, MC.back)}<div class="stm">${p ? `<div class="ttl"><h2>AML page</h2><button class="btn" data-a="stGo" data-k="mcc/ac/${esc(p.reg)}">Open ${esc(p.reg)}</button></div>` + mcPage(p) : '<div class="card none"><b>Page not found</b><span>It is not in the AML database.</span></div>'}</div>`; return; }
  MC.back = path || 'mcc'; mcLive(); MC.f.air = H.mcAir ?? 'GIA'; if (k0 === 'ac' && id && !mcOwn({ reg: decodeURIComponent(id).toUpperCase() })) MC.f.air = '';
  if (k === 'serv') { e.innerHTML = `${mcHead(k, 'mcc')}${mcLine()}<div class="stm" id="mcsv"></div>`; svShow(); return; } // mccserv.js
  if (k) { e.innerHTML = `${mcHead(k, 'mcc')}${mcLine()}<div class="stm"><div class="ttl"><h2>${MC_NAV.flatMap(n => n[2]).find(x => x[0] === k)[1]}</h2><button class="btn p" data-a="stGo" data-k="mcc/new">New finding</button></div>${mcList(k)}</div>`; return; }
  if (k0 === 'ac' && id) { MC.ac = decodeURIComponent(id).toUpperCase(); MC.sub = MC_SUB.some(x => x[0] === sub) ? sub : ''; } else MC.back = 'mcc';
  e.innerHTML = mcOps(MC.ac ? 'mcc' : ''); mcBoard(); if (MC.ac) mcVaGo(MC.ac);
  if (!MC.ac) $('#mcc .stm').scrollTop = MC.y; else { const b = $('#mcb'); b.scrollTop = was ? y : 0; const c = $('#mcb .on'); if (c && (c.offsetTop - b.offsetTop < b.scrollTop || c.offsetTop - b.offsetTop + c.offsetHeight > b.scrollTop + b.clientHeight)) b.scrollTop = c.offsetTop - b.offsetTop - 8; }
}
// Live flights and last PIREPs, the same sources as OCC; every 2 minutes at most, only while MCC is open
// ---- vAMSYS follows MCC by itself: the server (amlTick in worker.js) takes an aircraft out of service there while it is AOG. The buttons are for the exception, after a question ----
const VS = { d: {}, busy: '' };
async function mcVaGo(reg, body) {
  if (VS.busy || !body && Date.now() - (VS.d[reg]?.at || 0) < 6e4) return; VS.busy = reg; let s;
  try {
    const key = H.how === 'va' ? await VA.key() : '', r = await fetch('api/aircraft-state' + (body ? '' : '?reg=' + encodeURIComponent(reg)), { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { ...(key ? { Authorization: 'Bearer ' + key } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify({ reg, ...body }) : undefined }), j = await r.json().catch(() => null);
    s = r.ok && typeof j?.out === 'boolean' ? j : { err: j?.error === 'loading' ? 'Loading, try again in a minute' : j?.error === 'unknown' ? 'Not in vAMSYS' : j?.error === 'double' ? 'Registered twice in vAMSYS' : r.status === 403 ? 'Staff sign-in not accepted' : r.status === 502 ? 'No answer from vAMSYS' : 'Not connected yet' };
  } catch (e) { s = { err: 'No connection' }; }
  VS.busy = ''; const old = VS.d[reg]; VS.d[reg] = { ...(body && s.err && old ? old : s), at: Date.now() }; if (body) toast(s.err ? 'Not changed in vAMSYS. ' + s.err : `${reg} is ${s.out ? 'out of service' : 'in service'} in vAMSYS`); mcShown(); if (MC.ac && MC.ac !== reg) mcVaGo(MC.ac);
}
const mcVaDiff = i => { const s = VS.d[i.reg]; return !!s && !s.err && s.out !== !!(i.shop.length || i.va?.k); };
const mcVaCell = i => { const s = VS.d[i.reg]; return `<div><span>vAMSYS</span><b class="${!s || s.err ? '' : s.out ? 'bad' : 'ok'}">${!s ? 'Loading…' : s.err ? '–' : s.out ? 'Out of service' : 'In service'}</b><small>${s?.err ? esc(s.err) : mcVaDiff(i) ? s.write ? 'Different, the server sends it' : 'Different from MCC' : s ? s.out && !i.shop.length ? 'Set in vAMSYS, not by the AML' : 'Same as MCC' : ''}</small></div>`; };
function mcVaBox(i) {
  const s = VS.d[i.reg]; if (!s || s.err) return ''; const want = !!i.shop.length, b = (out, t) => `<button class="btn${out === want && s.out !== want ? ' p' : ''}" data-a="mcVaSet" data-k="${out ? 1 : 0}"${s.write && s.out !== out ? '' : ' disabled'}>${t}</button>`;
  return `<section class="pnb" style="border-bottom:1px solid var(--line)"><b>vAMSYS: ${s.out ? 'out of service, pilots cannot book this aircraft' : 'in service, pilots can book this aircraft'}</b>${s.mcc ? `<div class="mu">${esc(s.mcc)}</div>` : ''}${s.held.map(x => `<div class="mu">${esc(x)}</div>`).join('')}<div class="mcb">${b(true, 'Set AOG in vAMSYS')}${b(false, 'Return to service in vAMSYS')}</div>${s.write ? '<small class="mu">vAMSYS follows the AOG state by itself, normally within a minute.</small>' : '<small class="mu">Changes in vAMSYS are switched off on the server.</small>'}</section>`;
}
async function mcLive() { if (Date.now() - MC.live < 115000) return; MC.live = Date.now(); await Promise.all([omLoad(), acPos(), acSync()]); mcShown(); }
function mcShown() { if (isStaff() && !$('#mcc').hidden) mcBoard(); }
// Runs a decision on the open page. Another staff member or the 24 hours may have been faster, so the state is checked again.
function mcDo(fn, done) {
  const id = MC.id, by = ijvId(); if (!isStaff() || !id) return; let r = 'gone';
  const ok = amlEdit(d => { const p = d.pages.find(x => x.id === id); r = !p || p.st !== MC.st ? 'gone' : fn(d, p, by) || ''; if (!r) { const q = d.pages.find(x => x.id === id); q.dec = { by, at: Date.now() }; } }); if (!ok) return;
  if (r === 'gone') { toast('This page has changed in the meantime'); return mcc(); } if (r) return toast(r);
  const reg = amlDb().pages.find(x => x.id === id)?.reg; if (VS.d[reg]) VS.d[reg].at = 0; toast(`${done} ${reg}: ${amlStatus(reg).t}`); location.hash = MC.back;
}
const mcVal = id => ($('#' + id)?.value || '').trim();
const MCC_ACT = {
  mcGrp: e => { const k = e.dataset.k, y = $('#mcc .stm').scrollTop; if (!MC.grp.delete(k)) MC.grp.add(k); mcc(); $('#mcc .stm').scrollTop = y; [...document.querySelectorAll('#mcc [data-a=mcGrp]')].find(x => x.dataset.k === k)?.focus({ preventScroll: true }); },
  mcAc: e => { location.hash = MC.ac === e.dataset.k ? 'mcc' : 'mcc/ac/' + e.dataset.k; },
  mcView: e => { MC.f.view = e.dataset.k; document.querySelectorAll('[data-a=mcView]').forEach(b => b.setAttribute('aria-pressed', b === e)); mcBoard(); },
  mcDispBy: e => { const k = e.dataset.k; MC.f.disp = MC.f.disp === k ? '' : k; $('[data-mf=disp]').value = MC.f.disp; mcBoard(); $(`[data-a=mcDispBy][data-k=${k}]`)?.focus(); },
  mcVaSet: e => {
    const reg = MC.ac, out = e.dataset.k === '1', i = mcFleet().find(x => x.reg === reg), s = VS.d[reg]; if (!isStaff() || !i || !s || s.err) return; const p = i.aog || i.shop[0];
    if (!confirm(`${out ? `Set ${reg} AOG in vAMSYS? Pilots can no longer book it.` : `Return ${reg} to service in vAMSYS? Pilots can book it again.`}${out === !!i.shop.length ? '' : `\n\nMCC shows this aircraft as: ${i.label}.`}${!out && s.held.length ? `\n\nIt is also held by:\n${s.held.join('\n')}` : ''}`)) return;
    mcVaGo(reg, { out, note: out && p ? `${p.aog ? `AOG until ${amlDay(amlIso(p.aog.until))}` : 'AOG'}: ${mcLines(p)}` : '' });
  },
  mcLine: e => { H.mcAir = MC.f.air = e.dataset.k; MC.f.type = ''; save(); mcc(MC.ac ? 'mcc' : undefined); $(`#mcc [data-a=mcLine][data-k="${H.mcAir}"]`)?.focus(); },
  mcReset: () => { Object.assign(MC.f, { type: '', reg: '', prio: '', disp: '', mov: '', sort: 'prio' }); document.querySelectorAll('[data-mf]').forEach(x => { x.value = MC.f[x.dataset.mf]; }); mcBoard(); },
  mcHil: () => mcDo((d, p, by) => {
    const m = $('#mc-mel') ? melOf(p.type).find(x => x[0] === mcVal('mc-mel')) : null, n = { ...p, ...amlMel(m), ...($('#mc-cat') ? { cat: mcVal('mc-cat') } : {}) };
    if (amlFull(d, n)) return 'This item is already deferred as often as the MEL allows'; Object.assign(p, n); amlHil(p, Date.now(), by, mcVal('mc-note').toUpperCase());
  }, 'Moved to the Hold Item List.'),
  mcShop: () => mcDo((d, p, by) => { amlShop(p, Date.now(), by, (mcVal('mc-note') || mcVal('mc-why')).toUpperCase()); }, 'Aircraft is AOG.'),
  mcAog: () => {
    const n = Number(mcVal('mc-days')); if (!Number.isInteger(n) || n < 1 || n > 60) { toast('Enter 1 to 60 days'); return $('#mc-days').focus(); }
    mcDo((d, p, by) => { amlAog(p, Date.now(), by, n, (mcVal('mc-part') || p.aog?.part || '').toUpperCase()); }, `Aircraft AOG for ${n} day${n > 1 ? 's' : ''}.`);
  },
  mcFix: () => {
    const text = mcVal('mc-fix').toUpperCase(); if (text.length < 4) { $('#mc-er').textContent = 'Describe the action.'; return $('#mc-fix').focus(); }
    mcDo((d, p, by) => { amlFix(d, p.id, { text, parts: { pos: mcVal('mc-pos'), pn: mcVal('mc-pn'), sin: mcVal('mc-in'), sout: mcVal('mc-out'), mh: mcVal('mc-mh').replace(/\D/g, '') } }, by); }, MC.st === 'hil' ? 'Hold item closed.' : 'Discrepancy rectified.');
  },
  mcExt: () => { const why = mcVal('mc-why').toUpperCase(); if (why.length < 4) { toast('Enter the reason first'); return $('#mc-why').focus(); } mcDo((d, p, by) => amlExt(d, p.id, why, by) ? '' : 'This item cannot be extended', 'Hold item extended.'); },
  mcSave: () => {
    if (!isStaff()) return; const reg = mcVal('mc-reg').toUpperCase().replace(/\s/g, '').replace(/^PK(?=\w)/, 'PK-'), text = mcVal('mc-fix'), type = mcType(reg), bad = !type ? 'This aircraft is not in the database.' : text.length < 4 ? 'Describe the finding.' : ''; $('#mc-er').textContent = bad; if (bad) return;
    let id = ''; if (!amlEdit(d => { id = amlAdd(d, { reg, type, src: 'mcc', by: 'MCC', byId: ijvId(), ata: mcVal('mc-ata'), text, ...amlMel(), etops: amlEtops(reg, type) }).id; })) return; location.hash = 'mcc/p/' + id;
  }
};
document.addEventListener('input', ev => { const mf = ev.target.dataset.mf; if (mf) { MC.f[mf] = ev.target.value; return mcBoard(); } if (ev.target.id !== 'mcq') return; MC.q = ev.target.value; const n = ev.target.selectionStart; mcc(); const e = $('#mcq'); e.focus(); e.setSelectionRange(n, n); });
// New pages of pilots in another window, and the running time: only the lists are drawn again, never a page with a form
function mcFresh() { if (!isStaff()) return; if (!$('#mcc').hidden) { mcLive(); if ($('#mcb')) return mcBoard(); if ($('#mcsv')) return svFresh(); if (!MC.id && !/^#mcc\/(new|serv)/.test(location.hash) && document.activeElement?.id !== 'mcq') { const y = $('#mcc .stm')?.scrollTop || 0; mcc(); $('#mcc .stm').scrollTop = y; } } else if ($('#acl') && !$('#occ').hidden) acList(); else if (!$('#home').inert) draw(); }
window.addEventListener('storage', ev => { if (ev.key === AMLKEY) mcFresh(); });
AMLNET.on = isStaff; AMLNET.load = mcFresh; // pages of all pilots from the server (gia/js/amlsync.js)
setInterval(() => { if (!document.hidden) mcFresh(); }, 60000);
