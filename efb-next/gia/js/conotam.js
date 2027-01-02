// Company NOTAMs of the staff in vAMSYS (user, 2026-12-28). OCC shows them all (IJV/js/notams.js), vGIA puts those that fit the flight at the end of the Briefing Package as Company Bulletin.
// The server keeps them (/api/notams). cnAuto reads from title and tag for whom a NOTAM is; a setting of staff in OCC goes before it. Shared by both pages.
'use strict';
const CN_SET = { 4730: { show: true, types: [], ap: ['RJTT'], flt: [] }, 4846: { show: true, types: ['B738'], ap: [], flt: [] } }; // Haneda without its ICAO code; weights of the 737NG only
const CN_TYPES = { A320: 'A320', B738: 'B737-800', B38M: 'B737-8', A332: 'A330-200', A333: 'A330-300', A339: 'A330-900', A345: 'A340-500', B77W: 'B777-300ER' };
// al: airline of the pilot, GIA or PAS (vPAS, 2027-01-02)
const cnAl = () => typeof airl === 'function' ? airl() : 'GIA';
function cnAuto(n, al = cnAl()) {
  const T = String(n.title || '').toUpperCase(), G = String(n.tag || '').toUpperCase(), any = `${T} ${G}`;
  const types = s => Object.entries({ A320: /\bA320\b/, B738: /737-?8U3|737-?800|737 ?NG|737(?![\d-])/, B38M: /737-8(?![\dU])|737(?![\d-])/, A332: /A330(?!-)|A330-200/, A333: /A330(?!-)|A330-300/, A339: /A330(?!-)|A330-900/, A345: /A340/, B77W: /\b(B|BOEING ?)?777/ }).filter(x => x[1].test(s)).map(x => x[0]);
  const air = s => [['GIA', /GARUDA|\bGIA\b|\bGIA?\d/], ['CTV', /CITILINK|\bQG\b|\bCTV/], ['PAS', /PELITA|\bPAS\b|\bIP ?\d/], ['SJY', /SRIWIJAYA|\bNAM\b/]].filter(x => x[1].test(s)).map(x => x[0]), a = air(T).length ? air(T) : air(G), ty = types(T).length ? types(T) : types(G);
  const other = a.length ? !a.includes(al) : ty.length > 0 && !ty.some(t => (t === 'A320') === (al === 'PAS')), general = /DISCORD|TOWN ?HALL|WELCOME|WORLD TOUR|HERITAGE|\bEVENT\b|GROUP FLIGHT|DELIVERY FLIGHT|INCIDENT.*REPORT/.test(any);
  return { other, show: !other && !general && (!!n.must_read || n.priority !== 'low'), types: ty, ap: [], flt: [...T.matchAll(/\b(GIA?|PAS|IP) ?(\d{1,4})\b/g)].map(m => (m[1][0] === 'G' ? 'GIA' : 'PAS') + +m[2]) };
}
const cnRule = (n, set, al) => set?.[n.id] || CN_SET[n.id] || cnAuto(n, al);
const cnTime = s => s ? Date.parse(s) || 0 : 0, cnOver = (n, at = Date.now()) => !!n.gone || !!cnTime(n.stop_showing) && cnTime(n.stop_showing) < at;
const cnFor = r => [r.types.map(t => CN_TYPES[t] || t).join(', '), r.ap.join(', '), r.flt.join(', ')].filter(Boolean).join(' · ') || 'All flights';
// Confirmed by the pilot (user, 2026-12-28): every valid NOTAM that is not for another airline. The server keeps the time; d.me = { NOTAM: [version, time] } of the pilot who asks
const cnMine = (n, set, al) => !cnAuto(n, al).other || !!set?.[n.id]?.show && (al || cnAl()) === 'GIA', cnAck = (n, d) => { const x = d?.me?.[n.id]; return x && x[0] === n.v ? x[1] : 0; }, cnVa = (n, d) => cnAck(n, d) && d.me[n.id][2] ? 1 : 0; // 1 = marked as read in vAMSYS, which gives no time
const cnOpen = (d, al) => d ? d.l.filter(n => cnMine(n, d.set, al) && !cnOver(n) && !cnAck(n, d) && cnTime(n.start_showing) <= Date.now()) : [];
const NT = { d: null, at: 0, err: '', job: null, path: typeof PAGES === 'undefined' ? 'api/notams' : '../api/notams' };
function cnData(force) { // kept for 10 min
  if (typeof VA === 'undefined' || !VA.linked()) return Promise.resolve(null); if (NT.d && !force && Date.now() - NT.at < 6e5) return Promise.resolve(NT.d);
  return NT.job ??= (async () => { try { const r = await fetch(NT.path, { cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key() } }); if (!r.ok) throw new Error('status ' + r.status); NT.d = await r.json(); NT.at = Date.now(); NT.err = ''; } catch (e) { NT.err = 'No answer from the server. Open the page again later.'; throw e; } finally { NT.job = null; } return NT.d; })();
}
// f = { type, cs, ap: [ICAO], std }: every condition that is set must fit
function cnFits(n, set, f) {
  const r = cnRule(n, set), cs = String(f.cs).toUpperCase().replace(/^(GIA|PAS)0+/, '$1');
  return r.show && cnMine(n, set) && !cnOver(n, f.std) && cnTime(n.start_showing) <= f.std && (!r.types.length || r.types.includes(f.type)) && (!r.ap.length || r.ap.some(x => f.ap.includes(x))) && (!r.flt.length || r.flt.includes(cs));
}
function cnText(html) { // plain lines and the number of pictures; nothing of the page of vAMSYS is run
  const d = new DOMParser().parseFromString(String(html || '').replace(/<(br|\/p|\/li|\/h\d|\/tr|\/div|\/pre)\b[^>]*>/gi, '$&\n'), 'text/html'), pics = [...d.querySelectorAll('img')].map(i => i.getAttribute('src') || '').filter(u => /^https:\/\/cdn\.vamsys\.xyz\//.test(u));
  d.querySelectorAll('figure,script,style').forEach(e => e.remove()); d.querySelectorAll('li').forEach(e => e.prepend('- '));
  return { pics, text: d.body.textContent.replace(/[ \t\u00a0]+/g, ' ').split('\n').map(x => x.trim()).filter(x => x && x !== '-').join('\n').replace(/^- - /gm, '- ') };
}
async function cnLoad(f) { // vGIA: bulletins of the flight, kept with it until off block
  if (f.closed || f.t?.out || f.pirep || typeof VA === 'undefined' || !VA.linked() || cnLoad.busy || Date.now() - (cnLoad.at?.[f.id + f.o.gen] || 0) < 18e5) return; cnLoad.busy = true;
  try {
    const d = await cnData(), w = { type: f.type, cs: f.callsign, ap: [f.o.from.icao, f.o.to.icao, ...f.o.altns.map(a => a.icao)], std: f.std };
    const l = d.l.filter(n => cnFits(n, d.set, w)).sort((a, b) => b.id - a.id).slice(0, 15).map(n => { const x = cnText(n.content); return { id: n.id, t: n.title, x: (x.text + (n.url ? '\n' + n.url : '')).slice(0, 5000), at: cnTime(n.start_showing) || cnTime(n.created_at), to: cnTime(n.stop_showing), who: cnFor(cnRule(n, d.set)), m: n.must_read ? 1 : 0, pic: x.pics.length, v: n.v, ok: cnAck(n, d), ...(cnVa(n, d) ? { va: 1 } : {}) }; });
    (cnLoad.at ??= {})[f.id + f.o.gen] = Date.now(); if (JSON.stringify(f.cb) !== JSON.stringify(l)) { f.cb = l; save(); render(); }
  } catch (e) { (cnLoad.at ??= {})[f.id + f.o.gen] = Date.now() - 15e5; /* again after 5 min */ } finally { cnLoad.busy = false; }
}
