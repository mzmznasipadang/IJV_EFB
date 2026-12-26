// Briefing: dashboard, flight preparation, navigation log, NOTAM, weather, OFP. Also map, charts, flight report and closing (shown on the AML page Log Pages).
'use strict';
const ntCount = f => [f.o.from, f.o.to, ...f.o.altns].reduce((a, p) => a + p.notams.filter(n => !(f.seen || []).includes(p.icao + n.id)).length, 0);
TABS.briefing = f => [['dash', 'Dashboard', 0, 'home'], ['prep', 'Flt Prep', checks(f).filter(c => c[0] === 'bad').length, 'tower'], ['nav', 'In Flight', 0, 'plane'], ['notam', 'NOTAM', ntCount(f), 'folder'], ['wx', 'Weather', 0, 'sun'], ['ofp', 'OFP', 0, 'clip']];
const GROUPS = [['all', 'All'], ['dep', 'Departure'], ['enr', 'Enroute & Alternate'], ['arr', 'Destination']];
Object.assign(DOCS_OF, { prep: [['info', 'Flight Info'], ['load', 'Load & Fuel'], ['accept', 'Flight Acceptance'], ['fms', 'FMS Init'], ['crew', 'Crew List']], nav: [['log', 'Nav Log'], ['etops', 'ETOPS / ETP', f => !!(f && (etpOnly(f) ? etopsOf(f) : f.o.etops || fplEtops(f.o.fpl)))], ['altn', 'Final Alternates']], notam: GROUPS, wx: GROUPS, ofp: [['ofp', 'OFP'], ['fpl', 'ATC FPL'], ['pkg', 'Briefing Package']] });
const FOLDER = { dash, prep: { info: infoDoc, load: loadDoc, accept: acceptDoc, fms: fmsDoc, crew: crewDoc }, nav: { log: navPage, etops: etopsDoc, altn: altnPage }, notam, wx: (f, g) => wxPage(f, g), ofp: { ofp: ofpPage, fpl: f => fplPage(f), pkg: f => bpPage(f) } };
const BARS = '<!--bar-->'; // what stands before it stays on the screen while the pages scroll (OFP tabs)
PAGES.briefing = (f, tab) => {
  if (!f) return needFlight(); const p = FOLDER[tab], d = DOCS_OF[tab] && docsOf(tab), on = d && sub(tab);
  const b = (typeof p === 'function' ? p : p[on])(f, on), n = b.indexOf(BARS), h = (d ? `<div class="wrap docs np" role="tablist" aria-label="Documents">${d.map(([k, t]) => `<button class="btn s${k === on ? ' p' : ''}" role="tab" aria-selected="${k === on}" data-a="tab" data-t="${tab}:${k}">${esc(t)}</button>`).join('')}</div>` : '');
  return n < 0 ? h + b : `<div class="frz np">${h}${b.slice(0, n)}</div>${b.slice(n + BARS.length)}`;
};

