// ATC flight plan (Briefing > OFP > ATC FPL): the ICAO form, the short text and the links that open the prefile pages of VATSIM and IVAO with the plan filled in (user, 2026-12-26).
// The text is the one of the OFP (fplSrc and fplLines in ofpdoc.js). Item 19 with the name of the pilot is on the page only, it is not part of the links.
'use strict';
function fplOf(f) {
  if (!f.o.fpl) return null; const l = fplLines(fplSrc(f), f.type, planEnd(f).tk, (f.sign?.name || cptOf(f) || '').toUpperCase());
  const it = l.map(x => x.trim()).join(' ').replace(/^\(|\)$/g, '').split(/ -(?=[A-Z\d])/), a = it[0].match(/^FPL-(\w+)-([IVYZ])([SNGMX])$/), b = it[1]?.match(/^(\d*)(\w{2,4})\/([LMHJ])-([^/]+)\/(\w+)$/), d = it[2]?.match(/^([A-Z]{4})(\d{4})$/), r = it[3]?.match(/^([NKM]\d{3,4})([FASM]\d{3,4}|VFR) ?(.*)$/), e = it[4]?.match(/^([A-Z]{4})(\d{4})(?: ([A-Z]{4}))?(?: ([A-Z]{4}))?$/);
  if (!a || !b || !d || !r || !e) return { l }; // an unusual text is shown as it is, without form and links
  const [o18, o19 = ''] = it.slice(5).join(' ').split(/ (?=E\/\d{4}\b)/), k = c => o19.match(new RegExp(`(?:^| )${c}/(.*?)(?= [EPRSJDANC]/|$)`))?.[1] || '';
  return { l, cs: a[1], rules: a[2], kind: a[3], n: b[1], type: b[2], wake: b[3], eq: b[4], xp: b[5], dep: d[1], time: d[2], spd: r[1], lvl: r[2], rte: r[3], to: e[1], eet: e[2], a1: e[3] || '', a2: e[4] || '', o18, end: k('E'), pob: k('P'), radio: k('R'), surv: k('S'), jack: k('J'), din: k('D'), col: k('A'), rem: k('N'), pic: k('C') };
}
const fplSec = t => (+t.slice(0, 2) * 60 + +t.slice(2)) * 60;
const fplRte = r => r.replace(/^DCT /, '').replace(/ DCT$/, '').replace(/^DCT$/, '');
function fplLink(f, p, net) { // the same addresses as the prefile links of SimBrief
  if (net === 'vatsim') return 'https://my.vatsim.net/pilots/flightplan?' + new URLSearchParams({ raw: `(FPL-${p.cs}-${p.rules}${p.kind} -${p.n}${p.type}/${p.wake}-${p.eq}/${p.xp} -${p.dep}${p.time} -${p.spd}${p.lvl} ${fplRte(p.rte)} -${p.to}${p.eet}${p.a1 && ' ' + p.a1}${p.a2 && ' ' + p.a2} -${p.o18})`, fuel_time: p.end });
  const c = s => s.match(/[A-Z]\d?/g) || [], x = { callsign: p.cs, flightRules: p.rules, flightType: p.kind, aircraftNumber: +p.n || 1, aircraftId: p.type, aircraftWakeTurbulence: p.wake, aircraftEquipments: c(p.eq), aircraftTransponderTypes: c(p.xp), departureId: p.dep, departureTime: fplSec(p.time), cruisingSpeedType: p.spd[0], cruisingSpeed: +p.spd.slice(1), altitudeType: p.lvl === 'VFR' ? 'VFR' : p.lvl[0], altitude: +p.lvl.slice(1) || null, route: fplRte(p.rte), arrivalId: p.to, eet: fplSec(p.eet), alternativeId: p.a1 || null, alternative2Id: p.a2 || null, remarks: p.o18, endurance: fplSec(p.end), pob: fplPob(f) };
  return 'https://fpl.ivao.aero/flight-plans/create?' + new URLSearchParams({ flightPlan: btoa(JSON.stringify(x)) });
}
const fplPob = f => (['adl', 'chd', 'inf'].reduce((s, k) => s + num(f.ls?.[k]), 0) || f.o.pax || 0) + crewNo(f);
function fplTo(p) { // addresses by the usual scheme of ICAO: the FIRs on the way, the tower of the destination and the reporting office of the departure
  const own = { WI: 'WIIF', WA: 'WAAF' }[p.dep.slice(0, 2)], fir = (p.o18.match(/EET\/((?:[A-Z]{4}\d{4} ?)+)/)?.[1] || '').match(/[A-Z]{4}(?=\d)/g) || [];
  return [...new Set([own, ...fir])].filter(Boolean).map(x => x + 'ZQZX').concat(p.to + 'ZTZX', p.dep + 'ZPZX').join(' ');
}
function fplForm(p) {
  const c = (t, v, w, cls = '') => `<div class="fc ${cls}" style="${w ? `width:${w}` : 'flex:1'}"><small>${t}</small><b>${esc(v) || '&nbsp;'}</b></div>`, x = (t, on) => `<div class="fx"><small>${t}</small><b>${on ? '✓' : '&nbsp;'}</b></div>`, row = (...l) => `<div class="fr">${l.join('')}</div>`, end = '<i>&lt;=</i>';
  const din = p.din.match(/^(\d+) (\d+)( C)? ?(.*)$/) || [], has = (s, k) => s.includes(k);
  return `<div class="ff"><h1>FLIGHT PLAN</h1>${row('<div class="fc"><small>PRIORITY</small><i>&lt;=FF</i></div>', c('ADDRESSEE(S)', fplTo(p), '', 'tall'), end)}${row(c('FILING TIME', '', '110px'), c('ORIGINATOR', '', '190px'), end)}<hr>
${row('<div class="fc"><small>3 MESSAGE TYPE</small><i>&lt;=(FPL</i></div>', c('7 AIRCRAFT IDENTIFICATION', p.cs, '190px'), c('8 FLIGHT RULES', p.rules, '110px'), c('TYPE OF FLIGHT', p.kind, '110px'), end)}
${row(c('9 NUMBER', p.n, '66px'), c('TYPE OF AIRCRAFT', p.type, '118px'), c('WAKE TURB. CAT', p.wake, '104px'), c('10 EQUIPMENT', `${p.eq}/${p.xp}`), end)}
${row(c('13 DEPARTURE AERODROME', p.dep, '170px'), c('TIME', p.time, '90px'), end)}
${row(c('15 CRUISING SPEED', p.spd, '130px'), c('LEVEL', p.lvl, '80px'), c('ROUTE', p.rte, '', 'tall'), end)}
${row(c('16 DESTINATION AERODROME', p.to, '180px'), c('TOTAL EET', `${p.eet.slice(0, 2)} ${p.eet.slice(2)}`, '90px'), c('ALTN AERODROME', p.a1, '120px'), c('2ND ALTN AERODROME', p.a2, '140px'), end)}
${row(c('18 OTHER INFORMATION', p.o18, '', 'big'), '<i>)&lt;=</i>')}<hr><p>SUPPLEMENTARY INFORMATION (NOT TO BE TRANSMITTED IN FPL MESSAGES)</p>
${row(c('19 ENDURANCE', p.end && `E/ ${p.end.slice(0, 2)} ${p.end.slice(2)}`, '120px'), c('PERSONS ON BOARD', p.pob && 'P/ ' + p.pob, '130px'), '<span class="fs">EMERGENCY RADIO R/</span>', x('UHF', has(p.radio, 'U')), x('VHF', has(p.radio, 'V')), x('ELBA', has(p.radio, 'E')))}
${row('<span class="fs">SURVIVAL S/</span>', x('POLAR', has(p.surv, 'P')), x('DESERT', has(p.surv, 'D')), x('MARITIME', has(p.surv, 'M')), x('JUNGLE', has(p.surv, 'J')), '<span class="fs">JACKETS J/</span>', x('LIGHT', has(p.jack, 'L')), x('FLUORES', has(p.jack, 'F')), x('UHF', has(p.jack, 'U')), x('VHF', has(p.jack, 'V')))}
${row('<span class="fs">DINGHIES D/</span>', c('NUMBER', din[1] || '', '80px'), c('CAPACITY', din[2] || '', '90px'), x('COVER', !!din[3]), c('COLOUR', din[4] || '', '170px'), end)}
${row(c('A/ AIRCRAFT COLOUR AND MARKINGS', p.col))}${row(c('N/ REMARKS', p.rem), end)}${row(c('C/ PILOT IN COMMAND', p.pic, '420px'), '<i>)&lt;=</i>')}
<div class="fr fl">${c('FILED BY', '')}${c('ACCEPTED BY', '')}${c('ADDITIONAL INFORMATION', '')}</div></div>`;
}
// The form always has its own full page; a short text that does not fit below it goes to a second page (user, 2026-12-27). Lines of route and item 18 as they wrap in the form
const fplLen = p => [Math.ceil(p.rte.length / 52), Math.ceil(p.o18.length / 70)], fplSum = p => { const [r, o] = fplLen(p); return Math.max(3, r) + Math.max(6, o); }, fplFits = p => fplSum(p) + p.l.length < 20, fplTight = p => fplSum(p) > 22;
function fplPage(f) {
  const p = fplOf(f), go = (net, t) => p?.cs ? `<a class="btn s p" href="${esc(fplLink(f, p, net))}" target="_blank" rel="noopener">SEND TO ${t}</a>` : '';
  if (!p) return `${BARS}<div class="wrap"><div class="card empty"><h2>No ATC flight plan</h2><p>This plan holds no ICAO flight plan. Import it from vAMSYS or SimBrief.</p></div></div>`;
  const sheet = (h, tight) => `<section class="paper fpl${tight ? ' tight' : ''}">${h}<div class="pf l">FLIGHT SIMULATION ONLY</div></section>`, text = `<h2>ATC FPL</h2><pre>${esc(p.l.join('\n'))}</pre>`;
  return `${zmBar()}${pdfBtn('fplPrint')}<div class="wrap np bpb"><div class="row">${go('vatsim', 'VATSIM')}${go('ivao', 'IVAO')}<button class="btn s" data-a="fplCopy">Copy text</button></div></div>${BARS}<div class="${zmCls()}" style="${zmVars()}">${p.cs && !fplFits(p) ? sheet(fplForm(p), fplTight(p)) + sheet(text) : sheet((p.cs ? fplForm(p) : '') + text)}</div>`;
}
act.fplCopy = async () => { try { await navigator.clipboard.writeText(fplOf(F()).l.join('\n')); toast('ATC flight plan copied'); } catch (e) { toast('Copying is not allowed here. Mark the text and copy it.'); } };
act.fplPrint = () => pdfAs(F(), 'FPL');
