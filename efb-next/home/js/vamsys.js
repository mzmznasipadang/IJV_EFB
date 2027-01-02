// Sign-in with vAMSYS (OAuth, authorization code with PKCE) and the bookings and PIREPs of the pilot.
// Everything runs in the browser of the pilot. Read access only, until the pilot allows bookings (VA.more, scope flights:write): then booking.js makes bookings and links their flight plans. API description: https://vamsys.io/docs/pilot
'use strict';
const VKEY = 'ijv-vamsys-1', VBASE = 'https://vamsys.io', VSCOPE = 'identity:basic pilot:read flights:read';
const LOCALHOST = ['localhost', '127.0.0.1'].includes(location.hostname); // own computer: the test mode with a typed IJV ID is allowed
// Who is signed in, from the state of the home page: how = 'va' (vAMSYS) or 'test'
const signedIn = h => h?.how === 'va' ? VA.linked() : h?.how === 'test' && LOCALHOST && !!h.code;
// vAMSYS keeps the plans in SimBrief format v2: times as 2026-12-27T03:00:00Z and durations as 01:35:00, where the EFB reads seconds; true and false for 1 and 0. NOTAMs keep their dates.
const sbPlan = x => {
  if (typeof x === 'string') try { x = JSON.parse(x); } catch (e) { return null; }
  const flat = v => {
    if (typeof v === 'boolean') return v ? '1' : '0';
    if (typeof v === 'string') { const h = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(v); return h ? String(+h[1] * 3600 + +h[2] * 60 + +h[3]) : /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)$/.test(v) ? String(Math.round(Date.parse(v) / 1000)) : v; }
    if (Array.isArray(v)) return v.map(flat);
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, y]) => [k, /^notams?$/.test(k) ? y : flat(y)])) : v;
  };
  // The plan itself can stand in a wrapper (data, ofp ...), also as text
  const find = (o, d) => { if (typeof o === 'string' && /^\s*\{/.test(o)) try { o = JSON.parse(o); } catch (e) { return null; } if (!o || typeof o !== 'object') return null; if (o.origin && o.destination) return o; if (d) for (const v of Object.values(o).slice(0, 40)) { const y = find(v, d - 1); if (y) return y; } return null; };
  return x && typeof x === 'object' ? flat(find(x, 2) || x) : null;
};
const sbFull = j => !!(j?.origin && j.destination && j.fuel && j.navlog && (j.navlog.fix || j.navlog[0])); // enough for the EFB
const VA = {
  on: () => !!VAMSYS_CLIENT,
  tok() { try { return JSON.parse(localStorage.getItem(VKEY)); } catch (e) { return null; } },
  linked() { return VA.on() && !!VA.tok()?.refresh; },
  back: () => location.origin + location.pathname.replace(/index\.html$/, ''), // must be registered in vAMSYS exactly like this
  b64: b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  more: () => localStorage.getItem('ijv-write') === '1', // the pilot has allowed bookings in this browser. Asked for only when needed, so that the sign-in itself never depends on it
  seat: () => localStorage.getItem('ijv-seat') === '1', // the same for a jumpseat (scope pilot:write), asked for apart from bookings
  async login(add = '') { // add: 'write' or 'seat'
    const rnd = n => VA.b64(crypto.getRandomValues(new Uint8Array(n))), verifier = rnd(48), state = rnd(24);
    sessionStorage.setItem(VKEY, JSON.stringify({ verifier, state, add }));
    const challenge = VA.b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    location.assign(VBASE + '/oauth/authorize?' + new URLSearchParams({ client_id: VAMSYS_CLIENT, redirect_uri: VA.back(), response_type: 'code', scope: VSCOPE + (add === 'write' || VA.more() ? ' flights:write' : '') + (add === 'seat' || VA.seat() ? ' pilot:write' : ''), state, code_challenge: challenge, code_challenge_method: 'S256' }));
  },
  async grant(data) {
    const r = await fetch(VBASE + '/oauth/token', { method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams({ client_id: VAMSYS_CLIENT, ...data }) }), j = await r.json().catch(() => ({}));
    if (r.ok && j.access_token) { localStorage.setItem(VKEY, JSON.stringify({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000 })); return true; }
    if ((r.status === 400 || r.status === 401) && (!data.refresh_token || VA.tok()?.refresh === data.refresh_token)) localStorage.removeItem(VKEY); // consent withdrawn or code no longer valid
    return false;
  },
  async callback() { // back from the vAMSYS consent page: true, false, or null when this is an ordinary start
    const q = new URLSearchParams(location.search); if (!q.has('state') || !(q.has('code') || q.has('error'))) return null;
    let s = null; try { s = JSON.parse(sessionStorage.getItem(VKEY)); } catch (e) { /* handled below */ } sessionStorage.removeItem(VKEY); history.replaceState(null, '', location.pathname);
    for (const k of s?.add ? [s.add] : ['write', 'seat']) if (!q.has('code')) localStorage.removeItem('ijv-' + k); /* refused: the next sign-in does not ask for it */ if (!VA.on() || !s || s.state !== q.get('state') || !q.has('code')) return false;
    const ok = await VA.grant({ grant_type: 'authorization_code', redirect_uri: VA.back(), code: q.get('code'), code_verifier: s.verifier }).catch(() => false); if (ok && s.add) localStorage.setItem('ijv-' + s.add, '1'); return ok;
  },
  async get(path, full) { const j = await VA.ask(path); return full ? j : j.data; },
  async ask(path, how = 'GET', body) { // errors of vAMSYS carry its code (why) and its text (say)
    let t = VA.tok(); if (!t) throw new Error('signed out');
    // One page at a time: the home page and an airline EFB may be open together, and a refresh key works once
    const renew = () => navigator.locks.request(VKEY, async () => { const n = VA.tok(); if (n && n.access !== t.access) { t = n; return; } if (!await VA.grant({ grant_type: 'refresh_token', refresh_token: t.refresh })) throw new Error(VA.tok() ? 'no answer' : 'signed out'); t = VA.tok(); });
    if (Date.now() > t.exp) await renew();
    const call = () => fetch(VBASE + '/api/v3/pilot' + path, { method: how, headers: { Authorization: 'Bearer ' + t.access, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let r = await call(); if (r.status === 401) { await renew(); r = await call(); }
    if (r.status === 204) return {}; const j = await r.json().catch(() => null); if (!r.ok) throw Object.assign(new Error('error ' + r.status), { status: r.status, why: typeof j?.error === 'string' ? j.error : '', say: String(Object.values(j?.errors || {}).flat()[0] || j?.message || '').slice(0, 200) }); if (!j) throw new Error('no answer'); return j;
  },
  async key() { if (Date.now() > (VA.tok()?.exp || 0)) await VA.who(); return VA.tok()?.access || ''; }, // valid access key, for the own server
  async who() { return String((await VA.get('/profile'))?.username || '').toUpperCase(); }, // IJV ID of the pilot
  booked: null, // number of open bookings of the airline at the last look, null = not known
  // SimBrief user of this pilot, when the EFB knows one (settings of the home page or of vGIA)
  sbUser() { const own = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (x) { return {}; } }; return own('ijv-home-1').sb || own('vgia-efb-1').set?.sb || ''; },
  async near(x, user) { // the plan of this booking in SimBrief: the one with our static ID, otherwise the latest of the pilot; same call sign, times within a day. user: SimBrief number from the plan in vAMSYS
    const u = String(user || VA.sbUser()); if (!u || !x) return null; const get = more => fetch(`https://www.simbrief.com/api/xml.fetcher.php?json=1&${/^\d+$/.test(u) ? 'userid' : 'username'}=${encodeURIComponent(u)}${more}`, { signal: AbortSignal.timeout(15000) }).then(r => r.json()).catch(() => null);
    return VA.fits(x, await get('&static_id=IJV_' + x.id)) || VA.fits(x, await get(''));
  },
  fits(x, j) {
    const n = v => String(v || '').toUpperCase().replace(/^GA(?=\d)/, 'GIA').replace(/^IP(?=\d)/, 'PAS'), std = typeof x.std === 'number' ? x.std : Date.parse(x.departure_time), t = +(j?.times?.sched_out || j?.times?.est_out) * 1000; return sbFull(j) && [n(j.atc?.callsign), n(j.general?.icao_airline) + n(j.general?.flight_number)].includes(n(x.callsign || x.cs || x.flight_number)) && Math.abs(t - std) < 864e5 ? j : null;
  },
  // Links a SimBrief plan to a booking: by our static ID, otherwise by the number of the latest plan of the pilot
  async attach(x) {
    const put = id => VA.ask('/bookings/' + x.id + '/simbrief', 'PUT', { dispatch_id: id });
    try { return await put('IJV_' + x.id); } catch (e) { const j = e.why === 'invalid_dispatch_id' && await VA.near(x); if (!j?.params?.request_id) throw e; return put(String(j.params.request_id)); }
  },
  odd: '', // parts of a plan that could not be read, for the pilot to report
  bare: [], // open bookings without a flight plan at the last look
  async plans() { // SimBrief plans linked to the next bookings of Garuda and Pelita (404: not dispatched yet)
    const b = (await VA.get('/bookings?filter[status]=current&sort=departure_time&page[size]=10')).filter(x => !x.deleted_at && !x.pirep_id && /^(GIA|GA\d|PAS|IP\d|$)/i.test(x.callsign || x.flight_number || '')).slice(0, 5); VA.booked = b.length; VA.bare = []; VA.odd = '';
    let bad = null; const read = (x, link) => VA.get('/bookings/' + x.id + '/simbrief').then(async y => { // linked, but not complete: the same plan from SimBrief itself
      const p = sbPlan(y?.ofp_data); if (sbFull(p)) return { own: p }; const j = await VA.near(x, p?.params?.user_id || p?.fetch?.userid) || (VA.sbUser() ? await VA.near(x) : null); if (j) return { own: j };
      const keys = o => o && typeof o === 'object' ? Object.keys(o).slice(0, 12).join(', ') || 'empty' : typeof o; VA.odd = `${String(x.callsign || x.flight_number || '')}: ${p?.origin ? ['fuel', 'navlog'].filter(k => !p[k]).map(k => 'no ' + k).join(', ') || 'navlog ' + keys(p.navlog) : keys(y?.ofp_data)}`.slice(0, 160); return null;
    }, async e => {
      if (!/404/.test(e.message)) { bad = e; return null; }
      let why = ''; if (link && VA.more()) try { await VA.attach(x); return read(x, false); } catch (y) { why = y.why === 'navigraph_not_linked' ? 'Your Navigraph account is not linked in vAMSYS: link it there in your settings.' : y.why === 'route_mismatch' ? 'The plan in SimBrief has another route.' : y.why === 'invalid_dispatch_id' ? '' : 'vAMSYS did not take the plan: ' + (y.say || y.message); } // made in SimBrief, not linked yet
      const j = await VA.near(x); if (j) return { own: j }; // not linked in vAMSYS, but it is the flight of the booking
      VA.bare.push({ id: x.id, cs: String(x.callsign || x.flight_number || 'Your flight'), why }); return null;
    }), r = await Promise.all(b.map(x => read(x, true))), l = r.map(x => x?.own).filter(Boolean); if (!l.length && bad) throw bad; return l;
  },
  async plan(id) { const x = (await VA.get('/bookings/' + id + '/simbrief').catch(e => { if (/404/.test(e.message)) return null; throw e; }))?.ofp_data; return sbPlan(x); },
  async load() { // next booking, or else the last flight
    const time = x => Date.parse(x || '') || 0, pack = x => ({ id: x.id, callsign: String(x.callsign || x.flight_number || '').toUpperCase(), std: time(x.departure_time), sta: time(x.arrival_time), block: (x.block_time || 0) * 60, from: VAMSYS_AIRPORTS[x.departure_id] || '', to: VAMSYS_AIRPORTS[x.arrival_id] || '' });
    const b = (await VA.get('/bookings?filter[status]=current&sort=departure_time&page[size]=10')).filter(x => !x.deleted_at && !x.pirep_id), out = { at: Date.now(), next: b.length ? pack(b[0]) : null, last: null };
    if (!b.length) { const p = await VA.get('/pireps?sort=-id&page[size]=1'); if (p.length) out.last = pack(p[0]); }
    return out;
  },
  // PIREPs since a moment and the open bookings, for the Crew Roster. vAMSYS gives aerodromes as numbers: ap keeps the ICAO codes learned from the SimBrief plans of the flights
  async history(ap, since, max = 8) { // max: flight plans read for unknown aerodromes
    const time = x => Date.parse(x || '') || 0, log = [], known = { ...VAMSYS_AIRPORTS, ...ap }; let c = '';
    for (let i = 0; i < 10; i++) { const j = await VA.get('/pireps?sort=-id&page[size]=100' + (c ? '&page[cursor]=' + encodeURIComponent(c) : ''), true); log.push(...(j.data || [])); c = j.meta?.next_cursor; if (!c || time(log.at(-1)?.departure_time) < since) break; }
    const book = (await VA.get('/bookings?filter[status]=current&sort=departure_time&page[size]=50')).filter(x => !x.deleted_at && !x.pirep_id), good = log.filter(x => !x.deleted_at && !/reject|invalid/i.test(x.status || '') && time(x.departure_time) >= since); let n = 0;
    for (const x of [...book, ...good]) { const id = x.booking_id || (book.includes(x) ? x.id : 0); if (!id || known[x.departure_id] && known[x.arrival_id]) continue; if (n++ >= max) break; const o = await VA.plan(id).catch(() => null); if (o?.origin?.icao_code && o.destination?.icao_code) { known[x.departure_id] = o.origin.icao_code; known[x.arrival_id] = o.destination.icao_code; } }
    const pack = x => { const std = time(x.departure_time), m = x.block_time > 1440 ? x.block_time / 60 : x.block_time || 0; return { id: x.id, callsign: String(x.callsign || x.flight_number || '').toUpperCase(), std, sta: m ? std + m * 6e4 : time(x.arrival_time), from: known[x.departure_id] || '', to: known[x.arrival_id] || '' }; };
    // Where vAMSYS has the pilot now. Only told when the newest PIREP counts already: until then the location may still be the old one, or the one of a rejected flight
    const at = (await VA.get('/profile').catch(() => null))?.location_id, top = log.filter(x => !x.deleted_at)[0];
    return { log: good.map(pack), book: book.map(pack), ap: known, loc: at && top && good.includes(top) && !/pend|await|review|hold|process/i.test(top.status || '') ? at : 0 };
  }
};