const phases = (f, g = 'all') => [['Departure', f.o.from, 'dep'], ['Destination', f.o.to, 'arr'], ...f.o.altns.map((a, i) => ['Alternate ' + (i + 1), a, 'enr'])].filter(x => g === 'all' || x[2] === g);
const flightStat = f => f.closed ? 'Closed' : f.t.in ? 'Arrived' : f.t.on ? 'Landed' : f.t.off ? 'Airborne' : f.t.out ? 'Taxi' : f.sign ? 'Accepted' : 'Planned';
// Worst condition in a METAR or TAF: bad below 500 ft or 1608 m, average up to 3000 ft or 8040 m
function wxState(t) {
  const c = [...t.matchAll(/\b(?:BKN|OVC|VV)(\d{3})/g)].map(m => +m[1] * 100), v = [...t.matchAll(/(?:^|\s)(\d{4})(?:NDV)?(?=\s|$)/g)].map(m => +m[1]), sm = [...t.matchAll(/(?:^|\s)[PM]?(?:(\d+)\s)?(\d+)(?:\/(\d+))?SM\b/g)].map(m => (num(m[1]) + m[2] / (m[3] || 1)) * 1609);
  const ceil = Math.min(99999, ...c), vis = Math.min(9999, ...v, ...sm); return ceil < 500 || vis < 1608 ? 'bad' : ceil <= 3000 || vis <= 8040 ? 'warn' : 'info';
}
function groupTiles(f, g, name) {
  const p = phases(f, g).map(x => x[1]), all = p.flatMap(a => a.notams.map(n => a.icao + n.id)), un = all.filter(i => !(f.seen || []).includes(i)).length, kind = g === 'dep' ? ['metar', 'taf'] : ['taf', 'metar'], k = kind.find(q => p.some(a => a[q])), st = k && p.filter(a => a[k]).map(a => wxState(a[k])), w = st && ['bad', 'warn', 'info'].find(s => st.includes(s));
  return `<div class="nwc"><h3>${esc(name)}</h3><button class="dt" data-a="tab" data-t="notam:${g}" aria-label="NOTAM ${esc(name)}: ${all.length}, not viewed ${un}">${ic('note')}<b>${all.length || '– No data'}</b>${un ? `<span class="pill info">${ic('eye')}${un}</span>` : ''}</button><button class="dt" data-a="tab" data-t="wx:${g}" aria-label="Weather ${esc(name)}">${ic('sun')}${k ? `<span class="pill ${w}">${k.toUpperCase()}</span>` : '<b>– No data</b>'}</button></div>`;
}
const crewRows = f => { const c = crewOf(f); return [['PIC', cptOf(f), 'Captain'], ['FO', c.fo.name, 'First Officer'], ...c.fa.map((x, i) => ['FA-' + (i + 1), x.name, 'FA-' + (i + 1)]), ...dhOf(f).map(x => ['DHC', x.name, 'Deadhead · ' + { CPT: 'Captain', FO: 'First Officer', FA: 'Flight Attendant' }[x.rank]])]; };
// Parking stands below the names of the aerodromes (user, 2026-12-26): flight schedule of Gapura through the own server (api/stand), Indonesian stations only. Today's stand, otherwise that of the day before.
// Looked up once for each imported plan (user); the dashboard only asks again when there was no answer, 2 min later at the earliest
const STANDS = 'AAP AMQ BDJ BDO BIK BKS BMU BPN BTH BTJ BWX CGK DHX DJB DJJ DPS DTB FLZ GNS HLP JOG KJT KNO KOE LBJ LOP MDC MKQ MKW NBX PDG PGK PKU PLM PLW PNK SOC SRG SUB TJQ TKG TNJ UPG YIA'.split(' '), ST = {};
const stKey = (f, k) => `${f.callsign} ${(k === 'dep' ? f.o.from : f.o.to).iata || ''}`, stOf = (f, k) => f.stand?.[k]?.for === stKey(f, k) ? f.stand[k] : null;
async function standLoad(f, again) { // again = the pilot has imported the same plan once more
  const flt = f?.callsign.match(/^GIA0*(\d{1,4})$/)?.[1]; if (!HOME || !flt || f.closed) return; let ch = false;
  for (const k of ['dep', 'arr']) {
    const id = f.id + stKey(f, k) + f.o.gen, a = k === 'dep', ap = (a ? f.o.from : f.o.to).iata, old = stOf(f, k); if (!STANDS.includes(ap) || !again && (old?.gen === f.o.gen || Date.now() - (ST[id] || 0) < 12e4)) continue;
    ST[id] = Date.now();
    try {
      const key = typeof VA !== 'undefined' && VA.linked() ? await VA.key() : '', r = await fetch(`${HOME}api/stand?dir=${a ? 'departure' : 'arrival'}&ap=${ap}&flt=${flt}&via=${((a ? f.o.to : f.o.from).iata || '').toUpperCase()}`, { cache: 'no-store', headers: key ? { Authorization: 'Bearer ' + key } : {} }), j = r.ok ? await r.json() : null;
      if (j && id === f.id + stKey(f, k) + f.o.gen) { f.stand = { ...f.stand, [k]: { s: String(j.stand || old?.s || ''), for: stKey(f, k), gen: f.o.gen } }; save(); ch = true; }
    } catch (x) { /* no answer */ }
  }
  if (ch && page === 'briefing' && $('.rl') && !typing()) render();
}
const standLine = (f, k) => STANDS.includes((k === 'dep' ? f.o.from : f.o.to).iata) ? `<span class="pkst" title="Parking stand"><b>${esc(stOf(f, k)?.s || '–')}</b></span>` : ''; // number only, no word and no date (user)
function dash(f) {
  queueMicrotask(() => standLoad(f));
  const o = f.o, u = fuelOf(f), l = load(f), st = acStatus(f.reg), n = nav(f), T = l.T, c = crewOf(f), stat = flightStat(f), toc = o.wps.find(w => /^\*?TOC\*?$/.test(w.id)), late = Math.round((n.eta + (f.sta - n.pta) - f.sta) / 6e4), hil = amlPages(f.reg, 'hil').length, open = amlPages(f.reg, 'review', 'shop').length;
  const no = f.callsign.replace(/^GIA(?=\d)/, 'GA'), kg = (k, v, s = '') => `<div><span>${k}</span><b class="${s}">${v == null ? '–' : n0(v) + ' kg'}</b></div>`, end = (p, t, ms, cl, x = '', s = '') => `<div class="${cl}"><b>${esc(p.icao)}${p.iata ? '/' + esc(p.iata) : ''}</b><span>${esc(p.name)}</span>${s || gap}<i></i><span>${t}</span><b class="num">${hm(ms)}Z</b>${x}</div>`;
  const sd = standLine(f, 'dep'), sa = standLine(f, 'arr'), gap = sd || sa ? '<span class="pkst"><b>&nbsp;</b></span>' : ''; // keeps the route line straight
  const etops = etpOnly(f) ? etopsOf(f) : o.etops || fplEtops(o.fpl);
  return `<div class="dsh${o.src === 'Estimate' ? '' : ' nn'}">${o.src === 'Estimate' ? '<div class="note" style="margin:0;grid-area:nt">Estimated plan on a direct route without wind. Import a SimBrief plan for the real route, weather and NOTAMs.</div>' : ''}
<div class="dst"><button class="dt sw" data-a="go" data-p="flights" aria-label="Flight Manager">${ic('swap')}</button><div class="dt"><b class="fn">${esc(f.callsign)}${no !== f.callsign ? '/' + esc(no) : ''}</b><div><span>Status</span><b class="${stat === 'Planned' ? '' : 'ok'}">${stat}</b></div><div><span>Acceptance</span><b class="${f.sign ? 'ok' : 'warn'}">${f.sign ? 'Signed' : 'Open'}</b></div><div><span>PFR</span><b class="${f.closed ? 'ok' : f.t.in ? 'warn' : ''}"><button data-a="go" data-p="techlog" data-t="log" aria-label="Flight report: open Log Pages" style="background:none;border:0;padding:0;min-height:0;font:inherit;color:inherit;text-decoration:underline;cursor:pointer">${f.closed ? 'Sent' : 'Open'}</button></b></div></div></div>
<div class="drt"><button class="rt" data-a="tab" data-t="nav:log" aria-label="Open the Nav Log"><div class="rl">${end(o.from, 'STD', f.std, 'a', '', sd)}${end(o.to, 'STA', f.sta, 'z', n.started && !f.t.in && late ? `<em>${late < 0 ? '-' : '+'}${dur(Math.abs(late) * 60)}</em>` : '', sa)}<div class="al">${o.altns.slice(0, 2).map((a, i) => `<b>${esc(a.icao)}</b><span>${i ? 'Secondary' : 'Primary'} ALTN</span>${i ? '' : gap + '<i></i>'}`).join('') || '<b>–</b><span>No ALTN</span>' + gap + '<i></i>'}</div></div><div class="tm"><span>Estimated Block Time <b>${dur((f.sta - f.std) / 1000)}</b></span><span>Flight Time <b>${dur(o.ete)}</b></span><span>Time To Alternate <b>+${dur(o.ft.altn)}</b></span></div></button><div class="qa">${etops ? '<button data-a="tab" data-t="nav:etops">' + (etpOnly(f) ? 'ETP' : 'ETOPS') + '</button>' : ''}<button data-a="tab" data-t="nav:altn">All Alternates (${o.altns.length})</button></div></div>
<button class="dt dlf" data-a="tab" data-t="prep:load" aria-label="Open Load and Fuel">${kg('T/O Gross Wt', l.tow, l.tow > T.mtow ? 'bad' : 'ok')}${kg('Block Fuel', u.block, 'info')}${kg('Fuel at TOC', toc && toc.rem ? toc.rem + picExtra(f) : null)}${kg('Min Diversion Fuel', u.min)}${kg('Landing Wt', l.law, l.law > T.mlw ? 'bad' : 'ok')}${kg('Min Fuel for T/O', u.req, 'ok')}${kg('Plan Landing Fuel', u.land, 'ok')}${kg('MDF Margin', u.land - u.min, u.land < u.min ? 'bad' : '')}</button>
<div class="dnw">${groupTiles(f, 'dep', 'Departure')}${groupTiles(f, 'enr', 'Enroute & Alternate')}${groupTiles(f, 'arr', 'Destination')}</div>
<div class="dsd"><button class="dt" data-a="tab" data-t="prep:info"><b>Flight Plan ${esc(o.rid ? o.rid.slice(-5) : o.src)}</b><span>${o.src !== 'Estimate' ? 'EDNO ' + esc(p2(num(o.release) || 1)) + ' · ' : ''}${dmy(o.gen)} ${hm(o.gen)}Z</span><p>${esc(c.dx.name.toUpperCase())} / ${esc(c.dx.id)}</p></button>
<button class="dt cw" data-a="tab" data-t="prep:crew"><b>Crew</b><span${dhOf(f).length ? ' style="white-space:nowrap;letter-spacing:-.2px"' : ''}>${dhOf(f).length ? 'Deck' : 'Flight Deck'} <u>2</u> | Cabin <u>${c.fa.length}</u>${dhOf(f).length ? ` | DHC <u>${dhOf(f).length}</u>` : ''}</span><div class="cl">${crewRows(f).map(r => `<div>${ic('user')}<p>${esc((r[1] || '–').toUpperCase())}<span>${r[2]}</span></p></div>`).join('')}</div></button>
<div class="dac"><div class="dt"><button class="aci" data-a="tab" data-t="prep:info"><b>Aircraft Status</b><p class="rg">${esc(f.reg)}</p><p>${esc(T.name)}${T.eng ? ' ' + esc(T.eng) : ''}</p></button><div class="ovs"><button class="ov${amlPages(f.reg, 'hil').some(amlOver) ? ' bad' : hil ? ' on' : ''}" data-a="go" data-p="techlog" data-t="overview" aria-label="MEL items: ${hil}">MEL (${hil})</button>${open ? `<button class="ov bad" data-a="go" data-p="techlog" data-t="overview" aria-label="Open discrepancies: ${open}">OPEN (${open})</button>` : ''}</div>${st.k === 'bad' ? `<p class="bad" style="margin:0">${st.t}</p>` : ''}</div><div class="qb"><button class="dt" data-a="tab" data-t="prep:fms">FMS INIT</button><button class="dt" data-a="tab" data-t="prep:accept">ACCEPT FLIGHT</button></div></div></div></div>`;
}
const rowsT = l => l.map(x => `<div class="chk"><span class="mu" style="width:150px;flex:none">${x[0]}</span><span style="word-break:break-word">${esc(x[1])}</span></div>`).join('');
function infoDoc(f) {
  const o = f.o, c = crewOf(f), T = typeOf(f), ap = p => `${p.icao}${p.iata ? '/' + p.iata : ''} ${p.name}`;
  return `<div class="wrap"><div class="grid"><div class="card"><h2>Flight plan reference</h2>${rowsT([['Flight plan', o.rid ? o.rid.slice(-5) : o.src], ['Edition (EDNO)', o.release], ['Computed', `${dmy(o.gen)} ${hm(o.gen)} UTC`], ['Dispatcher', `${c.dx.name} / ${c.dx.id}`], ['AIRAC', o.airac || '–']])}</div>
<div class="card"><h2>Flight information</h2>${rowsT([['Flight', f.callsign], ['Departure', ap(o.from)], ['Destination', ap(o.to)], ['Alternates', o.altns.map(a => a.icao).join(', ') || '–'], ['STD / STA', `${dmy(f.std)} ${hm(f.std)} / ${hm(f.sta)} UTC`], ['Block / flight time', `${dur((f.sta - f.std) / 1000)} / ${dur(o.ete)}`]])}</div>
<div class="card"><h2>Aircraft information</h2>${rowsT([['Registration', f.reg], ['Type', `${f.type} · ${T.name}`], ['Engines', T.eng || '–'], ['Status', acStatus(f.reg).t]])}</div>
<div class="card"><h2>Route information</h2>${rowsT([['Route', o.route], ['INIT FL', 'FL' + z(o.fl, 3)], ['FL STEPS', flSteps(o).map(s => `${s[0]}/FL${z(s[1], 3)}`).join(' ') || 'None'], ['Cost index', o.ci || '–'], ['Distance', `${n0(o.dist)} NM, great circle ${n0(o.gc)} NM`], ['Average wind', `${o.wc >= 0 ? '+' : ''}${Math.round(o.wc)} kt`], ['Remarks', o.rmk || '–']])}</div></div></div>`;
}
function crewDoc(f) {
  crewOf(f); const ro = f.closed ? 'disabled' : '', inp = (p, l, ph = '', v = getP(p)) => `<input aria-label="Name ${l}" data-b="${p}" value="${esc(v ?? '')}" placeholder="${esc(ph)}" ${ro}>`, head = '<tr><th style="width:90px">Position</th><th>Name</th><th style="width:70px">Rank</th><th style="width:100px">Employee#</th></tr>', tr = (p, n, r, id, c = '') => `<tr class="${c}"><td>${p}</td><td>${n}</td><td>${r}</td><td class="num">${esc(id)}</td></tr>`, c = f.crew;
  return `<div class="wrap"><div class="card"><h2>Cockpit crew</h2><div class="tw"><table>${head}${tr('PIC', inp('f.cpt', 'Captain', 'Captain', cptOf(f)), 'CPT', S.set.id || c.cp.id, 'ok')}${tr('SIC', inp('f.crew.fo.name', 'First Officer'), 'FO', c.fo.id)}</table></div></div>
<div class="card"><h2>Cabin crew</h2><div class="tw"><table>${head}${c.fa.map((x, i) => tr('FA-' + (i + 1), inp(`f.crew.fa.${i}.name`, 'FA-' + (i + 1)), 'FA', x.id)).join('')}</table></div></div>
${dhOf(f).length ? `<div class="card"><h2>Deadhead crew (DHC)</h2><div class="tw"><table>${head}${dhOf(f).map(x => tr('DHC', esc(x.name), x.rank, x.id)).join('')}</table></div><p class="sm mu" style="margin:10px 0 0">Colleagues who travel in passenger seats. They are included in the number of passengers and have no duty on this flight.</p></div>` : ''}<div class="card"><div class="row sb"><p class="sm mu" style="margin:0;flex:1;min-width:220px">The Captain is the name in your SimBrief plan. All other names and numbers are generated for simulation. ${c.fa.length} flight attendants is the minimum for this type (OM Part A 5.4).</p><button class="btn" data-a="newCrew" ${ro}>Generate new names</button></div></div></div>`;
}
function etopsDoc(f) {
  const e = etopsOf(f), o = { ...f.o, etops: e || f.o.etops }, only = etpOnly(f), min = only ? '' : e?.rule || fplEtops(o.fpl);
  if (!e) return `<div class="wrap"><div class="card empty"><h2>${min ? `ETOPS ${esc(min)} minutes` : 'No ETOPS data in this plan'}</h2><p>${o.etops === undefined ? 'Import the plan from SimBrief again to read entry, exit and equal time points.' : 'This flight was not planned as an ETOPS flight, or SimBrief gave no points.'}</p></div></div>`;
  const pts = [...etopsPoints(o).map(([n, p]) => [n === '-E.ENT' ? 'Entry' : 'Exit', p, p.icao]), ...e.etp.map((p, i) => ['ETP' + (i + 1), p, p.apt.map(a => a.icao).join(' / '), p])].sort((a, b) => a[1].time - b[1].time);
  return `<div class="wrap"><div class="card"><div class="tiles">${only ? tile('ETOPS flight', 'No') : tile('ETOPS diversion time', (min || '–') + ' min') + tile('Enroute alternates', e.alts.length)}${tile('Equal time points', e.etp.length)}</div></div><div class="card"><h2>Points</h2><div class="tw"><table><tr><th>Point</th><th>Position</th><th>Aerodromes</th><th class="r">Elapsed</th><th class="r">ETA</th><th class="r">Fuel needed</th><th class="r">Fuel on board</th><th class="r">Margin</th></tr>${pts.map(([n, p, a, q]) => `<tr><td class="b">${n}</td><td>${pos(p.lat, p.lon)}</td><td>${esc(a)}</td><td class="r">${dur(p.time)}</td><td class="r">${hm((f.t.off || f.std + o.taxi * 1000) + p.time * 1000)}</td><td class="r">${q ? n0(q.need) : ''}</td><td class="r">${q ? n0(q.fob) : ''}</td><td class="r ${q && q.fob < q.need ? 'bad' : 'ok'}">${q ? n0(q.fob - q.need) : ''}</td></tr>`).join('')}</table></div></div>${only ? '' : `<div class="card"><h2>Suitable aerodromes</h2>${e.alts.map(a => `<div class="chk"><b style="width:70px">${esc(a.icao)}</b><span>Valid ${a.from} to ${a.to} UTC</span></div>`).join('') || '<p class="mu">None listed</p>'}</div>`}</div>`;
}
const acRow = f => { const a = acFind(f.reg); return a?.type === f.type ? [] : [['warn', 'Aircraft database', a ? `${f.reg} is a ${a.type} in the database of OCC, the flight plan says ${f.type}.` : acDb().length ? `${f.reg} is not in the database of OCC. Standard values of the type are used.` : `Not loaded${ACC.err ? ': ' + ACC.err : ''}. Standard values of the type are used.`, 'briefing', 'prep:info']]; };
function checks(f) {
  const l = load(f), st = acStatus(f.reg), u = unread().filter(d => d.crit), o = f.o, over = [['ZFW', l.zfw, l.T.mzfw], ['TOW', l.tow, l.T.mtow], ['LAW', l.law, l.T.mlw]].filter(x => x[1] > x[2]);
  return [
    [st.k, 'Aircraft status', st.t, 'techlog', 'overview'], ...hilRow(f), ...swapRow(f), ...acRow(f),
    [u.length ? 'warn' : 'ok', 'Critical documents', u.length ? u.length + ' unread. Read them before the flight.' : 'All read', 'library'],
    [over.length ? 'bad' : 'ok', 'Weight limits', over.length ? over.map(x => x[0] + ' above maximum').join(', ') : 'Within limits', 'loadsheet'],
    ...(num(f.fuel.req) ? [[fuelOf(f).block < planFuel(o).req + o.f.taxi - 1 ? 'bad' : 'ok', 'Block fuel requested by PIC', fuelOf(f).block < planFuel(o).req + o.f.taxi - 1 ? `Below the required ${n0(planFuel(o).req + o.f.taxi)} kg (REQ plus taxi)` : n0(fuelOf(f).block) + ' kg', 'briefing', 'prep:load']] : []),
    [Math.abs(l.zfw - o.wt.zfw) > l.T.zfwTol ? 'warn' : 'ok', 'ZFW compared with OFP', `${l.zfw >= o.wt.zfw ? '+' : ''}${n0(l.zfw - o.wt.zfw)} kg${Math.abs(l.zfw - o.wt.zfw) > l.T.zfwTol ? '. A new OFP is needed.' : ''}`, 'loadsheet'],
    [f.ls.sign ? 'ok' : 'warn', 'Load sheet', f.ls.sign ? 'Signed' : 'Not signed', 'loadsheet'],
    [f.to.v1 && f.to.vr && f.to.v2 ? 'ok' : 'warn', 'Take-off data', f.to.v1 && f.to.vr && f.to.v2 ? `V1 ${f.to.v1}, VR ${f.to.vr}, V2 ${f.to.v2}` : 'Speeds not entered', 'takeoff'],
    [o.from.metar && o.to.metar ? 'ok' : 'warn', 'Weather', o.from.metar && o.to.metar ? 'In the briefing' : o.from.taf && o.to.taf ? 'TAF only. Get the latest METAR on the Weather page.' : 'Not in this plan. Check it separately.', 'briefing', 'wx'],
    [o.altns.length ? 'ok' : 'bad', 'Destination alternate', o.altns.length ? o.altns.map(a => a.icao).join(', ') : 'None planned', 'briefing', 'nav:altn']
  ];
}
function loadDoc(f) {
  const o = f.o, u = fuelOf(f), p = planFuel(o), l = load(f), t = o.ft, lock = f.closed ? 'disabled' : '', diff = Math.round(picExtra(f));
  const fr = (n, v, s, tot) => `<tr class="${tot ? 'tot' : ''}"><td>${n}</td><td class="r">${n0(v)}</td><td class="r">${s == null ? '' : dur(s)}</td></tr>`;
  const wr = (n, p, r, m) => `<tr><td>${n}</td><td class="r">${n0(p)}</td><td class="r ${r > m ? 'bad' : ''}">${n0(r)}</td><td class="r">${n0(m)}</td><td class="r ${m - r < 0 ? 'bad' : ''}">${n0(m - r)}</td></tr>`;
  return `<div class="wrap"><div class="card"><h2>Fuel (kg)</h2><table><tr><th>OFP line</th><th class="r">Fuel</th><th class="r">Time</th></tr>${fr('Trip', u.trip, o.ete)}${fr('Contingency', u.cont, t.cont)}${fr('Final reserve', u.res, t.res)}${fr('Alternate ' + esc(o.altns[0]?.icao || ''), u.altn, t.altn)}${fr('Extra holding', u.hold, t.hold)}${fr('Additional', u.add, t.add)}${fr('REQ', u.req, null, 1)}${u.tank ? fr('Tankering', u.tank, t.tank) : ''}${fr('Discretionary', p.dsc, t.disc === undefined ? p.dsc / l.T.ff * 3600 : t.disc)}${fr('TKOF', p.tkof, null, 1)}${fr('Taxi', u.taxi, o.taxi)}${fr('BLOCK, planned', p.block, null, 1)}${diff ? fr('Difference requested by PIC', diff, null) + fr('BLOCK, requested by PIC', u.block, null, 1) : ''}</table><div class="form" style="margin-top:12px">${bind('Block fuel requested by PIC (kg, total)', 'f.fuel.req', `inputmode="numeric" placeholder="${Math.round(p.block)}" ` + (f.sign ? 'disabled' : lock))}${bind('Reason', 'f.fuel.why', f.sign ? 'disabled' : lock)}</div>${diff && !f.fuel.why ? '<p class="warn sm">Give a reason for the requested block fuel.</p>' : ''}${l.T.maxFuel && u.block > l.T.maxFuel ? '<p class="bad sm">Block fuel is above tank capacity.</p>' : ''}</div>
<div class="card"><h2>Weights (kg)</h2><div class="tw"><table><tr><th></th><th class="r">OFP</th><th class="r">Revised</th><th class="r">Maximum</th><th class="r">Margin</th></tr>${wr('Zero fuel weight', o.wt.zfw, l.zfw, l.T.mzfw)}${wr('Take-off weight', o.wt.tow, l.tow, l.T.mtow)}${wr('Landing weight', o.wt.lw, l.law, l.T.mlw)}</table></div></div>
<div class="row"><button class="btn" data-a="go" data-p="loadsheet">Open Loadsheet</button></div></div>`;
}
function acceptDoc(f) {
  const c = checks(f), bad = c.some(x => x[0] === 'bad'), diff = Math.round(picExtra(f));
  return `<div class="wrap"><div class="grid"><div class="card"><h2>Checks before acceptance</h2>${c.map(x => `<div class="chk"><i class="dot ${x[0]}"></i><div style="flex:1"><div>${x[1]}</div><div class="sm mu">${esc(x[2])}</div></div><button class="btn s" data-a="go" data-p="${x[3]}"${x[4] ? ` data-t="${x[4]}"` : ''}>Open</button></div>`).join('')}</div>
<div class="card"><h2>Flight acceptance</h2>${f.sign ? `<p class="ok">Signed by ${esc(f.sign.name)}, ${dmy(f.sign.at)} ${hm(f.sign.at)} UTC</p>${f.t.out || f.closed ? '' : '<button class="btn" data-a="unsign">Withdraw signature</button>'}` : `<p class="sm mu">By signing, the PIC confirms the review of weather, NOTAMs, fuel, weights and aircraft status (OM Part A 9.8).</p>${bad ? '<p class="bad sm">Red items must be solved first.</p>' : ''}<button class="btn p" data-a="sign" ${bad || f.closed || (diff && !f.fuel.why) ? 'disabled' : ''}>Accept and sign</button>`}</div></div></div>`;
}
function fmsDoc(f) {
  const o = f.o, u = fuelOf(f), l = load(f);
  return `<div class="wrap"><div class="card"><h2>FMS initialisation</h2><div class="tiles">${tile('Cost index', esc(o.ci || '–'))}${tile('Cruise level', 'FL' + z(o.fl, 3))}${tile('ZFW (t)', (l.zfw / 1000).toFixed(1))}${tile('Reserves (t)', (u.min / 1000).toFixed(1))}${tile('Block fuel (t)', (u.block / 1000).toFixed(1))}${tile('Departure runway', esc(f.to.rwy || o.from.rwy || '–'))}${tile('Arrival runway', esc(f.ld.rwy || o.to.rwy || '–'))}${tile('CG (%MAC)', esc(cgOf(f) || '–'))}</div><p class="sm mu" style="margin:10px 0 0">${esc(o.route)}</p></div></div>`;
}
act.sign = () => { const f = F(); dialog('Sign the Dispatch Release', field('Name of the PIC', 'n', cptOf(f)) + '<p id="sg" class="bad sm"></p>', [['Cancel'], ['Sign', 'p', v => { if (!v.n) { $('#sg').textContent = 'Enter your name.'; return false; } f.cpt = v.n; f.sign = { name: v.n, at: Date.now() }; }]]); };
act.unsign = () => { F().sign = null; save(); render(); };

// ---- navigation log ----
function fuelBar(f) {
  const n = nav(f), u = fuelOf(f), top = Math.max(u.tkof, 1), last = n.last >= 0 ? n.rows[n.last].efob : u.tkof, tx = { ok: 'Normal: alternate and final reserve covered', warn: 'Below alternate plus final reserve. Look for a closer alternate.', bad: 'Below final reserve. MAYDAY FUEL (OM Part A 13.6.2)' }[n.state];
  $('#bottom').innerHTML = `<div class="num"><span class="mu sm">Fuel now</span> <b>${n0(last)}</b></div><div class="num"><span class="mu sm">At ${esc(f.o.to.icao)}</span> <b class="${n.state}">${n0(n.dest)}</b></div><div class="fb" role="img" aria-label="Fuel at destination ${n0(n.dest)} kg"><i style="width:${Math.max(0, Math.min(100, n.dest / top * 100))}%;background:var(--${n.state})"></i><u style="left:${u.res / top * 100}%" title="Final reserve"></u><u style="left:${u.min / top * 100}%" title="Alternate plus final reserve"></u></div><div class="sm ${n.state}">${tx}</div>`;
}
function navPage(f) {
  const o = f.o, n = nav(f), next = o.wps.findIndex((_, i) => !f.log[i]?.ata && i > n.last), U1 = U.wp ?? -1, ro = f.closed ? 'disabled' : '';
  setTimeout(() => page === 'briefing' && U.mtab.briefing === 'nav' && sub('nav') === 'log' && fuelBar(f));
  const tm = (k, t) => `<div><label class="f">${t}<input data-c="oooi" data-k="${k}" value="${f.t[k] ? hm(f.t[k]) : ''}" placeholder="HHMM" inputmode="numeric" ${ro}></label><button class="btn" data-a="now" data-k="${k}" aria-label="${t}: now" ${ro}>Now</button></div>`;
  return `<div class="wrap"><div class="card"><div class="oog">${tm('out', 'Off blocks')}${tm('off', 'Airborne')}${tm('on', 'Landing')}${tm('in', 'On blocks')}</div></div>
<div class="leg num">${esc(o.from.icao)} · take-off fuel ${n0(fuelOf(f).tkof)} kg</div>
${o.wps.map((w, i) => { const l = f.log[i] || {}, r = n.rows[i], d = l.afob !== undefined && l.afob !== '' ? Math.round(num(l.afob) - r.pfob) : null, big = d != null && Math.abs(d) > r.pfob * 0.05; return `<div class="leg num">${esc(w.awy || 'DCT')} · ${Math.round(w.dist)} NM · ${z(w.mt, 3)}° · ${dur(w.tleg)}</div><div class="wp${l.ata ? ' done' : ''}${i === next ? ' next' : ''}"><div><b>${esc(w.id)}</b><span>FL${z(w.fl, 3)}</span></div><div><span>ETA</span><div class="num">${hm(r.pta)}</div></div><div><span>RETA</span><b class="num">${hm(r.eta)}</b></div><div><span>ATA</span><input aria-label="ATA ${esc(w.id)}" data-c="ata" data-i="${i}" value="${l.ata ? hm(l.ata) : ''}" placeholder="HHMM" inputmode="numeric" ${ro}></div><div><span>CTIME</span><div class="num">${dur(w.ttot)}</div></div><div><span>EFOB</span><b class="num">${n0(r.pfob)}</b>${d ? ` <small class="num ${big && d < 0 ? 'warn' : 'mu'}" title="Actual minus planned fuel">${d > 0 ? '+' : '−'}${n0(Math.abs(d))}</small>` : ''}</div><div><span>AFOB</span><input aria-label="AFOB ${esc(w.id)}" data-b="f.log.${i}.afob" value="${esc(l.afob ?? '')}" inputmode="numeric" ${ro}></div><div><span>AFL</span><input aria-label="AFL ${esc(w.id)}" data-b="f.log.${i}.fl" value="${esc(l.fl ?? '')}" inputmode="numeric" ${ro}></div><button class="ib" data-a="wpx" data-i="${i}" aria-label="Details ${esc(w.id)}" aria-expanded="${U1 === i}">${U1 === i ? '▴' : '▾'}</button>${big ? `<div class="ex ${d < 0 ? 'warn' : 'mu'} sm">Fuel ${d > 0 ? '+' : ''}${n0(d)} kg compared with the plan (more than 5%).${d < 0 ? ' Check for a leak and note the cause.' : ''}</div>` : ''}${U1 === i ? `<div class="ex sm num">${n.df && i > n.last ? `Revised fuel ${n0(r.efob)} kg · ` : ''}Wind ${w.ws ? z(w.wd, 3) + '/' + Math.round(w.ws) : '–'} · OAT ${Math.round(w.oat)} °C · TAS ${w.tas} · GS ${w.gs} · Grid MORA ${w.mora ? n0(w.mora) + ' ft' : '–'} · ${pos(w.lat, w.lon)}<div class="row" style="margin-top:8px"><button class="btn s" data-a="ataNow" data-i="${i}" ${ro}>ATA now</button></div><label class="f" style="margin-top:8px">Note<input data-b="f.log.${i}.note" value="${esc(l.note ?? '')}" ${ro}></label></div>` : ''}</div>`; }).join('')}
<div class="card" style="margin-top:14px"><div class="row sb"><h2>RVSM altimeter checks</h2><button class="btn s" data-a="rvsm" ${ro}>Add check</button></div>${f.rvsm.length ? `<div class="tw"><table><tr><th>UTC</th><th>FL</th><th class="r">Captain</th><th class="r">First Officer</th><th class="r">Standby</th><th class="r">Difference</th></tr>${f.rvsm.map(r => { const d = Math.abs(num(r.l) - num(r.r)); return `<tr><td>${hm(r.at)}</td><td>${esc(r.fl)}</td><td class="r">${n0(r.l)}</td><td class="r">${n0(r.r)}</td><td class="r">${n0(r.s)}</td><td class="r ${d > 200 ? 'bad' : 'ok'}">${d} ft</td></tr>`; }).join('')}</table></div>` : '<p class="mu sm">Before entry and every hour. Primary altimeters agree within 200 ft.</p>'}</div></div>`;
}
act.wpx = e => { const i = +e.dataset.i; U.wp = U.wp === i ? -1 : i; render(); };
act.ata = e => { const f = F(), i = +e.dataset.i, l = f.log[i] ??= {}; if (!e.value.trim()) delete l.ata; else { const t = parseHM(e.value, nav(f).rows[i].eta); if (!t) toast('Enter the time as HHMM'); else l.ata = t; } save(); setTimeout(render); };
act.ataNow = e => { (F().log[+e.dataset.i] ??= {}).ata = Date.now(); save(); render(); };
const amlShut = f => { if (f.aml?.sign) toast('The AML is signed. Withdraw the signature to change the times.'); return !!f.aml?.sign; };
const oooiRef = (f, k) => { const t = f.t, o = f.o, ft = (o.wps[o.wps.length - 1]?.ttot || o.ft || 3600) * 1000, off = t.off || (t.out || f.std) + (o.taxi || 600) * 1000; return { out: f.std, off, on: off + ft, in: (t.on || off + ft) + 3e5 }[k]; };
act.oooi = e => {
  if (amlShut(F())) return render(); const f = F(), ks = ['out', 'off', 'on', 'in'], k = e.dataset.k, i = ks.indexOf(k); if (!e.value.trim()) f.t[k] = 0; else { f.t[k] = 0; const t = parseHM(e.value, oooiRef(f, k)); if (!t) toast('Enter the time as HHMM'); else f.t[k] = t; }
  for (const n of ks.slice(i + 1)) if (f.t[n]) { const h = hm(f.t[n]); f.t[n] = 0; f.t[n] = parseHM(h, oooiRef(f, n)); } save(); setTimeout(render); // the later times are on the right day again
};
act.now = e => { if (amlShut(F())) return; F().t[e.dataset.k] = Math.floor(Date.now() / 6e4) * 6e4; save(); render(); };
act.rvsm = () => { const f = F(); dialog('RVSM altimeter check', `<div class="form">${field('Flight level', 'fl', f.o.fl)}${field('Captain (ft)', 'l', '', 'inputmode="numeric"')}${field('First Officer (ft)', 'r', '', 'inputmode="numeric"')}${field('Standby (ft)', 's', '', 'inputmode="numeric"')}</div><p id="rv" class="bad sm"></p>`, [['Cancel'], ['Save', 'p', v => { if (!num(v.l) || !num(v.r)) { $('#rv').textContent = 'Enter both primary altimeters.'; return false; } f.rvsm.push({ ...v, at: Date.now() }); }]]); };

function notam(f, g) {
  const seen = f.seen || [], q = (U.nq || '').toLowerCase();
  return `<div class="wrap"><div class="card"><input data-b="u.nq" value="${esc(U.nq || '')}" placeholder="Filter, for example RWY or ILS" aria-label="Filter NOTAMs"></div>${[...phases(f, g), ...g === 'dep' || g === 'arr' ? [] : Object.entries(f.o.pk?.firs || {}).map(([k, v]) => ['FIR', { icao: k, notams: v.filter(n => bpValid(n, f.std - 36e5, f.sta + 72e5)) }])].map(([k, p]) => { const l = p.notams.filter(n => !q || (n.id + n.text).toLowerCase().includes(q)); return `<div class="card"><h2>${esc(p.icao)} <span class="mu">${k}</span></h2>${l.length ? l.map(n => { const id = p.icao + n.id, imp = /(RWY|RUNWAY|ILS|AD |AERODROME).{0,60}(CLSD|CLOSED|U\/S|UNSERVICEABLE|NOT AVBL)/i.test(n.text), on = seen.includes(id); return `<div class="chk" style="align-items:flex-start${on ? ';opacity:.65' : ''}"><i class="dot ${imp ? 'bad' : ''}" style="margin-top:6px" title="${imp ? 'Runway, aid or aerodrome not available' : ''}"></i><div style="flex:1;white-space:pre-wrap" class="sm"><b>${esc(n.id)}</b>\n${esc(n.text)}</div><button class="btn s" data-a="seen" data-id="${esc(id)}">${on ? 'Viewed ✓' : 'Mark viewed'}</button></div>`; }).join('') : `<p class="mu">${p.notams.length ? 'No match' : 'No NOTAMs in this plan. Check them before departure.'}</p>`}</div>`; }).join('')}</div>`;
}
act.seen = e => { const f = F(), s = f.seen ??= [], i = s.indexOf(e.dataset.id); i < 0 ? s.push(e.dataset.id) : s.splice(i, 1); save(); render(); };
function ofpPage(f) {
  const gap = !etpOnly(f) && f.o.etops === undefined && !(FLEET[f.type]?.etops <= 60) && !fplEtops(f.o.fpl), why = f.o.src === 'SimBrief' ? 'This plan was imported before the EFB read ETOPS data. Import it from SimBrief again to fill in the ETOPS lines.' : 'This is an estimated plan without ETOPS data. Import the SimBrief plan to fill in the ETOPS lines.';
  return `${zmBar()}<div class="wrap np bpb"><div class="row"><button class="btn s p" data-a="ofpPrint" title="Print or save as PDF">PDF</button></div></div>${BARS}${gap ? `<div class="note np">${why}</div>` : ''}${ofpHTML(f)}`; }
function altnPage(f) {
  const u = fuelOf(f), n = nav(f), T = typeOf(f);
  return `<div class="wrap"><div class="card"><h2>Planned alternates</h2>${f.o.altns.length ? `<div class="tw"><table><tr><th>Aerodrome</th><th>Category</th><th class="r">Distance</th><th class="r">Time</th><th class="r">Fuel</th><th class="r">Expected on landing</th></tr>${f.o.altns.map(a => { const x = n.dest - a.burn; return `<tr><td><b>${esc(a.icao)}</b> ${esc(a.name)}</td><td>${APCAT[a.icao] || '–'}</td><td class="r">${n0(a.dist)} NM</td><td class="r">${dur(a.time)}</td><td class="r">${n0(a.burn)}</td><td class="r ${x < u.res ? 'bad' : 'ok'}">${n0(x)}</td></tr>`; }).join('')}</table></div>` : '<p class="mu">No alternate in this plan.</p>'}<p class="mu sm">Expected on landing uses the present fuel state. Final reserve is ${n0(u.res)} kg.</p></div></div>`;
}

// ---- terminal charts (second tab of the map page, see map.js) ----
// Navigraph sign-in does not work inside a frame (its cookies are refused there), so charts open in one window beside the EFB that is used again each time.
const NVG = 'https://charts.navigraph.com/'; let nvgWin = null;
act.nvg = () => {
  if (nvgWin && !nvgWin.closed) return nvgWin.focus();
  const s = window.screen, w = Math.round(s.availWidth / 2);
  nvgWin = window.open(NVG, 'vgia-navigraph', `popup,width=${w},height=${s.availHeight},left=${(s.availLeft || 0) + s.availWidth - w},top=${s.availTop || 0}`);
  if (!nvgWin) toast('The browser blocked the window. Allow pop-ups for the EFB.');
};
const chartsPage = f => `<div class="wrap"><div class="card"><h2>Terminal charts</h2><p>Charts open in one Navigraph window beside the EFB, with your own subscription. The same window is used again each time.</p><button class="btn p" data-a="nvg">Open Navigraph Charts</button>${f ? `<h3 style="margin-top:18px">Charts for this flight</h3>${phases(f).map(([k, p]) => `<div class="chk"><b style="width:60px">${esc(p.icao)}</b><span style="flex:1">${esc(p.name)} <span class="mu">${k}</span></span>${APCAT[p.icao] ? `<span class="pill">Cat ${APCAT[p.icao]}</span>` : ''}<button class="btn s" data-a="docFind" data-id="OM-C" data-q="${esc((AP[p.icao]?.city || p.name).split(/[ /-]/)[0])}">OM-C</button></div>`).join('')}` : ''}</div></div>`;

// ---- flight report and closing: part of Log Pages of the AML, see amlLog in techlog.js ----
function repCards(f) {
  const ro = f.closed ? 'disabled' : '', used = num(f.fuel.out) - num(f.fuel.in);
  return `<div class="card"><h2>Flight report: fuel and landing</h2><div class="form">${bind('Fuel off blocks (kg)', 'f.fuel.out', `inputmode="numeric" placeholder="${Math.round(fuelOf(f).block)}" ${ro}`)}${bind('Fuel on blocks (kg)', 'f.fuel.in', 'inputmode="numeric" ' + ro)}${bindSel('Pilot flying, landing', 'f.rep.pf', ['', 'Captain', 'First Officer', 'Autoland'])}${bindSel('Approach', 'f.rep.app', ['', 'ILS', 'RNP', 'VOR', 'NDB', 'Visual', 'Circling'])}</div>${used > 0 ? `<p class="sm mu" style="margin:10px 0 0">Used ${n0(used)} kg. Planned trip and taxi ${n0(f.o.f.trip + f.o.f.taxi)} kg.</p>` : ''}</div>
<div class="card"><h2>Flight report: delay and remarks</h2><div class="form">${bindSel('Delay code', 'f.rep.dc', [['', 'None'], ...DELAYS.flatMap(c => c.codes.map(x => [x[0], x[0] + ' ' + x[1]]))])}</div><label class="f" style="margin-top:10px">Remarks<textarea rows="3" data-b="f.rep.rem" ${ro}>${esc(f.rep.rem || '')}</textarea></label></div>`;
}
function closeCard(f) {
  const d = discrepancies(f);
  return `<div class="card"><h2>Check and close</h2>${d.length ? d.map(x => `<div class="chk"><i class="dot ${x[0]}"></i><span class="sm">${esc(x[1])}</span></div>`).join('') : '<p class="ok">All entries are complete and plausible.</p>'}${f.closed ? `<p>Closed ${dmy(f.closed)} by ${esc(f.rep.sign || '')}</p>` : `<p class="sm mu">Closing adds the sector to the flight history of ${esc(f.reg)}.</p><div class="row"><button class="btn p" data-a="closeFlight" ${d.some(x => x[0] === 'bad') ? 'disabled' : ''}>Sign and close flight</button></div>`}</div>`;
}
function flownCard() { // all flights closed in this browser, shown under CLOSED in the Flight Manager
  const past = Object.entries(S.ac).flatMap(([r, a]) => a.legs.map(l => ({ ...l, reg: r }))).sort((a, b) => b.std - a.std);
  return `<div class="card"><h2>Completed flights</h2>${past.length ? `<div class="tw"><table><tr><th>Date</th><th>Flight</th><th>Route</th><th>Aircraft</th><th class="r">Block</th><th class="r">Air</th><th class="r">Fuel used</th><th>Landing</th></tr>${past.map(l => `<tr><td>${dmy(l.std)}</td><td>${esc(l.cs)}</td><td>${esc(l.from)}–${esc(l.to)}</td><td>${esc(l.reg)}</td><td class="r">${dur(l.block)}</td><td class="r">${dur(l.air)}</td><td class="r">${n0(l.fuel)}</td><td>${esc(l.pf || '–')}</td></tr>`).join('')}<tr class="tot"><td colspan="4">Total</td><td class="r">${dur(past.reduce((a, l) => a + l.block, 0))}</td><td class="r">${dur(past.reduce((a, l) => a + l.air, 0))}</td><td class="r">${n0(past.reduce((a, l) => a + l.fuel, 0))}</td><td>${past.length} flight${past.length > 1 ? 's' : ''}</td></tr></table></div>` : '<p class="mu">No completed flights on this device.</p>'}</div>`;
}
const delay = f => f.t.out ? Math.round((f.t.out - f.std) / 6e4) : 0;
function discrepancies(f) {
  const t = f.t, a = [], used = num(f.fuel.out) - num(f.fuel.in), plan = f.o.f.trip + f.o.f.taxi; if (f.closed) return a;
  if (!f.sign) a.push(['bad', 'The flight was not accepted. Sign it in Flight Prep.']);
  if (!t.out || !t.off || !t.on || !t.in) a.push(['bad', 'Enter all four times.']); else if (!(t.out <= t.off && t.off < t.on && t.on <= t.in)) a.push(['bad', 'The times are not in order.']); else if (amlOdd(amlTimes(f))) a.push(['warn', amlOdd(amlTimes(f))]);
  if (!f.aml?.sign) a.push(['bad', 'Sign the AML page of this flight.']);
  if (!num(f.fuel.out) || !num(f.fuel.in)) a.push(['bad', 'Enter fuel off and on blocks.']); else { if (used <= 0) a.push(['bad', 'Fuel on blocks is not less than fuel off blocks.']); else if (Math.abs(used - plan) > plan * 0.1) a.push(['warn', `Fuel used differs ${Math.round((used - plan) / plan * 100)}% from the plan. Explain it in the remarks.`]); if (num(f.fuel.in) < f.o.f.res) a.push(['warn', 'Landed with less than final reserve. An Air Safety Report is needed (OM Part A 23.2).']); }
  if (!f.rep.pf) a.push(['bad', 'Select who made the landing.']);
  if (delay(f) > 15 && !f.rep.dc) a.push(['bad', `Departure delay of ${delay(f)} minutes. Select a delay code.`]);
  return a;
}
act.closeFlight = () => {
  const f = F(); dialog('Sign and close', field('Name of the PIC', 'n', f.sign?.name || cptOf(f)), [['Cancel'], ['Close flight', 'p', v => {
    if (!v.n) return false; f.rep.sign = v.n; f.closed = Date.now();
    ac(f.reg, f.type).legs.push({ id: f.id, cs: f.callsign, std: f.std, from: f.o.from.icao, to: f.o.to.icao, block: (f.t.in - f.t.out) / 1000, air: (f.t.on - f.t.off) / 1000, fuel: num(f.fuel.out) - num(f.fuel.in), pax: load(f).pax, pf: f.rep.pf, pic: v.n });
    let nx = null; if (S.cur === f.id) { nx = pickCur(); S.cur = nx?.id || null; if (nx) S.view = nx.id; }
    toast('Flight closed and added to the flight history' + (nx ? `. ${nx.callsign} is now the current flight` : ''));
  }]]);
};
