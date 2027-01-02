// IJV EFB on Cloudflare Pages (copied to dist/_worker.js). All pages are static files. The code relays the public WAFS SIGWX files of the
// NOAA Aviation Weather Center, which a browser cannot read from there itself, and the data of the weather page (wxData), and gives the live flights of vAMSYS to IJV staff
// and the last flights of an aircraft to signed-in pilots. MCC staff can take an aircraft out of service in vAMSYS and return it.
// Secrets of the Pages project (never in a file): VAMSYS_OPS_ID and VAMSYS_OPS_SECRET, the client of the vAMSYS Operations API.
// HOPPIE_LOGON and HOPPIE_LOGON_VATSIM, the Hoppie codes of the airline for the telex of OCC.
// VAMSYS_WRITE = on allows the changes this server makes in vAMSYS (by itself: aircraft in or out of service after the AOG state of the AML, see amlTick, and the bonus points of the EFB, see bonStep; the others are sent by staff); without it everything is read only.
import { learnAll, learnEnd, learnOne, learnOwn, learnPoints, learnStart } from './learn.mjs';
import NAVLOG from './gia/js/navlog.js';
const json = (body, status, cache) => new Response(body, { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': cache } });
const stop = (status, why) => json(JSON.stringify({ error: why }), status, 'no-store');

async function sigwx(url) { // the address is fixed, only date, model run, forecast hour and product can be chosen
  const q = k => url.searchParams.get(k) || '', d = q('d'), r = q('r'), f = q('f'), k = q('k');
  if (!/^20\d{6}$/.test(d) || !/^(00|06|12|18)$/.test(r) || !/^[0-4]\d$/.test(f) || !/^(CB|TURB|ICING|JET|TROP|TC|VOLC|RAD)$/.test(k)) return stop(400, 'bad request');
  try {
    const a = await fetch(`https://aviationweather.gov/data/products/autosigwx/${d}/${d}_${r}_F${f}_sigwx_hi_${k}.geojson`, { headers: { 'User-Agent': 'weather-relay/1.0' }, cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 1800, '400-599': 0 } } });
    if (!a.ok) return stop(502, 'no data');
    const body = await a.text(); JSON.parse(body); return json(body, 200, 'public, max-age=900');
  } catch (e) { return stop(502, 'no data'); }
}

// Weather page of vGIA: METAR and TAF of one aerodrome (Indonesia from BMKG, all others and gaps from NOAA), wind and temperature of the GFS model (GRIB2, 1 degree)
// and the volcanic ash advisories of all VAACs from the NOAA text server. Same work in .claude/wxdata.ps1
const WXUA = { headers: { 'User-Agent': 'weather-relay/1.0' } }, wxGet = (u, ttl) => fetch(u, { ...WXUA, cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': ttl, '400-599': 0 } } });
async function wxMetar(id) {
  const o = { icao: id, src: '', metar: '', taf: '' }, clean = s => String(s || '').replace(/\s+/g, ' ').replace(/=\s*$/, '').trim();
  if (/^W[AIR]/.test(id)) try { const r = await wxGet(`https://inasiam.bmkg.go.id/api/v1/opmet/${id}?active=true`, 300), j = r.ok ? await r.json() : null; o.metar = clean(j?.speci?.raw && !(j?.metar?.validFrom > j.speci.validFrom) ? j.speci.raw : j?.metar?.raw); o.taf = clean(j?.taf?.raw); if (o.metar || o.taf) o.src = 'BMKG'; } catch (e) { /* NOAA below */ }
  if (!o.metar || !o.taf) try { const r = await wxGet(`https://aviationweather.gov/api/data/metar?ids=${id}&format=json&taf=true`, 300), j = r.status === 200 ? (await r.json())[0] : null; let n = 0; if (!o.metar && j?.rawOb) { o.metar = clean(j.rawOb); n = 1; } if (!o.taf && j?.rawTaf) { o.taf = clean(j.rawTaf); n = 1; } if (n) o.src = o.src ? o.src + ' and NOAA' : 'NOAA'; } catch (e) { if (!o.src) throw e; }
  return o;
}
async function wxVaac() {
  const base = 'https://tgftp.nws.noaa.gov/data/raw/fv/', h = await (await wxGet(base, 600)).text(), M = 'JanFebMarAprMayJunJulAugSepOctNovDec', l = [];
  for (const m of h.matchAll(/href="(fv[a-z]{2}\d\d\.[a-z]{4}\.[a-z0-9.]*txt)"[\s\S]{0,120}?(\d{2})-(\w{3})-(\d{4}) (\d\d):(\d\d)/g)) { const t = Date.UTC(+m[4], M.indexOf(m[3]) / 3, +m[2], +m[5], +m[6]); if (Date.now() - t < 864e5) l.push([t, m[1]]); }
  if (!/fv[a-z]{2}\d\d\./.test(h)) throw new Error('no data'); const r = await Promise.all(l.sort((a, b) => b[0] - a[0]).slice(0, 30).map(async ([, n]) => { try { const x = await wxGet(base + n, 600); return x.ok ? (await x.text()).slice(0, 6000) : ''; } catch (e) { return ''; } })); return r.filter(Boolean);
}
async function wxData(url) {
  const q = k => url.searchParams.get(k) || '', k = q('k');
  try {
    if (k === 'metar') return /^[A-Z]{4}$/.test(q('id')) ? json(JSON.stringify(await wxMetar(q('id'))), 200, 'public, max-age=120') : stop(400, 'bad request');
    if (k === 'vaac') return json(JSON.stringify(await wxVaac()), 200, 'public, max-age=600');
    if (k === 'wind') {
      const d = q('d'), r = q('r'), f = q('f'), lv = q('lv'); if (!/^20\d{6}$/.test(d) || !/^(00|06|12|18)$/.test(r) || !/^0[0-4]\d$/.test(f) || !/^(150|200|250|300|350|400|500|600|700)$/.test(lv)) return stop(400, 'bad request');
      const a = await wxGet(`https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_1p00.pl?dir=%2Fgfs.${d}%2F${r}%2Fatmos&file=gfs.t${r}z.pgrb2.1p00.f${f}&var_TMP=on&var_UGRD=on&var_VGRD=on&lev_${lv}_mb=on&subregion=&toplat=78&leftlon=0&rightlon=359&bottomlat=-78`, 21600), b = a.ok ? await a.arrayBuffer() : null;
      if (!b || b.byteLength < 1000 || new TextDecoder().decode(b.slice(0, 4)) !== 'GRIB') return stop(502, 'no data'); return new Response(b, { headers: { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=21600' } });
    }
    return stop(400, 'bad request');
  } catch (e) { return stop(502, 'no data'); }
}

const VAMSYS = 'https://vamsys.io', staffKeys = new Map(), names = new Map();
let ops = { key: '', until: 0 }, live = { at: 0, data: null }, namesAt = 0;

async function pilot(req, env) { // the vAMSYS key of the pilot is checked at vAMSYS, the ID against STAFF in js/config.js
  const a = req.headers.get('Authorization') || ''; if (!/^Bearer \S{10,4000}$/.test(a)) return { id: '', ok: false };
  const now = Date.now(), known = staffKeys.get(a); if (known && known.until > now) return known;
  const r = await fetch(VAMSYS + '/api/v3/pilot/profile', { headers: { Authorization: a, Accept: 'application/json' } }); if (r.status !== 401 && r.status !== 403 && !r.ok) throw new Error('profile');
  const id = r.ok ? String((await r.json()).data?.username || '').toUpperCase() : '', cfg = r.ok ? await (await env.ASSETS.fetch(new URL('/js/config.js', req.url))).text() : '', list = cfg.match(/^const STAFF = \[(.*)\];/m)?.[1].match(/[A-Z]{3}\d+/g) || [];
  if (staffKeys.size > 200) staffKeys.clear(); const p = { id, ok: !!id && list.includes(id), live: /^const LEARN_ALL = true;/m.test(cfg), until: now + 3e5 }; staffKeys.set(a, p); return p;
}
const isStaff = async (req, env) => (await pilot(req, env)).ok;
async function opsGet(env, path, put, how = 'PUT') {
  if (ops.until < Date.now()) {
    const r = await fetch(VAMSYS + '/oauth/token', { method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.VAMSYS_OPS_ID, client_secret: env.VAMSYS_OPS_SECRET, scope: env.VAMSYS_WRITE === 'on' ? '*' : 'ops:read' }) }), j = r.ok ? await r.json() : null;
    if (!j?.access_token) throw new Error('sign-in'); ops = { key: j.access_token, until: Date.now() + (j.expires_in - 300) * 1000 };
  }
  const r = await fetch(VAMSYS + '/api/v3/operations' + path, { method: put ? how : 'GET', headers: { Authorization: 'Bearer ' + ops.key, Accept: 'application/json', ...(put ? { 'Content-Type': 'application/json' } : {}) }, body: put ? JSON.stringify(put) : undefined }); if (r.status === 401) ops.until = 0; if (!r.ok) throw Object.assign(new Error('status ' + r.status), { why: `${r.status}, ${await opsWhy(r)}`, sent: put }); return put ? null : r.json();
}
async function opsWhy(r) { const j = await r.json().catch(() => null); return (Object.entries(j?.errors || {}).map(([k, v]) => `${k}: ${[v].flat().join(' ')}`).join('\n') || String(j?.message || 'no reason given')).slice(0, 600); } // what vAMSYS does not accept
async function flightMap(env) { if (Date.now() - live.at > 30000) live = { at: Date.now(), data: (await opsGet(env, '/flight-map')).data || [] }; return live.data; }
// Flight Watch of OCC: what vGIA knows about the live flights, from the data of the pilot (/api/state): times, alternates, and the fuel expected at the destination after the last AFOB of the Nav Log. No names, no other flights
const WATCH = new Map(); // kept for 60 s per pilot
async function watchOf(env, l) {
  const out = {}; if (!env.PILOTS) return out; for (const [k, v] of WATCH) if (Date.now() - v.at > 6e4) WATCH.delete(k);
  for (const x of l) {
    const id = String(x.pilot?.username || '').toUpperCase(), cs = [x.booking?.callsign, x.booking?.flightNumber].map(flKey).filter(Boolean); if (!/^[A-Z]{3}\d{1,6}$/.test(id) || !cs.length) continue;
    try {
      if (!WATCH.has(id)) WATCH.set(id, { at: Date.now(), k: (await env.PILOTS.get(id))?.k || {} }); const { k } = WATCH.get(id), js = i => k[i]?.[1] ? JSON.parse(k[i][1]) : null;
      const [i, f] = Object.keys(k).filter(i => i.startsWith('f:')).map(i => [i.slice(2), js(i)]).filter(([, f]) => f && !f.closed && [f.callsign, f.no].some(c => cs.includes(flKey(c))) && Math.abs(f.std - Date.now()) < 864e5).sort((a, b) => Math.abs(a[1].std - Date.now()) - Math.abs(b[1].std - Date.now()))[0] || [], o = f && js('o:' + i); if (!o) continue;
      const w = o.wps || [], n = v => v == null || v === '' || !Number.isFinite(+String(v).replace(/[\s,]/g, '')) ? null : +String(v).replace(/[\s,]/g, ''), at = w.findLastIndex((_, j) => n(f.log?.[j]?.afob) !== null), fuel = at < 0 || !w.at(-1)?.rem || !Number.isFinite(w[at].rem) ? null : Math.round(n(f.log[at].afob) - w[at].rem + w.at(-1).rem);
      out[x.bookingId] = { std: f.std, sta: f.sta || 0, out: f.t?.out || 0, off: f.t?.off || 0, on: f.t?.on || 0, alt: (o.altns || []).map(a => a.icao).filter(Boolean).slice(0, 3), fuel, res: o.f?.res || 0, need: (o.f?.altn || 0) + (o.f?.res || 0) };
    } catch (e) { console.error('watch', id, e.message); }
  }
  return out;
}
async function liveFlights(req, env) { // answers are kept for 30 s, because vAMSYS allows 100 requests a minute for the whole airline
  if (!env.VAMSYS_OPS_ID || !env.VAMSYS_OPS_SECRET) return stop(503, 'not set up');
  try {
    if (!await isStaff(req, env)) return stop(403, 'staff only');
    await flightMap(env);
    const users = [...new Set(live.data.map(f => f.pilot?.username).filter(Boolean))];
    if (users.some(u => !names.has(u)) && Date.now() - namesAt > 6e5) { // the flight map has no names, the pilot list has
      namesAt = Date.now(); try { for (let c = '', i = 0; i < 20; i++) { const j = await opsGet(env, '/pilots?page[size]=100' + (c ? '&page[cursor]=' + encodeURIComponent(c) : '')); for (const p of j.data || []) names.set(p.username, p.name); c = j.meta?.next_cursor; if (!c) break; } } catch (e) { /* the ID is shown instead */ }
    }
    return json(JSON.stringify({ at: live.at, data: live.data, efb: await watchOf(env, live.data), names: Object.fromEntries(users.filter(u => names.has(u)).map(u => [u, names.get(u)])) }), 200, 'no-store');
  } catch (e) { return stop(502, e.message === 'sign-in' ? 'key' : 'no data'); }
}

// Position of every aircraft = arrival aerodrome of its last PIREP. The work is done in steps of 12 requests (limits of vAMSYS and of Cloudflare); more = ask again
const P = { at: 0, regsAt: 0, regs: new Map(), fleet: new Map(), ac: new Map(), occ: null, run: 0, fly: 0, ok: false, last: new Map(), ap: new Map(), top: 0, jobs: [] };
async function fleetStep(j, page) { // fleets and aircraft of vAMSYS
  if (j.k === 'fleet') { if (!j.c) P.run++; const r = await page('/fleet?', j.c), next = r.meta?.next_cursor; if (next) P.jobs.unshift({ k: 'fleet', c: next }); for (const f of r.data || []) P.jobs.unshift({ k: 'ac', f: f.id, t: f.code || '', n: f.name || '', h: !!f.hide_in_phoenix, p: f.max_pax }); return; }
  const r = await page('/fleet/' + j.f + '/aircraft?', j.c), next = r.meta?.next_cursor; if (next) P.jobs.unshift({ ...j, c: next });
  for (const a of r.data || []) { const reg = String(a.registration || '').toUpperCase().trim(); P.fleet.set(a.id, j.f); P.regs.set(a.id, reg.replace(/[^A-Z0-9]/g, '')); P.ac.set(a.id, { run: P.run, reg, type: j.t, fn: j.n, name: a.name || '', pax: a.passengers ?? j.p ?? '', selcal: a.selcal || '', hex: a.hexcode || '', fh: j.h, hide: !!a.hide_in_phoenix, rem: a.internal_remarks || '', at: a.created_at || '' }); }
}
// Two aircraft can have the same registration: the one of today and an old one for heritage flights (PK-GFS = 737 and F28). The first of the list is the one that MCC means:
// same type as in OCC, then the one created last in vAMSYS (user, 2026-12-26)
const vaIds = reg => [...P.regs].filter(([, r]) => r === reg).map(([i]) => i).sort((x, y) => { const a = P.ac.get(x), b = P.ac.get(y), t = P.occ?.get(reg)?.type; return (b?.type === t) - (a?.type === t) || String(b?.at).localeCompare(String(a?.at)) || y - x; });
async function fleetLoad(env, age = 216e5) {
  if (env.AIRCRAFT) try { P.occ = new Map((await env.AIRCRAFT.get()).map(a => [a.reg.replace(/[^A-Z0-9]/g, ''), a])); } catch (e) { console.error('fleet: OCC', e.message); }
  const now = Date.now(); let n = 25; if (now - P.regsAt > age && !P.jobs.some(j => /^(fleet|ac)$/.test(j.k))) { P.regsAt = now; P.jobs.unshift({ k: 'fleet' }); }
  while (n-- && regJob()) { const [j] = P.jobs.splice(regAt(), 1); try { await posStep(env, j); } catch (e) { P.jobs.unshift(j); throw e; } } if (regJob() || P.fly || !P.ok) throw new Error('loading'); // never a part of the fleet
}
async function posStep(env, j) {
  const page = (p, c) => opsGet(env, p + 'page[size]=100' + (c ? '&page[cursor]=' + encodeURIComponent(c) : ''));
  if (j.k === 'ap') { try { const d = (await opsGet(env, '/airports/' + j.id)).data || {}; P.ap.set(j.id, { icao: d.icao || d.iata || '', name: d.name || '' }); } catch (e) { if (e.message !== 'status 404') throw e; P.ap.set(j.id, { icao: '', name: '' }); } return; }
  if (j.k === 'fleet' || j.k === 'ac') { P.fly++; try { await fleetStep(j, page); } finally { P.fly--; } if (!P.fly && !regJob()) { for (const [i, a] of P.ac) if (a.run !== P.run) { P.ac.delete(i); P.regs.delete(i); P.fleet.delete(i); } P.ok = true; } return; } // aircraft that are no longer in vAMSYS are dropped
  const r = await page('/pireps?sort=-id&', j.c); let end = !r.meta?.next_cursor || j.n >= 15; // newest first
  for (const p of r.data || []) {
    if (p.id <= j.stop) { end = true; break; } j.max = Math.max(j.max, p.id); if (!p.aircraft_id || !p.arrival_airport_id || /reject|invalid/i.test(p.status || '') || (P.last.get(p.aircraft_id)?.id || 0) >= p.id) continue;
    P.last.set(p.aircraft_id, { id: p.id, ap: p.arrival_airport_id, dp: p.departure_airport_id, off: p.off_blocks_time || p.departure_time || '', cs: p.callsign || p.flight_number || '', at: p.on_blocks_time || p.landing_time || p.created_at || '' });
  }
  if (!j.stop && [...P.regs.keys()].every(i => P.last.has(i))) end = true;
  if (!end) P.jobs.unshift({ ...j, n: j.n + 1, c: r.meta.next_cursor }); else { P.top = Math.max(P.top, j.max); for (const i of new Set([...P.last].filter(([a]) => P.regs.has(a)).flatMap(([, v]) => [v.ap, v.dp]))) if (i && !P.ap.has(i)) P.jobs.push({ k: 'ap', id: i }); }
}
async function positions(req, env) {
  if (!env.VAMSYS_OPS_ID || !env.VAMSYS_OPS_SECRET) return stop(503, 'not set up');
  try {
    if (!await isStaff(req, env)) return stop(403, 'staff only'); const now = Date.now();
    if (!P.jobs.length && now - P.at > 6e5) { P.at = now; if (now - P.regsAt > 216e5) { P.regsAt = now; P.jobs.push({ k: 'fleet' }); } P.jobs.push({ k: 'pirep', n: 1, stop: P.top, max: 0 }); }
    for (let i = 0; i < 12 && P.jobs.length; i++) { const j = P.jobs.shift(); try { await posStep(env, j); } catch (e) { P.jobs.unshift(j); throw e; } }
    const data = {}; for (const [a, v] of P.last) if (P.regs.get(a) && P.ap.has(v.ap) && vaIds(P.regs.get(a))[0] === a) data[P.regs.get(a)] = { ...P.ap.get(v.ap), from: P.ap.get(v.dp)?.icao || '', off: v.off, cs: v.cs, at: v.at };
    return json(JSON.stringify({ more: P.jobs.length > 0, data }), 200, 'no-store');
  } catch (e) { return stop(502, e.message === 'sign-in' ? 'key' : 'no data'); }
}

// Last flights of one aircraft for the AML of vGIA, from the PIREPs of all pilots: IJV ID only, no names, no points or landing rates. more = ask again
const LOGS = new Map(), users = new Map(), regAt = () => P.jobs.findIndex(j => /^(fleet|ac)$/.test(j.k)), regJob = () => regAt() >= 0; // also behind other jobs, which other requests may have put in front
async function aircraftLog(req, env, url) {
  const reg = (url.searchParams.get('reg') || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!/^[A-Z0-9]{4,7}$/.test(reg)) return stop(400, 'bad request');
  if (!env.VAMSYS_OPS_ID || !env.VAMSYS_OPS_SECRET) return stop(503, 'not set up');
  try {
    if (!(await pilot(req, env)).id) return stop(403, 'pilots only'); const now = Date.now(), send = o => json(JSON.stringify(o), 200, 'no-store'); let n = 25;
    if (now - P.regsAt > 216e5 && !P.jobs.some(j => /^(fleet|ac)$/.test(j.k))) { P.regsAt = now; P.jobs.unshift({ k: 'fleet' }); }
    while (n && regJob()) { n--; const [j] = P.jobs.splice(regAt(), 1); try { await posStep(env, j); } catch (e) { P.jobs.unshift(j); throw e; } }
    const ids = vaIds(reg).slice(0, 1); if (!ids.length) return send({ more: regJob(), known: false, data: [] });
    let e = LOGS.get(reg);
    if (!e || now - e.at > 6e5) {
      e = { at: now, rows: [], total: { flights: 0, air: 0 } };
      for (const i of ids) {
        n -= 2; e.rows.push(...((await opsGet(env, `/pireps?filter[aircraft_id]=${i}&sort=-id&page[size]=25`)).data || []).filter(p => !/reject|invalid/i.test(p.status || '')));
        try { const s = (await opsGet(env, `/statistics/aircraft/${i}?from=2000-01-01&to=${new Date(now + 864e5).toISOString().slice(0, 10)}`)).data; if (e.total) { e.total.flights += s.pireps.accepted; e.total.air += s.flightTime.seconds; } } catch (x) { e.total = null; }
      }
      if (LOGS.size > 100) LOGS.clear(); LOGS.set(reg, e);
    }
    const aps = [...new Set(e.rows.flatMap(p => [p.departure_airport_id, p.arrival_airport_id]))].filter(i => i && !P.ap.has(i)), us = [...new Set(e.rows.map(p => p.pilot_id))].filter(i => i && !users.has(i));
    for (const i of us.splice(0, Math.max(0, n))) { n--; try { users.set(i, String((await opsGet(env, '/pilots/' + i)).data?.username || '')); } catch (x) { if (x.message !== 'status 404') throw x; users.set(i, ''); } }
    for (const id of aps.splice(0, Math.max(0, n))) await posStep(env, { k: 'ap', id });
    const ap = i => P.ap.get(i)?.icao || '';
    return send({ more: us.length + aps.length > 0, known: true, at: e.at, total: e.total, data: e.rows.map(p => ({ id: p.id, cs: p.callsign || p.flight_number || '', from: ap(p.departure_airport_id), to: ap(p.arrival_airport_id), off: p.off_blocks_time || p.departure_time || p.created_at, block: p.block_length || 0, air: p.flight_length || 0, fuel: p.fuel_used || 0, by: users.get(p.pilot_id) || '' })) });
  } catch (e) { return stop(502, e.message === 'sign-in' ? 'key' : 'no data'); }
}

// Aircraft in or out of service in vAMSYS, decided by MCC. Out of service = hidden from the pilots (hide_in_phoenix) with one own line in the internal remarks.
// Lines of others ([MX-AUTO] and [AOG-AUTO] of the tool vamsys-tdz) are never changed and are given back as "held", so that MCC sees them before it decides.
const MCCTAG = '[MCC]';
async function aircraftState(req, env, url) {
  if (!env.VAMSYS_OPS_ID || !env.VAMSYS_OPS_SECRET) return stop(503, 'not set up'); let reg0 = '';
  try {
    const who = await pilot(req, env); if (!who.ok) return stop(403, 'staff only'); const post = req.method === 'POST', b = post ? await req.json().catch(() => null) : null;
    const reg = reg0 = String((post ? b?.reg : url.searchParams.get('reg')) || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); const add = post ? b?.add === true : url.searchParams.has('add'), sb = post ? b?.sb === true : url.searchParams.has('sb'); if (!/^[A-Z0-9]{4,7}$/.test(reg) || post && !add && !sb && typeof b.out !== 'boolean') return stop(400, 'bad request'); const write = env.VAMSYS_WRITE === 'on'; if (post && !write) return stop(503, 'read only');
    if (add) { const n = await vaNew(env, reg); if (post) { vaAdded.add(reg); try { await opsGet(env, `/fleet/${n.id}/aircraft`, n.ac, 'POST'); } catch (e) { if (/^status 4/.test(e.message)) vaAdded.delete(reg); throw e; } P.regsAt = 0; console.log('fleet: added', reg, who.id); } return json(JSON.stringify({ fleet: n.fleet, ac: n.ac, write }), 200, 'no-store'); }
    if (sb) {
      const path = await vaPath(env, reg), a = P.occ?.get(reg); if (!a) return stop(404, 'unknown'); const only = post ? Object.keys(b.next || {}) : null; if (only && !only.length) return stop(400, 'bad request'); const d = await vaSb(env, path, a, only); if (!post) return json(JSON.stringify({ now: d.now, next: d.next, write }), 200, 'no-store');
      if (JSON.stringify(b.now) !== JSON.stringify(d.now) || JSON.stringify(b.next) !== JSON.stringify(d.next)) return stop(409, 'changed'); // not what the staff member has seen
      await opsGet(env, path, d.body); console.log('fleet: SimBrief values', reg, who.id); return json(JSON.stringify({ now: (await vaSb(env, path, a, only)).now, next: d.next, write }), 200, 'no-store');
    }
    const path = await vaPath(env, reg), get = async () => (await opsGet(env, path)).data; let a = await get(); if (post) { await vaSet(env, path, a, b.out, b.out ? b.note || 'Out of service' : '', who.id); a = await get(); }
    const l = vaLines(a); return json(JSON.stringify({ out: !!a.hide_in_phoenix, mcc: l.find(x => x.startsWith(MCCTAG)) || '', held: l.filter(vaHeld), write }), 200, 'no-store');
  } catch (e) { if (e.why) { // with code 422, because Cloudflare puts its own page in place of a 502
    console.log('fleet: refused by vAMSYS', reg0, e.why); return json(JSON.stringify({ error: 'refused', why: e.why, sent: e.sent }), 422, 'no-store'); } return e.message === 'loading' ? stop(503, 'loading') : /^(double|unknown|exists|no fleet|unit)$/.test(e.message) ? stop(404, e.message) : stop(500, e.message === 'sign-in' ? 'key' : e.message); }
}
// An aircraft of OCC that is not in vAMSYS yet: the fleet and the name are those of the aircraft of the same type and seats there. An unclear answer of vAMSYS is not repeated, or it would be there twice
const vaAdded = new Set();
async function vaNew(env, reg) {
  await fleetLoad(env); const a = P.occ?.get(reg), seats = x => ['sf', 'sc', 'sw', 'sy'].reduce((s, k) => s + (+x[k] || 0), 0); if (!a) throw new Error('unknown'); if (vaIds(reg).length || vaAdded.has(reg)) throw new Error('exists');
  const like = [...P.occ].filter(([, o]) => o.type === a.type).map(([r, o]) => ({ o, id: vaIds(r)[0] })).filter(x => P.ac.get(x.id)?.type === a.type), top = l => { const n = new Map(); for (const x of l) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((x, y) => y[1] - x[1])[0]?.[0]; };
  const id = top(like.filter(x => seats(x.o) === seats(a)).map(x => P.fleet.get(x.id))) ?? top(like.map(x => P.fleet.get(x.id))); if (!id) throw new Error('no fleet'); const same = like.filter(x => P.fleet.get(x.id) === id);
  return { id, fleet: P.ac.get(same[0].id).fn, ac: { name: top(same.filter(x => x.o.name === a.name).map(x => P.ac.get(x.id).name)) || a.name || a.type, registration: a.reg, selcal: String(a.selcal || '').replace(/[^A-Z]/g, '') || null, hexcode: a.hex || null, passengers: seats(a) || null, hide_in_phoenix: false } };
}
// Data of OCC as SimBrief override of the aircraft (user, 2026-12-26). now = values in vAMSYS, next = those of OCC (empty fields are left out), body = what is sent: the overrides as they are there with next put in.
// Cost index: that of the aircraft, otherwise the plan value of the type (CI_TYPE in js/costindex.js). The taxi fuel goes by aerodrome, see TAXI.
const pbnOf = p => String(p).toUpperCase().replace(/^\s*PBN\/?/, '').replace(/[^A-Z0-9]/g, ''); // codes only: SimBrief writes PBN/ itself, with ours it printed PBN/PBNA1B1 (user, 2026-12-27)
const CIPLAN = { A320: 18, B738: 13, B38M: 14, A332: 17, A333: 17, B77W: 22 };
async function vaSb(env, path, a, only) { // only = send just these values
  const v = (await opsGet(env, path + '?weight_unit=kg')).data, o = v.simbrief_overrides || {}; if (o.weight_unit && o.weight_unit !== 'kg') throw new Error('unit');
  const all = { ...o, acdata: { ...o.acdata }, dispatch: { ...o.dispatch } }, body = {}, now = {}, next = {}, code = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const put = (to, k, val, read = x => x) => { if (val == null || val === '' || Number.isNaN(val) || only && !only.includes(k)) return; const old = (to === body ? v : to)[k]; now[k] = old == null || old === '' ? null : read(typeof val === 'number' ? Math.round(old) : String(old)); next[k] = to[k] = val; }, num = x => +x > 0 ? +x : null;
  const i18 = String(a.rmk || '').match(/FPL item 18: *([^\n]*?)\.?(?:\n|$)/)?.[1].split(/, */) || [], ac = all.acdata, d = all.dispatch; // "FPL item 18: NAV/RNP2, PER/C." in the remarks of OCC
  put(body, 'selcal', code(a.selcal), code); put(body, 'hexcode', code(a.hex), code);
  for (const [k, f] of [['oew', 'dow'], ['mzfw', 'mzfw'], ['mtow', 'mtow'], ['mlw', 'mlw'], ['maxfuel', 'fuel'], ['ceiling', 'ceil']]) put(ac, k, num(a[f]));
  put(all, 'paxwgt', num(a.wpax)); put(all, 'bagwgt', num(a.wbag));
  put(ac, 'cat', a.wake); put(ac, 'engines', a.eng); put(ac, 'equip', a.eq); put(ac, 'transponder', a.xpdr); put(ac, 'pbn', a.pbn && pbnOf(a.pbn)); put(ac, 'per', i18.find(x => /^PER\/[A-E]$/.test(x))?.slice(4)); put(ac, 'extrarmk', i18.filter(x => !x.startsWith('PER/')).join(' '));
  if (typeof a.bias === 'number') put(d, 'fuelfactor', (1 + a.bias / 100).toFixed(3), x => (+x).toFixed(3));
  if (a.crz === 'CI' && (num(a.ci) || CIPLAN[a.type])) { put(d, 'cruisemode', 'CI'); put(d, 'cruisesub', String(num(a.ci) || CIPLAN[a.type])); }
  put(d, 'climb', a.clb); put(d, 'descent', a.des); put(d, 'etopsruleselector', /^A34/.test(a.type) ? '' : a.etops ? String(a.etops) : /^(A33|B77)/.test(a.type) ? '180' : ''); /* A330 and B777: 180 minutes (user, 2026-12-27); vAMSYS has no ETOPS per route, js/etops.js of vGIA decides that */ put(d, 'contpct', a.type === 'A320' ? '0.05/5' : '0.05/15'); put(d, 'resvrule', '30'); // fuel policy: 5 % or 15 minutes, final reserve 30 minutes
  delete all.weight_unit; const so = filled(all); if (so) body.simbrief_overrides = so; return { now, next, body }; // kilograms are the default of vAMSYS; it keeps pounds, so 43 901 kg comes back as 43 900.9
}
// Taxi-out minutes of an aerodrome to vAMSYS (user, 2026-12-26). vAMSYS has no taxi fuel for an aircraft: the fuel of the plan = these minutes x taxi fuel flow of the SimBrief profile.
// Minutes = taxi fuel in the company OFPs of 2025 and 2026 / flow of the type (B738 12, A330 25, B77W 33 kg/min); those of the 737 where it flies. Aerodromes not listed stay as they are
const TAXI = { WIII: 29, WADD: 22, WARR: 21, WIMM: 22, WICC: 22, WIPP: 19, WITT: 18, WIBB: 18, WIOO: 19, WIHH: 20, WIEE: 24, WAAA: 23, WAHH: 23, WAHI: 19, WAHS: 20, WAJJ: 20, WAKK: 18, WALL: 18, WALS: 20, WSSS: 30, VTBS: 23, VHHH: 33, VOHS: 29, OJAI: 29, OEJN: 29, OEMA: 27, EHAM: 39, EGSS: 25 };
// Enroute alternates and track numbers of a route for the pilots (js/etops.js of vGIA), newest OFP first; without an OFP that way the ones of the way back, turned round
// Runway ends of OurAirports (public domain), second source for the runway of an OFP PDF. Read again at the start of every AIRAC cycle of 28 days (user, 2026-12-27); OurAirports itself has no cycles, so this is its newest state on that day
const airac = t => { const at = Date.UTC(2026, 0, 22) + Math.floor((t - Date.UTC(2026, 0, 22)) / 24192e5) * 24192e5, y = new Date(at).getUTCFullYear(); return String(y % 100).padStart(2, '0') + String(Math.floor((at - Date.UTC(y, 0, 1)) / 24192e5) + 1).padStart(2, '0'); };
const RWYOLD = { WARQ: 'WAHQ', WARS: 'WAHS', WARJ: 'WAHH', WABP: 'WAYY', WIPT: 'WIEE', WIPA: 'WIJJ', WIPK: 'WIKK' }; // OurAirports still has the former codes; the same list as in database/mkrwyends.py
export function rwyRead(csv, want) {
  const out = new Map(), rows = csv.split(/\r?\n/), cut = l => [...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => (m[1] ?? m[2] ?? '').trim()), head = cut(rows[0]), col = k => head.indexOf(k), C = ['airport_ident', 'length_ft', 'closed', 'le_ident', 'le_latitude_deg', 'le_longitude_deg', 'he_ident', 'he_latitude_deg', 'he_longitude_deg'].map(col); if (C.includes(-1)) throw new Error('other columns');
  for (const l of rows.slice(1)) { const q = l.match(/^\d+,\d+,"([A-Z]{4})"/)?.[1], i = RWYOLD[q] || q; if (!want.has(i)) continue; const f = cut(l), [, len, shut, ...e] = C.map(k => f[k]); if (shut === '1' || !(+len >= 5900) || ![e[0], e[3]].every(x => /^\d\d?[LCR]?$/.test(x)) || ![1, 2, 4, 5].every(k => e[k] && isFinite(e[k]))) continue;
    out.set(i, [...(out.get(i) || []), e.map((x, k) => k % 3 ? (+x).toFixed(4) : x.replace(/^(\d)(?!\d)/, '0$1')).join(',')]); }
  return [...out].sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => k + '|' + v.join(';')).join('\n');
}
let rwyAt = 0;
export async function rwyTick(env) {
  if (!env.RUNWAYS || Date.now() - rwyAt < 36e5) return; rwyAt = Date.now(); // after a failure again in an hour; the list before stays
  try {
    const now = airac(Date.now()), d = await env.RUNWAYS.get(); if (d?.airac === now) return; const base = (await (await env.ASSETS.fetch(new Request('http://efb/gia/js/rwyends.js'))).text()).match(/`([^`]*)`/)[1], n = t => t.split('\n').length;
    const r = await fetch('https://davidmegginson.github.io/ourairports-data/runways.csv', { signal: AbortSignal.timeout(6e4) }); if (!r.ok) throw new Error('status ' + r.status);
    const txt = rwyRead(await r.text(), new Set(base.split('\n').map(l => l.slice(0, 4)))); if (n(txt) < n(d?.txt || base) * .95) throw new Error('only ' + n(txt) + ' aerodromes'); await env.RUNWAYS.put({ airac: now, at: Date.now(), txt }); console.log('runways: AIRAC', now, n(txt), 'aerodromes');
  } catch (e) { console.error('runways', e.message); }
}
async function enroute(req, env, url) {
  const a = url.searchParams.get('from') || '', b = url.searchParams.get('to') || ''; if (!/^[A-Z]{4}$/.test(a) || !/^[A-Z]{4}$/.test(b)) return stop(400, 'bad request'); if (!env.ROUTES) return stop(503, 'not set up');
  try {
    if (!(await pilot(req, env)).id) return stop(403, 'pilots only'); const d = await env.ROUTES.get() || {}, l = d.enroute || [], tracks = (d.routes || []).filter(r => r.from === a && r.to === b && r.tracks?.length).map(r => ({ type: r.type, route: r.route, nbr: r.tracks[0] })), of = (x, y) => l.filter(e => e.from === x && e.to === y), go = of(a, b);
    const sets = go.length ? go : of(b, a).map(e => ({ ...e, altn: [...e.altn].reverse() })); return json(JSON.stringify({ sets: sets.map(({ type, altn, last, notRom }) => ({ type, altn, last, notRom })).sort((x, y) => x.last < y.last ? 1 : -1), tracks }), 200, 'no-store');
  } catch (e) { return stop(502, 'no answer'); }
}
// Company NOTAMs of staff in vAMSYS (user, 2026-12-28), read with the key of the pilot who asks, at most every 10 min. One that is deleted there stays here, marked gone. set = for which flights staff want it in the Briefing Package
// Every pilot confirms each NOTAM (user, 2026-12-28): env.ACKS holds { NOTAM: { IJV ID: [[version, time of the server], ...] } }. The version goes over the words only, so a changed text must be confirmed again, a new picture not; the first time of a version stays
const noVer = n => { let h = 5381; for (const c of `${n.title} ${n.content} ${n.url}`.replace(/<[^>]*>|&nbsp;/g, ' ').replace(/\s+/g, ' ')) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
let ackJob = Promise.resolve();
// Mark as read in vAMSYS counts here too (user, 2026-12-28), for each pilot with the own key, asked at most every 2 min. vAMSYS gives no time, so the entry [version, time, 'va'] holds when the EFB has seen it. Only when the pilot has no entry for the NOTAM yet: after a changed text vAMSYS still says read. Taken back in vAMSYS = taken back here
const noSeen = new Map(), noRead = async (env, d, who, l) => {
  noSeen.set(who.id, Date.now()); if (!env.ACKS) return; const on = new Map(l.map(n => [+n.id, n.is_read === true]));
  await (ackJob = ackJob.catch(() => { }).then(async () => {
    const a = await env.ACKS.get() || {}; let ch = false;
    for (const n of d.l) { if (!on.has(n.id)) continue; const x = a[n.id]?.[who.id]; if (on.get(n.id)) { if (!x?.length) { (a[n.id] ??= {})[who.id] = [[noVer(n), Date.now(), 'va']]; ch = true; } } else if (x?.some(y => y[2])) { a[n.id][who.id] = x.filter(y => !y[2]); if (!a[n.id][who.id].length) delete a[n.id][who.id]; ch = true; } }
    if (ch) await env.ACKS.put(a);
  }));
};
const noSend = async (env, d, who) => { const a = await env.ACKS?.get() || {}, me = {}; for (const n of d.l) { const x = a[n.id]?.[who.id]?.at(-1); if (x) me[n.id] = x; } return json(JSON.stringify({ ...d, l: d.l.map(n => ({ ...n, v: noVer(n) })), me }), 200, 'no-store'); };
async function noAcks(env) { // for staff: who has confirmed what, and which pilots have flown our types in the last 30 days
  const fl = {}, day = Date.now() - 2592e6; if (env.VAMSYS_OPS_ID && !names.size) try { await usersNeed(env, [0]); } catch { }
  if (env.SAFETY) await safUse(env, d => { for (const x of Object.values(d.r)) if (x.by && x.in >= day && /^PK-?G/.test(x.reg) && x.ty) (fl[x.by] ??= []).includes(x.ty) || fl[x.by].push(x.ty); return false; });
  const a = await env.ACKS?.get() || {}, ids = new Set([...Object.keys(fl), ...Object.values(a).flatMap(x => Object.keys(x))]); return json(JSON.stringify({ a, fl, names: Object.fromEntries([...ids].map(i => [i, names.get(i) || ''])) }), 200, 'no-store');
}
async function coNotams(req, env, url) {
  if (!env.NOTAMS) return stop(503, 'not set up');
  try {
    const who = await pilot(req, env); if (!who.id) return stop(403, 'pilots only'); let d = await env.NOTAMS.get() || { at: 0, l: [], set: {} }; if (url.searchParams.has('acks')) return who.ok ? noAcks(env) : stop(403, 'staff only');
    if (req.method === 'POST') {
      const b = await req.json().catch(() => null);
      if (b?.ack) {
        if (!env.ACKS) return stop(503, 'not set up'); const n = d.l.find(x => x.id === b.ack), v = n && noVer(n); if (!n) return stop(404, 'unknown'); if (b.v !== v) return stop(409, 'changed'); let at = 0;
        await (ackJob = ackJob.catch(() => { }).then(async () => { const a = await env.ACKS.get() || {}, l = (a[n.id] ??= {})[who.id] ??= [], o = l.find(x => x[0] === v && !x[2]); if (o) { at = o[1]; return; } at = Date.now(); l.push([v, at]); if (l.length > 20) l.shift(); await env.ACKS.put(a); })); return json(JSON.stringify({ at, v }), 200, 'no-store');
      }
      if (!who.ok) return stop(403, 'staff only'); const s = b?.set, ok = (l, re, n) => Array.isArray(l) && l.length <= n && l.every(x => re.test(x)); if (!d.l.some(n => n.id === b?.id) || s && !(ok(s.types, /^[A-Z0-9]{4}$/, 12) && ok(s.ap, /^[A-Z]{4}$/, 24) && ok(s.flt, /^[A-Z]{3}\d{1,4}[A-Z]?$/, 24))) return stop(400, 'bad request');
      if (s) d.set[b.id] = { show: !!s.show, types: s.types, ap: s.ap, flt: s.flt, by: who.id }; else delete d.set[b.id]; await env.NOTAMS.put(d); return noSend(env, d, who);
    }
    if (Date.now() - d.at > 6e5 || Date.now() - (noSeen.get(who.id) || 0) > 12e4) try {
      const r = await fetch(VAMSYS + '/api/v3/pilot/notams', { headers: { Authorization: req.headers.get('Authorization'), Accept: 'application/json' } }), l = r.ok ? (await r.json()).data : null; if (!Array.isArray(l) || !l.length) throw new Error('status ' + r.status);
      if (Date.now() - d.at > 6e5) {
      const now = l.map(n => ({ id: +n.id, title: String(n.title || ''), content: String(n.content || '').slice(0, 20000), url: /^https:\/\//.test(n.url) ? n.url : '', tag: n.tag || '', priority: n.priority || '', must_read: !!n.must_read, start_showing: n.start_showing, stop_showing: n.stop_showing, created_at: n.created_at }));
      d = await env.NOTAMS.get() || d; d.l = [...now, ...d.l.filter(o => !now.some(n => n.id === o.id)).map(o => ({ ...o, gone: o.gone || Date.now() }))]; d.at = Date.now(); await env.NOTAMS.put(d);
      }
      await noRead(env, d, who, l);
    } catch (e) { console.log('company notams', e.message); if (!d.at) return stop(502, 'no data'); }
    return noSend(env, d, who);
  } catch (e) { return stop(500, 'no data'); }
}
// Company routes of OCC (user, 2026-12-27): routes, alternates, enroute alternates and taxi fuel from the company OFPs, made by database/mkroutes.py. Staff bring the file in; it replaces the one before
async function companyRoutes(req, env) {
  if (!env.ROUTES) return stop(503, 'not set up');
  try {
    const who = await pilot(req, env); if (!who.ok) return stop(403, 'staff only'); if (req.method === 'GET') return json(JSON.stringify(await env.ROUTES.get() || {}), 200, 'no-store');
    const t = await req.text(), b = t.length < 3e6 ? (() => { try { return JSON.parse(t); } catch { return null; } })() : null, L = ['routes', 'alternates', 'enroute', 'taxi', 'rom'], ap = x => /^[A-Z]{4}$/.test(x);
    if (!b || !/^\d{4}-\d\d-\d\d$/.test(b.made) || L.some(k => !Array.isArray(b[k])) || !b.routes.length || b.routes.some(r => !ap(r?.from) || !ap(r.to) || typeof r.route !== 'string') || !Array.isArray(b.romEnroute)) return stop(400, 'bad request');
    const d = { made: b.made, ofps: +b.ofps || 0, by: who.id, at: Date.now(), romEnroute: b.romEnroute.filter(ap), ...Object.fromEntries(L.map(k => [k, b[k]])), load: Array.isArray(b.load) ? b.load : [] }; await env.ROUTES.put(d); console.log('company routes', who.id, d.routes.length); return json(JSON.stringify(d), 200, 'no-store');
  } catch (e) { return stop(500, e.message === 'sign-in' ? 'key' : 'no data'); }
}
// Company route and cost index in the routes of vAMSYS (user, 2026-12-28), staff only. GET: the current Garuda routes with what vAMSYS holds. POST { id, now, next }: one route, only these two fields, only when vAMSYS still holds what the staff member has seen
const rvOf = x => ({ route: String(x.route || '').trim(), ci: x.cost_index == null ? '' : String(x.cost_index) });
async function routeVals(req, env) {
  if (!env.VAMSYS_OPS_ID || !env.VAMSYS_OPS_SECRET) return stop(503, 'not set up'); let why = '';
  try {
    const who = await pilot(req, env); if (!who.ok) return stop(403, 'staff only'); const write = env.VAMSYS_WRITE === 'on';
    if (req.method === 'POST') {
      if (!write) return stop(503, 'read only'); const b = await req.json().catch(() => null), n = b?.next, put = {}, id = +b?.id;
      if (!Number.isInteger(id) || id < 1 || !b.now || !n || n.route !== undefined && !/^[A-Z0-9 \/+]{2,1500}$/.test(n.route) || n.ci !== undefined && !/^\d{1,3}$/.test(n.ci)) return stop(400, 'bad request'); if (n.route !== undefined) put.route = n.route; if (n.ci !== undefined) put.cost_index = n.ci; if (!Object.keys(put).length) return stop(400, 'bad request');
      const one = async () => { const j = await opsGet(env, '/routes/' + id); return j.data || j; }, x = await one(), v = rvOf(x); if (!/^(GIA|PAS)/i.test(x.callsign || '')) return stop(400, 'bad request'); if (v.route !== b.now.route || v.ci !== b.now.ci) return stop(409, 'changed');
      try { await opsGet(env, '/routes/' + id, put); } catch (e) { if (/^status (429|5\d\d)$/.test(e.message) && !/^500/.test(e.why || '')) throw e; why = e.why || e.message; }
      console.log('route', x.callsign, who.id, why); const now = why ? v : rvOf(await one()); if (SCH.v?.has(id)) SCH.v.set(id, now); return json(JSON.stringify({ now, why }), 200, 'no-store');
    }
    if (!SCH.v || Date.now() - SCH.at > 6e5) await (SCH.run ||= schRead(env).finally(() => { SCH.run = null; })); await fleetLoad(env);
    const ty = {}; for (const [i, a] of P.ac) if (!a.fh) (ty[P.fleet.get(i)] ??= new Set()).add(a.type);
    return json(JSON.stringify({ write, at: SCH.at, r: SCH.r.filter(x => !/H$/.test(x.cs)).map(x => ({ id: x.id, cs: x.cs, from: x.from, to: x.to, t: [...new Set(x.f.flatMap(f => [...(ty[f] || [])]))].sort(), ...SCH.v.get(x.id) })) }), 200, 'no-store');
  } catch (e) { console.error('route values', e.message); return /^status (429|5\d\d)$/.test(e.message) ? stop(503, 'loading') : stop(500, e.message === 'sign-in' ? 'key' : 'no data'); }
}
async function taxiTimes(req, env) {
  if (!env.VAMSYS_OPS_ID || !env.VAMSYS_OPS_SECRET) return stop(503, 'not set up');
  try {
    const who = await pilot(req, env); if (!who.ok) return stop(403, 'staff only'); const write = env.VAMSYS_WRITE === 'on', post = req.method === 'POST'; if (post && !write) return stop(503, 'read only');
    const read = async () => { const l = {}; for (let c = '', i = 0; i < 20; i++) { const j = await opsGet(env, '/airports?page[size]=100' + (c ? '&page[cursor]=' + encodeURIComponent(c) : '')); for (const a of j.data || []) if (TAXI[a.icao]) l[a.icao] = { id: a.id, now: a.taxi_out_minutes ?? null, next: TAXI[a.icao] }; c = j.meta?.next_cursor; if (!c) return l; } throw new Error('too many'); };
    let l = await read(), why = ''; if (post) {
      const b = await req.json().catch(() => null), k = Object.keys(l); if (!b?.now || k.length !== Object.keys(b.now).length || k.some(i => b.now[i] !== l[i].now)) return stop(409, 'changed'); // not what the staff member has seen
      try { for (const i of k) if (l[i].now !== l[i].next) await opsGet(env, '/airports/' + l[i].id, { taxi_out_minutes: l[i].next }); } catch (e) { why = e.why || e.message; } console.log('taxi times', who.id, why); l = await read();
    }
    return json(JSON.stringify({ l, write, why, all: TAXI }), 200, 'no-store');
  } catch (e) { return stop(500, e.message === 'sign-in' ? 'key' : 'no data'); }
}
// Without empty fields and empty parts: vAMSYS answered 500 when they were sent back
const filled = o => { const l = Object.entries(o).map(([k, v]) => [k, v && typeof v === 'object' && !Array.isArray(v) ? filled(v) : v]).filter(([, v]) => v != null && v !== ''); return l.length ? Object.fromEntries(l) : null; };
const vaLines = a => String(a.internal_remarks || '').split('\n').filter(Boolean), vaHeld = l => /^\[(MX|AOG)-AUTO\]/.test(l);
async function vaPath(env, reg) { // address of an aircraft in vAMSYS
  await fleetLoad(env); const ids = vaIds(reg); if (!ids.length || ids.length > 1 && !P.occ) throw new Error(ids.length ? 'double' : 'unknown'); return `/fleet/${P.fleet.get(ids[0])}/aircraft/${ids[0]}`;
}
async function vaSet(env, path, a, hide, note, by) {
  const rem = [...vaLines(a).filter(l => !l.startsWith(MCCTAG)), ...(note ? [`${MCCTAG} ${note.replace(/[^\x20-\x7E]+/g, ' ').trim().slice(0, 120)} (${by}, ${new Date().toISOString().slice(0, 16)}Z)`] : [])].join('\n'); await opsGet(env, path, { hide_in_phoenix: hide, internal_remarks: rem || null });
  const x = P.ac.get(a.id); if (x) Object.assign(x, { hide, rem });
}
// Aircraft of vAMSYS for MCC and vGIA, sent with the AML when something has changed. k: why it cannot be booked: mx = maintenance and aog = AOG (marks of the tool vamsys-tdz or of staff), out = hidden without a reason,
// '' = in service, or hidden only because the AML says so (d.va). Pilots get only the aircraft with a k, without the remarks. o: another aircraft with the same registration, after the one that MCC means (vaIds).
const FL = { true: { s: '', v: '' }, false: { s: '', v: '' } };
function fleetList(d, staff) {
  if (!P.ok) return null; const m = new Map();
  for (const [id, a] of P.ac) {
    const ids = vaIds(P.regs.get(id)), main = ids[0] === id, l = vaLines({ internal_remarks: a.rem }), held = l.find(vaHeld) || '', own = l.find(x => x.startsWith(MCCTAG)) || '', key = Object.keys(d.va || {}).find(r => r.replace(/[^A-Z0-9]/g, '') === a.reg.replace(/[^A-Z0-9]/g, ''));
    const k = !a.hide && !a.fh ? '' : held ? held.startsWith('[MX') ? 'mx' : 'aog' : main && key && !d.va[key].was && !a.fh ? '' : own ? 'aog' : 'out';
    m.set(id, { ...(main ? {} : { o: 1 }), ...(ids.length > 1 ? { c: a.at.slice(0, 10) } : {}), r: a.reg, t: a.type, f: a.fn, n: a.name, p: a.pax, s: a.selcal, x: a.hex, k, w: k ? (held || own).replace(/^\[[^\]]*\] ?/, '').replace(/ ?\(auto\)$/, '') : '' });
  }
  const l = [...m.values()].filter(a => a.r && (staff || a.k && !a.o)).sort((a, b) => (a.o || 0) - (b.o || 0)).map(a => staff ? a : { r: a.r, k: a.k }), s = JSON.stringify(l), c = FL[staff]; if (s !== c.s) Object.assign(c, { s, v: crypto.randomUUID().slice(0, 8) }); return { v: c.v, l };
}

// vAMSYS follows the AML: an aircraft that is AOG is out of service there until MCC returns it to service. Called every minute by server.mjs and after each change.
// Every 2 minutes it also reads the newest PIREPs, for the logbook (logStep) and for hard landings: a hard landing of an aircraft of OCC opens a page in the AML (amlHard in gia/js/amldb.js). d.hl = start of this check, older PIREPs are left alone.
// d.va = { reg: { was } } holds the aircraft that were taken out of service here; was = already hidden before, for another reason, so it stays hidden afterwards
let hardAt = 0;
async function hardStep(env, use, rows) {
  if (!env.AML.hard || !P.ok || !P.occ) return; const hits = []; let from = 0, known = {};
  await use(d => { from = d.hl; known = Object.fromEntries(rows.map(r => ['hl' + r.id, Object.hasOwn(d.p, 'hl' + r.id)])); if (from) return false; d.hl = hardAt; return true; }); if (!from) return;
  for (const r of rows) {
    const reg = P.regs.get(r.aircraft_id), a = P.occ.get(reg), id = 'hl' + r.id, at = Date.parse(r.landing_time || r.on_blocks_time || r.created_at); if (!a || vaIds(reg)[0] !== r.aircraft_id || known[id] || !(Date.parse(r.created_at) >= from) || !at || /reject|invalid/i.test(r.status || '') || r.type === 'claim') continue;
    const p = { id, reg: a.reg, type: a.type, cs: r.callsign || r.flight_number || '', at: Math.min(at, hardAt), day: Date.parse(r.off_blocks_time || r.departure_time) || at, ft: r.flight_length || 0, hl: { fpm: r.landing_rate, g: r.landing_g, at: hardAt } }; if (!env.AML.hard({ ...p })) continue;
    for (const [k, i] of [['dep', r.departure_airport_id], ['arr', r.arrival_airport_id]]) try { const x = i && (await opsGet(env, '/airports/' + i)).data; p[k] = x?.iata || x?.icao || ''; } catch (e) { p[k] = ''; }
    env.AML.hard(p); hits.push(p);
  }
  if (hits.length) await use(d => { for (const p of hits.reverse()) { if (Object.hasOwn(d.p, p.id)) continue; p.seq = d.seq[p.reg] || 0; d.seq[p.reg] = (p.seq + 1) % 100; d.p[p.id] = [++d.n, p]; console.log('aml: hard landing', p.reg, p.cs, p.hl.fpm, p.hl.g); } return true; });
}
// Logbook (user, 2026-12-26): when the PIREP of a flight is in vAMSYS, the flight in the data of its pilot gets the mark pirep, with the times that the pilot has not entered, and is kept for good:
// env.LOGBOOK holds { v, id, f, o, hold } per PIREP = flight, flight plan and the open AML items of the aircraft at that moment. Every later change of the flight is kept too, a flight that the pilot removes stays here.
const PIR = new Map(), pirBad = r => /reject|invalid/i.test(r.status || '') || r.type === 'claim', msOf = x => Date.parse(x || '') || 0, minOf = x => Math.floor(msOf(x) / 6e4) * 6e4; let usersAt = 0;
const flKey = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^(GIA|GA)(?=\d)/, '').replace(/^IP(?=\d)/, 'PAS').replace(/^(PAS)?0+/, '$1'); // the two airlines have the same numbers
async function usersNeed(env, ids) { // IJV IDs of the pilots, read page by page and at most every 10 min
  if (ids.every(i => users.get(i)) || Date.now() - usersAt < 6e5) return; usersAt = Date.now();
  for (let c = '', i = 0; i < 30; i++) { const j = await opsGet(env, '/pilots?page[size]=100' + (c ? '&page[cursor]=' + encodeURIComponent(c) : '')); for (const p of j.data || []) { users.set(p.id, String(p.username || '').toUpperCase()); names.set(p.username, p.name); } c = j.meta?.next_cursor; if (!c) break; }
}
async function logStep(env, rows) {
  if (!env.LOGBOOK || !env.PILOTS) return; for (const [i, r] of PIR) if (Date.now() - r.at > 864e6) PIR.delete(i); let n = 25;
  const l = rows.filter(r => !PIR.has(r.id) && !pirBad(r) && Date.now() - msOf(r.created_at) < 864e6), who = new Set(); if (!l.length) return; await usersNeed(env, l.map(r => r.pilot_id));
  for (const r of l) {
    const id = users.get(r.pilot_id); if (!id) continue; for (const i of [r.departure_airport_id, r.arrival_airport_id]) if (i && !P.ap.has(i) && n-- > 0) await posStep(env, { k: 'ap', id: i }); if (n < 0) break; // the rest next time
    const ap = i => P.ap.get(i)?.icao || '';
    PIR.set(r.id, { id: r.id, at: msOf(r.created_at), by: id, cs: [r.callsign, r.flight_number].map(flKey).filter(Boolean), from: ap(r.departure_airport_id), to: ap(r.arrival_airport_id), out: minOf(r.off_blocks_time), off: minOf(r.departure_time), on: minOf(r.landing_time), in: minOf(r.on_blocks_time), fuel: r.fuel_used || 0 }); who.add(id);
  }
  for (const id of who) await stLock(id, async () => { const d = await env.PILOTS.get(id), l = d ? await logMatch(env, d, id) : []; if (!l.length) return; await env.PILOTS.put(id, d); for (const i of l) await logKeep(env, d, id, i); });
}
// PIREPs of the last 10 days, as long as vGIA keeps a closed flight, that have no flight yet. Same call sign or flight number, same departure aerodrome, planned time within 12 hours; the nearest one counts
async function logMatch(env, d, id) {
  const l = [...PIR.values()].filter(r => r.by === id), hit = []; if (!l.length) return hit; const fl = []; for (const [k, v] of Object.entries(d.k)) if (k.startsWith('f:') && v[1]) try { fl.push([k.slice(2), JSON.parse(v[1])]); } catch (e) { /* not a flight */ }
  for (const r of l) {
    if (fl.some(([, f]) => f.pirep?.id === r.id) || await env.LOGBOOK.has(r.id)) continue; const t = r.out || r.off || r.at, from = i => { try { return JSON.parse(d.k['o:' + i][1]).from.icao; } catch (e) { return ''; } };
    const x = fl.filter(([i, f]) => !f.pirep && [f.callsign, f.no].some(c => r.cs.includes(flKey(c))) && Math.abs(f.std - t) < 432e5 && (!r.from || !from(i) || from(i) === r.from)).sort((a, b) => Math.abs(a[1].std - t) - Math.abs(b[1].std - t))[0]; if (!x) continue;
    const [i, f] = x; f.t ||= {}; f.pirep = { id: r.id, at: r.at, fuel: r.fuel }; if (!f.aml?.sign) for (const k of ['out', 'off', 'on', 'in']) f.t[k] ||= r[k]; const out = Number(String(f.fuel?.out || '').replace(/[\s,]/g, '')); if (out > r.fuel && r.fuel > 0 && !f.fuel.in) f.fuel.in = String(Math.round(out - r.fuel));
    d.k['f:' + i] = [d.k['f:' + i][0] + 1, JSON.stringify(f)]; hit.push(i); console.log('logbook: PIREP', r.id, id, f.callsign);
  }
  return hit;
}
const planOf = (e, to) => { // what FOQA and the reports of OCC need from a flight with the EFB: bonus points and entries of the Nav Log (navlog.js), delay code; trip fuel, taxi fuel and fuel bias of the OFP, not after a diversion
  const f = e?.o?.f, n = v => Number.isFinite(+v) ? +v : 0; return !e?.f || !f ? {} : { eb: NAVLOG.navBonus(e.f, e.o.wps) || undefined, nv: (l => l.length ? l : undefined)(NAVLOG.navOwn(e.f, e.o.wps)), dc: String(e.f.rep?.dc || '').slice(0, 4), ...(n(f.trip) > 0 && (!to || !e.o.to?.icao || e.o.to.icao === to) && { pf: [n(f.trip), n(f.taxi), n(e.o.perf)] }) };
};
async function logKeep(env, d, id, i) { // writes the flight into the logbook, when it has a PIREP
  let f; try { f = JSON.parse(d.k['f:' + i]?.[1] || 'null'); } catch (e) { return; } const o = d.k['o:' + i]?.[1]; if (!f?.pirep || !o) return; const old = await env.LOGBOOK.get(f.pirep.id); if (old && old.id !== id) return;
  const hold = old?.hold || await amlRead(env, p => p.reg === f.reg && p.fid !== f.id && ['hil', 'review', 'shop'].includes(p.st)); const e = { v: 1, id, at: Date.now(), f, o: JSON.parse(o), hold }; let nl;
  if (env.SAFETY) await safUse(env, d => { const r = d.r[f.pirep.id], x = r && planOf(e, r.to); nl = r?.nl; if (!r || Object.keys(x).every(k => JSON.stringify(x[k]) === JSON.stringify(r[k]))) return false; Object.assign(r, x); return true; }).catch(e => console.error('reports', e.message)); // the delay code can come after the PIREP
  if (nl && JSON.stringify(nl) !== JSON.stringify(f.auto)) { f.auto = structuredClone(nl); d.k['f:' + i] = [d.k['f:' + i][0] + 1, JSON.stringify(f)]; await env.PILOTS.put(id, d); } // the automatic Nav Log goes to the pilot, vGIA shows it after the signature
  await env.LOGBOOK.put(f.pirep.id, e);
}
const amlRead = (env, ok) => { let l = []; if (!env.AML) return l; const r = amlJob.then(async () => { const d = await env.AML.get(); if (d) l = Object.values(d.p).map(x => x[1]).filter(ok).map(p => structuredClone(p)); await env.AML.put(d, false); return l; }); amlJob = r.catch(() => { }); return r; };
// GET: log = one flight of the logbook, for staff and its pilot; otherwise for staff the newest PIREPs of all pilots, or those of the IJV ID in pilot. kept = briefing package and AML are there, more = ask again
async function logbook(req, env, url) {
  if (!env.LOGBOOK) return stop(503, 'not set up'); const q = k => (url.searchParams.get(k) || '').toUpperCase(), send = o => json(JSON.stringify(o), 200, 'no-store');
  try {
    const who = await pilot(req, env), log = q('log'), one = q('pilot'); if (!who.id) return stop(403, 'pilots only');
    if (log) {
      if (!/^\d{1,12}$/.test(log)) return stop(400, 'bad request'); const e = await env.LOGBOOK.get(+log); if (!e || !who.ok && e.id !== who.id) return stop(404, 'unknown');
      const own = await amlRead(env, p => p.fid === e.f.id), strip = p => { if (who.ok || p.byId === who.id) return p; const { pre0, ...x } = p; return { ...x, by: p.src === 'mcc' ? 'MCC' : '' }; }; return send({ ...e, hold: e.hold.filter(p => !own.some(x => x.id === p.id)).map(strip), own: own.map(strip) });
    }
    if (!who.ok) return stop(403, 'staff only'); if (!env.VAMSYS_OPS_ID || !env.VAMSYS_OPS_SECRET) return stop(503, 'not set up'); if (one && !/^[A-Z]{3}\d{1,6}$/.test(one)) return stop(400, 'bad request'); let pid = 0;
    if (one) { const f = () => [...users].find(([, u]) => u === one)?.[0]; pid = f(); if (!pid) { await usersNeed(env, [0]); pid = f(); } if (!pid) return send({ rows: [], more: false }); }
    const rows = (await opsGet(env, `/pireps?${pid ? `filter[pilot_id]=${pid}&` : ''}sort=-id&page[size]=100`)).data || [], ap = i => P.ap.get(i)?.icao || ''; let n = 25; await usersNeed(env, rows.map(r => r.pilot_id));
    const miss = [...new Set(rows.flatMap(r => [r.departure_airport_id, r.arrival_airport_id]))].filter(i => i && !P.ap.has(i)); for (const id of miss.splice(0, n)) await posStep(env, { k: 'ap', id });
    return send({ more: miss.length > 0, rows: await Promise.all(rows.map(async r => { const by = users.get(r.pilot_id) || ''; return { id: r.id, by, name: names.get(by) || '', cs: r.callsign || r.flight_number || '', from: ap(r.departure_airport_id), to: ap(r.arrival_airport_id), reg: P.ac.get(r.aircraft_id)?.reg || '', off: msOf(r.off_blocks_time || r.departure_time || r.created_at), block: r.block_length || 0, air: r.flight_length || 0, fuel: r.fuel_used || 0, fpm: r.landing_rate, g: r.landing_g, st: r.status || '', kept: await env.LOGBOOK.has(r.id) }; })) });
  } catch (e) { console.error('logbook', e.message); return stop(500, e.message === 'sign-in' ? 'key' : 'no data'); }
}
// FOQA, first called Safety Suite (user, 2026-12-27): one record per PIREP, worked out here from the ACARS data in vAMSYS (position reports, touchdowns, events), for staff only (OM-A 25.4). vAMSYS gives the data, not the verdict.
// env.SAFETY keeps { r: { PIREP: record }, w: { PIREP: { finding: { by, at, note } } }, done }; w = findings taken back by staff, they do not count for the grade. SAFV goes up when the rules change: all records are then worked out again.
const SAFV = 5, SAF0 = Date.UTC(2025, 11, 1), FTM = .3048, hardG = ty => ty === 'B738' ? 2.1 : 1.8; // the same limits as amlHardG in gia/js/amldb.js
export const AP = { sink: 1000, tol: 100, ias: 20, spd: 25, lo: 2.2, hi: 4, trk: 5 }; // OM-A 11.6.1 as far as the data shows it. tol = accuracy of the position reports, ias = VREF to VREF + 20 as change of airspeed, spd = the same for ground speed with 5 kt for wind when there is no airspeed, lo to hi = descent angle
const SQ = new Map(); let safJob = Promise.resolve(), safBusy = false, safBack = { c: '', end: false }, safErr = '';
const arr = x => Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : [], numOf = x => x === null || x === '' || x === undefined || !Number.isFinite(+x) ? null : +x;
const mDist = (a, b) => { const k = Math.PI / 180, y = (b.la - a.la) * k, x = (b.lo - a.lo) * k * Math.cos((a.la + b.la) / 2 * k); return Math.hypot(x, y) * 6371000; }, mBrg = (a, b) => Math.atan2((b.lo - a.lo) * Math.cos((a.la + b.la) / 2 * Math.PI / 180), b.la - a.la) * 180 / Math.PI;
const utcOf = v => msOf(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d+)?$/.test(v || '') ? v.replace(' ', 'T').replace(/(\.\d{3})\d+$/, '$1') + 'Z' : v); // the times in pirep_data are UTC without saying so
function safReport(d) { // landing report of ACARS: [height, airspeed, vertical speed, gear] at about 2000, 1500, 1000, 500, 300, 200, 100, 50 ft and lower
  return arr(d.pirep_data?.landing_report).flatMap(e => Object.values(e || {})).filter(x => x && typeof x === 'object').map(x => [numOf(x.altitude), numOf(x.airspeed), numOf(x.vertical_speed), String(x.gear || '')]).filter(x => x[0] !== null && x[1] !== null).sort((a, b) => b[0] - a[0]);
}
function safEvents(d, on, re) { // times at which flaps or gear were moved, as far as ACARS tells them: lists in pirep_data, otherwise lines of the log
  const at = e => { const v = e?.timestamp_iso ?? e?.time ?? e?.timestamp ?? e?.created_at ?? e?.at ?? e?.date; if (typeof v === 'number') return v > 1e12 ? v : v > 1e9 ? v * 1000 : 0; const m = /^(\d{1,2}):(\d\d)(?::(\d\d))?$/.exec(v || ''); if (!m) return utcOf(v); const t = Math.floor(on / 864e5) * 864e5 + (m[1] * 3600 + m[2] * 60 + +(m[3] || 0)) * 1000; return t - on > 432e5 ? t - 864e5 : on - t > 432e5 ? t + 864e5 : t; };
  const l = Object.entries(d.pirep_data || {}).filter(([k, v]) => re.test(k) && Array.isArray(v)).flatMap(([, v]) => v), g = l.some(e => at(e)) ? l : arr(d.log).filter(e => re.test(String(e?.message ?? e?.text ?? ''))); return g.map(at).filter(Boolean).sort((a, b) => a - b);
}
export function safApproach(pos, d = {}) { // position reports together with the landing report: airspeed and gear come from the report, without position reports also the sink rate
  const rep = safReport(d), o = safTrack(pos, d) || (rep.length ? { p: [], c: [null, null] } : null); if (!o) return null; o.r = rep.filter(x => x[0] >= 45 && x[0] <= 2100).map(x => x.slice(0, 3));
  for (const [i, h] of [1000, 500].entries()) {
    const s = rep.filter(x => x[0] >= 45 && x[0] <= h + 60), a = s[0]; if (!a || a[0] < h - 60 || s.length < 3) continue;
    const c = o.c[i] ??= { h, sink: Math.max(0, ...s.filter(x => x[0] >= 90 && x[2] !== null).map(x => -x[2])), spd: null, gs: null, ang: null, trk: null, cfg: null, bad: [], rep: 1 }; c.ias = Math.max(...s.map(x => Math.abs(x[1] - s.at(-1)[1]))); c.kt = a[1]; c.bad = c.bad.filter(k => k !== 'spd'); if (c.ias > AP.ias) c.bad.push('spd');
    if (c.rep && c.sink > AP.sink + AP.tol) c.bad.push('sink'); if (/up/i.test(a[3]) && !c.cfg?.includes('gear')) c.cfg = [...c.cfg || [], 'gear']; else if (a[3]) c.cfg ??= []; if (c.cfg?.length && !c.bad.includes('cfg')) c.bad.push('cfg');
  }
  const [k, f] = o.c; o.s = !f ? 'na' : f.bad.length ? 'un' : !k ? 'na' : k.bad.length ? 'vmc' : 'ok'; return o; // vmc = stable at 500 ft only
}
const safPos = pos => arr(pos).map(x => ({ t: msOf(x.created_at), a: +x.altitude, la: +x.latitude, lo: +x.longitude, gs: +x.groundspeed, ph: +x.phase })).filter(x => x.t && Number.isFinite(x.a) && Number.isFinite(x.la) && Number.isFinite(x.lo)).sort((a, b) => a.t - b.t);
function safTrack(pos, d) { // final approach to the last touchdown; null = the reports do not show it
  const p = safPos(pos);
  let td = -1; for (let i = 1; i < p.length; i++) if (p[i].ph >= 9 && p[i - 1].ph < 9) td = i; if (td < 1) return null; // phase 9 = touchdown and roll-out
  const el = p.slice(td, td + 5).map(x => x.a).sort((a, b) => a - b), field = el[el.length >> 1], T = p[td], h = x => x.a - field; let i0 = td; while (i0 > 0 && h(p[i0 - 1]) < 2000 && T.t - p[i0 - 1].t < 6e5) i0--;
  const tr = p.slice(Math.max(0, i0 - 1), td + 1), i100 = tr.findLastIndex(x => h(x) >= 100), low = tr[i100], ev = { flaps: safEvents(d, T.t, /flap/i), gear: safEvents(d, T.t, /gear/i) }, out = { field, p: [], c: [] };
  const step = Math.ceil(tr.length / 45); out.p = tr.filter((x, i) => i % step === 0 || i === tr.length - 1).map(x => [Math.round(mDist(x, T)), Math.round(h(x)), Math.round(x.gs), Math.round((x.t - T.t) / 1000)]);
  for (const g of [1000, 500]) {
    const i = tr.findLastIndex(x => h(x) >= g), s = i < 0 || i100 <= i ? [] : tr.slice(i, i100 + 1); if (s.length < 3 || s.some((x, k) => k && x.t - s[k - 1].t > 15000)) { out.c.push(null); continue; }
    const a = s[0], c = { h: g, sink: 0, spd: Math.round(Math.max(...s.map(x => Math.abs(x.gs - low.gs)))), gs: Math.round(a.gs), ang: +(Math.atan2((h(a) - h(low)) * FTM, mDist(a, T) - mDist(low, T)) * 180 / Math.PI).toFixed(1), trk: +Math.abs((mBrg(a, low) - mBrg(low, T) + 540) % 360 - 180).toFixed(1), cfg: null, bad: [] };
    for (let x = 0; x < s.length; x++) { const y = s.findIndex((q, k) => k > x && q.t - s[x].t >= 10000); if (y > 0) c.sink = Math.max(c.sink, Math.round((s[x].a - s[y].a) / (s[y].t - s[x].t) * 6e4)); }
    if (ev.flaps.length || ev.gear.length) c.cfg = ['flaps', 'gear'].filter(k => ev[k].some(t => t > a.t + 4000 && t < T.t - 2000)); // moved after this height
    if (c.sink > AP.sink + AP.tol) c.bad.push('sink'); if (c.spd > AP.spd) c.bad.push('spd'); if (c.ang < AP.lo || c.ang > AP.hi) c.bad.push('ang'); if (mDist(low, T) > 200 && c.trk > AP.trk) c.bad.push('trk'); if (c.cfg?.length) c.bad.push('cfg'); out.c.push(c);
  }
  return out;
}
// More than 250 kt below 10,000 ft is no finding and no event: ATC can ask for it, and the data does not show that (user, 2026-12-27). Real overspeed still counts
export const spd10 = n => /\b250 ?(k|ias)|(speed|\bk(ts?|nots?)\b).*(\b10[,.]?000|\bFL ?100|\b10k)\b|(\b10[,.]?000|\bFL ?100|\b10k)\b.*(speed|\bk(ts?|nots?)\b)/i.test(n);
export function safFind(d, ap, plan, ty) { // findings { k: key, n: 2 major or 1 minor, t: text } and the other values of the record
  const pd = d.pirep_data || {}, fi = [], add = (k, n, t) => fi.some(x => x.k === k) || fi.push({ k, n, t }), td = arr(pd.touchdowns).at(-1), land = arr(pd.landings).at(-1), o = {}, list = x => arr(x).filter(s => s?.name).slice(0, 60).map(s => [String(s.name).slice(0, 120), +s.points || 0]);
  o.sc = list(pd.scores); o.bo = list(pd.bonus_scores); const ft = numOf(td?.distance_from_start_ft), rem = numOf(td?.lda); if (td?.runway || td?.landed_on) o.rw = String(td.runway || td.landed_on).replace(/^RW/i, '').slice(0, 4); if (ft !== null) o.d = Math.round(ft * FTM); if (ft !== null && rem !== null) o.l = Math.round((ft + rem) * FTM); if (numOf(td?.speed)) o.spd = +td.speed;
  const f = numOf(land?.fuel); if (f !== null) o.fob = Math.round(/lb/i.test(land.fuel_unit || '') ? f * .45359237 : f);
  if (ap?.s === 'un') add('unst', 2, 'Landed after an unstable approach (not stable at 500 ft)');
  if (d.landing_g >= hardG(ty)) add('hard', 2, `Hard landing, ${d.landing_g} G`);
  if (o.d < 0) add('short', 2, `Touchdown ${-o.d} m before the runway`); else if (o.l && o.d > Math.min(900, o.l / 3)) add('long', 1, `Touchdown beyond the touchdown zone, ${o.d} m from the start of runway ${o.rw || ''}`.trim());
  if (o.fob && plan?.f?.res > 0 && o.fob < plan.f.res) add('fuel', 2, `Landed with ${o.fob} kg, less than the final reserve of ${Math.round(plan.f.res)} kg`);
  for (const e of arr(d.log)) { const m = String(e?.message ?? ''); if (/unlimited\s*[-_]?\s*fuel/i.test(m) && !/\b(off|disabled?|false|no|0)\b/i.test(m)) { add('unl', 2, 'Unlimited fuel was on'); break; } }
  for (const [n, p] of [...o.sc, ...o.bo]) if (p < 0 && !/^(TDZ|CDA):/.test(n) && !spd10(n)) add('sc:' + n, !/taxi/i.test(n) && /strike|crash|stall|over-?\s?weight|\bMLW\b|over-?\s?speed|lift-?\s?off pitch|terrain|gpws/i.test(n) ? 2 : 1, n); // events that ACARS has recorded; the number of points does not count here
  return { ...o, fi };
}
// Classic FOQA events in three levels (user, 2026-12-27): statistics only, they do not count for the grade. Limits [low, medium, high] are our own, set after a look at real PIREPs; the same for all types, except the G at touchdown of the 737-800 (HGS8; user, 2026-12-29).
export const EVL = { rto: [60, 80, 100], top: [9, 10, 11], tob: [4, 6, 8], gup: [400, 700, 1000], fup: [800, 600, 400], rod: [1500, 1800, 2200], gdn: [1500, 1200, 1000], fdn: [1200, 1000, 500], stp: [3.7, 4.1, 4.6], shl: [2.5, 2.2, 1.9], spd: [15, 20, 30], bnk: [8, 12, 16], hgs: [1.5, 1.65, 1.8], ptd: [8, 9, 10], btd: [3, 5, 8], bnc: [2, 3, 4] }, HGS8 = [1.8, 1.95, 2.1], hgsOf = ty => ty === 'B738' ? HGS8 : EVL.hgs;
const evLv = (v, [a, b, c]) => a < c ? (v >= c) + (v >= b) + (v >= a) : (v <= c) + (v <= b) + (v <= a);
export function safEvt(pos, d, ap, f, ty) { // [key, level 1 to 3, value]; ga = go-around, level 0, is only counted. Heights in ft above the aerodrome, from the position reports at the time of the event
  const ev = [], pd = d.pirep_data || {}, add = (k, v, lv = evLv(v, EVL[k])) => { if (v !== null && Number.isFinite(v) && lv > 0) ev.push([k, lv, +v.toFixed(2)]); }, t = e => utcOf(e?.time), p = safPos(pos), td = arr(pd.touchdowns).at(-1), lo = arr(pd.liftoff)[0];
  const T = p.length ? p.find((x, i) => i && x.ph >= 9 && p[i - 1].ph < 9 && !p.slice(i).some((y, k, q) => k && y.ph >= 9 && q[k - 1].ph < 9)) : null, L = t(lo), air = p.filter(x => x.t >= L && (!T || x.t <= T.t)), at = ms => { const i = p.findIndex(x => x.t >= ms); if (i < 1 || p[i].t - p[i - 1].t > 3e4) return null; return p[i - 1].a + (p[i].a - p[i - 1].a) * (ms - p[i - 1].t) / (p[i].t - p[i - 1].t || 1); };
  if (L && air.length > 20) {
    const gnd = p.filter(x => x.t < L), dep = gnd.at(-1)?.a, gear = arr(pd.gear_changes), flap = arr(pd.flaps_air).filter(e => t(e) > L), h = (e, z) => { const a = e && at(t(e)); return a === null || a === undefined ? null : Math.round(a - z); };
    add('top', numOf(lo.max_pitch ?? lo.pitch)); add('tob', numOf(lo.roll)); let r = 0; for (let i = 0, m = 0; i < gnd.length; i++) { m = Math.max(m, gnd[i].gs); if (gnd[i].gs < 40) { if (m >= 60) r = Math.max(r, m); m = 0; } } add('rto', r);
    if (dep !== undefined) { const g = gear.find(e => /rais|up/i.test(e.change) && t(e) >= L), x = flap[0]; if (g && t(g) - L < 6e5) add('gup', h(g, dep)); if (x && t(x) - L < 6e5) add('fup', Math.max(0, h(x, dep) ?? 9999)); }
    // no event for more than 250 kt below 10,000 ft: ATC can ask for it (user, 2026-12-27)
    if (T) {
      const z = ap?.field ?? T.a, H = x => x.a - z, low = air.filter(x => H(x) < 2500 && T.t - x.t < 4e5); let q = 0; for (let i = 0; i < low.length; i++) { const y = low.find(x => x.t - low[i].t >= 15000); if (y && H(y) > 900 && y.t - low[i].t < 3e4) q = Math.max(q, (low[i].a - y.a) / (y.t - low[i].t) * 6e4); } add('rod', Math.round(q));
      const g = gear.filter(e => /low|down/i.test(e.change) && t(e) < T.t).at(-1), x = flap.filter(e => t(e) < T.t - 1000).at(-1); if (g && t(g) > L) add('gdn', h(g, z)); if (x && T.t - t(x) < 9e5) add('fdn', h(x, z));
      let n = 0, top = -1e9, min = 1e9, down = false; for (const y of air) { if (!down) { top = Math.max(top, y.a); if (top - y.a > 700) { down = true; min = y.a; } } else { min = Math.min(min, y.a); if (y.a - min > 700) { if (min - z < 1500) n++; down = false; top = y.a; } } } if (n) ev.push(['ga', 0, n]);
    }
  }
  const c = ap?.c[0] || ap?.c[1]; if (ap?.s === 'vmc') ev.push(['uns', 1, 1]); else if (ap?.s === 'un') ev.push(['uns', ap.c[1].bad.length > 1 ? 3 : 2, ap.c[1].bad.length]);
  if (c) { if (c.ang !== null) { add('stp', c.ang); add('shl', c.ang); } if (c.ias !== undefined) add('spd', c.ias); }
  add('bnk', Math.max(0, ...arr(pd.landing_report).flatMap(e => Object.values(e || {})).filter(x => +x?.altitude <= 510 && +x.altitude >= 45).map(x => Math.abs(+x.roll) || 0))); const hg = numOf(d.landing_g ?? td?.rate_g); add('hgs', hg, evLv(hg, hgsOf(ty)));
  if (td) { add('ptd', numOf(td.pitch)); add('btd', numOf(td.roll)); const l = arr(pd.touchdowns).map(t).filter(Boolean).sort((a, b) => a - b); add('bnc', l.filter(x => l.at(-1) - x < 3e4).length); }
  if (f.l > 0 && f.d !== undefined) { const z = Math.min(900, f.l / 3); if (f.d >= 0) add('dep', f.d, evLv(f.d, [z * .9, z, z * 1.35])); else add('sho', f.d, 3); if (f.d >= 0 && f.d < 150) add('sho', f.d, f.d < 75 ? 2 : 1); }
  return ev;
}
// Automatic Nav Log (user, 2026-12-28): airborne, TOC, TOD and landed on every flight; in between at most every 60 min, above 2 h every 45 min, above 3 h every 30 min, at the last OFP waypoint within that time.
// Times and levels come from the position reports. These hold no fuel: ACARS gives it at take-off and landing only, in between it follows the fuel plan of the OFP (without an OFP the time).
export function navAuto(pos, d, log) {
  const all = safPos(pos), off = msOf(d.departure_time) || all.find(x => x.gs > 80)?.t, on = msOf(d.landing_time) || all.findLast(x => x.gs > 80)?.t; let p = all.filter(x => x.t >= off && x.t <= on); if (p.length < 3 || on - off < 3e5) return undefined;
  let lt = 0; p = p.filter((x, i) => (x.t - lt >= 2e4 || i === p.length - 1) && (lt = x.t)); const near = t => p.reduce((a, x) => Math.abs(x.t - t) < Math.abs(a.t - t) ? x : a), pd = d.pirep_data || {}, kg = x => { const v = numOf(x?.fuel); return v > 0 ? /lb/i.test(x.fuel_unit || '') ? v * .45359237 : v : null; }, own = v => +String(v ?? '').replace(/[\s,]/g, '') || null;
  const top = Math.max(...p.map(x => x.a)), lvl = (x, y) => x.a > top * .7 && Math.abs(x.a - near(y).a) < 200, toc = p.find(x => x.t + 3e5 <= on && lvl(x, x.t + 3e5)) || p.find(x => x.a > top - 300), tod = p.findLast(x => x.t - 3e5 >= off && lvl(x, x.t - 3e5)) || p.findLast(x => x.a > top - 300);
  const o = log?.o, w = Array.isArray(o?.wps) ? o.wps : [], ps = []; let k0 = 0; // passed waypoints: nearest report within 10 NM, in the order of the plan
  w.slice(0, -1).forEach((q, i) => { const c = { la: +q.lat, lo: +q.lon }; if (q.lat == null || !Number.isFinite(c.la + c.lo)) return; let b = -1, m = 18520; for (let k = k0; k < p.length; k++) { const x = mDist(p[k], c); if (x < m) { m = x; b = k; } } if (b >= 0) { k0 = b; ps.push({ i, t: p[b].t, w: String(q.id || ''), r: numOf(q.rem) }); } });
  const R1 = numOf(w.at(-1)?.rem), R0 = numOf(o?.f?.tkof) ?? (R1 === null || !(o?.f?.trip > 0) ? null : R1 + o.f.trip), pl = R0 > R1 && R1 !== null ? [{ t: off, r: R0 }, ...ps.filter(x => x.r !== null && x.r < R0 && x.r > R1 && x.t > off && x.t < on), { t: on, r: R1 }] : [{ t: off, r: 1 }, { t: on, r: 0 }], part = t => { const j = Math.max(1, pl.findIndex(x => x.t >= t)), a = pl[j - 1], b = pl[j], r = a.r + (b.r - a.r) * (b.t > a.t ? (t - a.t) / (b.t - a.t) : 1); return (pl[0].r - r) / (pl[0].r - pl.at(-1).r); };
  const fo = kg(arr(pd.takeoffs)[0]) ?? ((x, y) => x && x > y ? x - y : null)(own(log?.f?.fuel?.out), numOf(o?.f?.taxi) || 0), fe = kg(arr(pd.landings).at(-1)) ?? (fo && d.fuel_used > 0 && fo > d.fuel_used ? fo - d.fuel_used : null), row = (t, x = {}) => { const a = near(t).a; return { t: Math.round(t / 6e4) * 6e4, ...x, fl: Math.max(0, x.k ? Math.round(a / 100) : Math.abs(a - Math.round(a / 1000) * 1000) < 300 ? Math.round(a / 1000) * 10 : Math.round(a / 100)), fob: fo && fe && fo > fe ? Math.round(fo - (fo - fe) * part(t)) : null }; };
  const ev = (k, x, re) => { const i = w.findIndex(q => re.test(q.id)); return row(x.t, { k, ...(i >= 0 && { i, w: String(w[i].id) }) }); }, l = [row(off, { k: 'Airborne' }), ev('TOC', toc, /TOC|T\/C/), ...(tod.t > toc.t ? [ev('TOD', tod, /TOD|T\/D/)] : []), row(on, { k: 'Landed', ...(w.length && (x => !x || !o.to?.icao || o.to.icao === x)(P.ap.get(d.arrival_airport_id)?.icao) && { i: w.length - 1, w: String(w.at(-1).id || '') }) })];
  const h = (on - off) / 36e5, iv = (h > 3 ? 30 : h > 2 ? 45 : h >= 1 ? 60 : 1e4) * 6e4, evs = new Set(l.map(x => x.i)); for (let t = off; on - t > iv;) { const x = ps.findLast(q => q.t <= t + iv && q.t > t + iv / 2 && !evs.has(q.i)), u = x?.t ?? t + iv; if (Math.abs(u - toc.t) > 3e5 && Math.abs(u - tod.t) > 3e5 && on - u > 3e5) l.push(row(u, x && { i: x.i, w: x.w })); t = u; }
  return l.sort((a, b) => a.t - b.t);
}
async function safUse(env, fn) { const r = safJob.then(async () => { const d = await env.SAFETY.get() || { r: {}, w: {} }; let save = false; try { save = fn(d); } finally { await env.SAFETY.put(d, !!save); } return save; }); safJob = r.catch(() => { }); return r; }
export async function safStep(env, rows, n = 24) { // the newest PIREPs first, then page by page back to SAF0. Two requests per PIREP, because vAMSYS allows 100 a minute for the whole airline
  if (!env.SAFETY || !P.ok || safBusy) return; safBusy = true; const fill = [], out = [], keep = async () => { const x = out.splice(0); if (x.length) await safUse(env, d => { for (const q of x) d.r[q.id] = d.r[q.id]?.vb ? { ...q, vb: [-1, -1] } : q; return true; }); }, now = Date.now(), take = l => safUse(env, d => {
    let ch = false; for (const r of l) {
      const x = d.r[r.id]; if (r.type === 'claim' || msOf(r.created_at) < SAF0) continue; if (x && x.v === SAFV && !(x.e && now - msOf(r.created_at) > 9e5)) { const s = { st: r.status || '', pts: r.points || 0, bon: r.bonus_sum || 0 }; if (Object.keys(s).some(k => x[k] !== s[k])) { if (x.vb && x.bon !== s.bon) x.vb = [-1, -1]; Object.assign(x, s); ch = true; } /* the bonus was changed in vAMSYS: bonStep looks again */ } else if (!SQ.has(r.id)) SQ.set(r.id, r); // e = read in the first 15 min: once more after that, because other tools of the airline still add points
    } return ch;
  });
  try {
    await take(rows); for (let i = 0; i < 3 && !safBack.end && SQ.size < n; i++) { const j = await opsGet(env, '/pireps?sort=-id&page[size]=100' + (safBack.c ? '&page[cursor]=' + encodeURIComponent(safBack.c) : '')), l = j.data || []; await take(l); safBack = { c: j.meta?.next_cursor || '', end: !j.meta?.next_cursor || !l.length || l.every(r => msOf(r.created_at) < SAF0) }; }
    const l = [...SQ.values()].sort((a, b) => b.id - a.id).slice(0, n); await usersNeed(env, l.map(r => r.pilot_id));
    for (const i of new Set(l.flatMap(r => [r.departure_airport_id, r.arrival_airport_id]))) if (i && !P.ap.has(i)) await posStep(env, { k: 'ap', id: i });
    const one = async r => {
      let d = r, pos = []; if (!(r.no > 4)) try { d = { ...r, ...(await opsGet(env, '/pireps/' + r.id)).data }; const j = await opsGet(env, `/pireps/${r.id}/position-reports`); pos = Array.isArray(j) ? j : j.data; } catch (e) { if (/^status 5/.test(e.message)) e.one = true; if (e.message !== 'status 404') throw e; } // after five tries without the details
      try { await work(r, d, pos); } catch (e) { e.one = true; throw e; }
    }, work = async (r, d, pos) => {
      const ap = safApproach(pos, d), log = env.LOGBOOK && await env.LOGBOOK.has(r.id) ? await env.LOGBOOK.get(r.id) : null, plan = log?.o || null, bk = d.booking || {}, a = i => P.ap.get(i)?.icao || '', ac = P.ac.get(r.aircraft_id);
      const f = safFind(d, ap, plan, ac?.type); out.push({ v: SAFV, ...(now - msOf(r.created_at) < 9e5 && { e: 1 }), id: r.id, by: users.get(r.pilot_id) || '', cs: r.callsign || r.flight_number || '', reg: ac?.reg || '', ty: ac?.type || '', from: a(r.departure_airport_id), to: a(r.arrival_airport_id), out: msOf(r.off_blocks_time || r.departure_time || r.created_at), off: msOf(r.departure_time), on: msOf(r.landing_time), in: msOf(r.on_blocks_time || r.landing_time || r.created_at), air: r.flight_length || 0, fu: r.fuel_used || 0, std: msOf(bk.departure_time) || log?.f?.std || 0, sta: msOf(bk.arrival_time || bk.estimated_arrival_time) || log?.f?.sta || 0, ...planOf(log, a(r.arrival_airport_id)), fpm: r.landing_rate ?? null, g: r.landing_g ?? null, st: d.status || '', pts: d.points || 0, bon: d.bonus_sum || 0, net: r.network || '', ap: ap || { s: 'na', p: [], c: [] }, ...f, ev: safEvt(pos, d, ap, f, ac?.type), nl: navAuto(pos, d, log) }); if (log?.id && log.f?.id) fill.push([log.id, log.f.id]); SQ.delete(r.id);
    };
    let err = ''; for (let i = 0; i < l.length; i += 3) { // three at a time; a PIREP that cannot be read (one) does not hold up the others
      const x = await Promise.allSettled(l.slice(i, i + 3).map(one)); let all = null; x.forEach((q, k) => { const e = q.reason; if (!e) return; if (e.one) { const r = l[i + k]; r.no = (r.no || 0) + 1; err = e.message; console.error('safety: PIREP', r.id, e.message); } else all = e; });
      if (all) throw all; if (out.length >= 8) await keep();
    }
    safErr = err;
  } catch (e) { safErr = e.message; console.error('safety', e.message); }
  try { await keep(); if (env.PILOTS) for (const [id, i] of fill) await stLock(id, async () => { const d = await env.PILOTS.get(id); if (d) await logKeep(env, d, id, i); }); } catch (e) { console.error('safety: not saved', e.message); } finally { safBusy = false; }
}
// Bonus points of the EFB to the PIREP in vAMSYS (user, 2026-12-28): r.eb = [Nav Log, AML] as earned, r.vb = as written, r.ve = why not. vAMSYS replaces the whole list, so it is read just before and every other
// line is sent back as it was; when the lines do not add up to the bonus of the PIREP nothing is written. 20 min after the PIREP, when other tools of the airline have added theirs. A reprocess in vAMSYS drops the lines: then again (take in safStep).
const EFBB = ['EFB: Nav Log every hour (OM-A 13.6.1)', 'EFB: AML signed'], bonNo = new Map(); let bonBusy = false;
export async function bonStep(env) {
  if (env.VAMSYS_WRITE !== 'on' || !env.SAFETY || bonBusy) return; bonBusy = true; const now = Date.now(), todo = [], put = (id, x) => safUse(env, d => !!d.r[id] && !!Object.assign(d.r[id], x));
  try {
    await safUse(env, d => { for (const r of Object.values(d.r)) if (r.eb && now - r.in > 12e5 && now - r.in < 12096e5 && !r.e && !/reject|invalid/i.test(r.st) && (bonNo.get(r.id) || 0) < now && String(r.vb || [0, 0]) !== String(r.eb)) todo.push([r.id, [...r.eb]]); return false; });
    for (const [id, eb] of todo.slice(0, 5)) try {
      const d = (await opsGet(env, '/pireps/' + id)).data; if (now - msOf(d.created_at) < 12e5) continue; const l = arr(d.pirep_data?.bonus_scores), sum = x => x.reduce((s, q) => s + q.points, 0);
      if (l.some(q => !q?.name || !Number.isInteger(q.points)) || sum(l) !== (d.bonus_sum || 0)) throw new Error('the bonus lines in vAMSYS do not add up');
      const next = [...l.filter(q => !EFBB.includes(q.name)), ...EFBB.flatMap((name, i) => eb[i] ? [{ name, points: eb[i] }] : [])]; if (JSON.stringify(next) !== JSON.stringify(l)) { await opsGet(env, `/pireps/${id}/bonus-points`, { points: next }); console.log('bonus: PIREP', id, String(eb)); }
      await put(id, { vb: eb, ve: undefined, bon: sum(next), bo: next.slice(0, 60).map(q => [String(q.name).slice(0, 120), q.points]) });
    } catch (e) { bonNo.set(id, now + 36e5); console.error('bonus: PIREP', id, e.message, e.why || ''); await put(id, { ve: String(e.why || e.message).slice(0, 200) }); if (/^status (401|403|429)/.test(e.message)) break; } // once more after an hour
  } catch (e) { console.error('bonus', e.message); } finally { bonBusy = false; }
}
// GET: q = quarter such as 2026-4, or the last months such as 6m and 12m; pilot = only this IJV ID; the records without the details; id = one record; raw = what vAMSYS holds for one PIREP; mine = My FOQA, for every signed-in pilot, the own PIREPs only, without the notes of staff. POST { id, k, note }: takes a finding back or, without a note, puts it in force again
const safQ = ms => { const d = new Date(ms); return d.getUTCFullYear() + '-' + (Math.floor(d.getUTCMonth() / 3) + 1); };
const safIn = q => { if (!/^(6|12)m$/.test(q)) return ms => safQ(ms) === q; const d = new Date(); d.setUTCMonth(d.getUTCMonth() - parseInt(q)); return ms => ms >= +d; };
// 737 gate at 1,000 ft in all weather (company NOTAM 5897; user, 2026-12-28): a landing that was stable at 500 ft only waits for staff. Confirmed (ok) = unstable, taken back = stable; until then it does not count. Landings from 28 Dec 2026 WIB on, older ones are left out (user)
export const safGate = r => r.ap?.s === 'vmc' && /^(B738|B38M)$/.test(r.ty) && /^PK-?G/.test(r.reg) && r.in >= GATE0 && !/reject|invalid/i.test(r.st);
const GATE0 = Date.UTC(2026, 11, 27, 17), safSee = (r, w = {}) => { const g = safGate(r), fi = r.fi.filter(f => !spd10(f.k) && !(f.k === 'hard' && r.g < hardG(r.ty))); return { fi: g ? [{ k: 'gate', n: 2, t: 'Landed after an approach that was not stable at 1,000 ft (737)' }, ...fi] : fi, ap: g && w.gate?.ok ? 'un' : r.ap.s, off: [...Object.keys(w).filter(k => !w[k].ok), ...(g && !w.gate ? ['gate'] : [])], ...(g && !w.gate && { wait: 1 }) }; }; // off = findings that do not count
// Messages of FOQA to the pilot about one PIREP (user, 2026-12-28): d.m = { PIREP: [{ at, by, s: subject, t: text, rd: read by the other side, p: 1 = answer of the pilot }] }. The pilot sees no name of the staff member, and can answer only when staff have written about this PIREP
const safMsg = (l = [], mine) => l.map(({ by, ...m }) => mine ? m : { ...m, by });
async function safety(req, env, url) {
  if (!env.SAFETY || !env.VAMSYS_OPS_ID || !env.VAMSYS_OPS_SECRET) return stop(503, 'not set up'); const send = o => json(JSON.stringify(o), 200, 'no-store'), id = url.searchParams.get('id'), raw = url.searchParams.get('raw'), num = x => /^\d{1,12}$/.test(x); let out;
  try {
    const who = await pilot(req, env), me = url.searchParams.has('mine'), mine = req.method === 'GET' && me; if (!who.id || !who.ok && !me) return stop(403, 'staff only');
    if (mine && (id || raw)) { let own = false; await safUse(env, d => { own = d.r[id || raw]?.by === who.id; return false; }); if (!own) return stop(404, 'unknown'); }
    if (req.method === 'POST') {
      const b = await req.json().catch(() => null), note = String(b?.note || '').replace(/\s+/g, ' ').trim().slice(0, 300); if (!num(String(b?.id))) return stop(400, 'bad request');
      if (b.read) { await safUse(env, d => { const m = (!me || d.r[b.id]?.by === who.id) && d.m?.[b.id]?.find(m => m.at === b.read && !m.p === me); if (!m) return false; out = { ok: 1 }; if (m.rd) return false; m.rd = Date.now(); return true; }); return out ? send(out) : stop(404, 'unknown'); } // each side marks the messages of the other side as read
      if (me && b.text === undefined && !b.undo) return stop(404, 'unknown'); // a pilot can only read, answer and withdraw an answer
      if (b.text !== undefined || b.undo) {
        const t = String(b.text || '').replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1000); if (!b.undo && (t.length < 3 || !me && !['rej', 'fi', 'inf'].includes(b.s))) return stop(400, 'bad request');
        await safUse(env, d => {
          if (!d.r[b.id]?.by || me && (d.r[b.id].by !== who.id || !d.m?.[b.id]?.some(m => !m.p))) return false; const l = (d.m ??= {})[b.id] ??= [], i = l.findIndex(m => m.at === b.undo && !m.rd && !!m.p === me); if (b.undo ? i < 0 : l.filter(m => !!m.p === me).length >= 20) { if (!l.length) delete d.m[b.id]; out = { taken: 1 }; return false; }
          if (b.undo) l.splice(i, 1); else { for (const m of l) if (!m.p === me) m.rd ||= Date.now(); l.push({ at: Math.max(Date.now(), (l.at(-1)?.at || 0) + 1), by: who.id, ...(me ? { p: 1 } : { s: b.s }), t }); } out = { m: safMsg(l, me) }; /* who answers has read */ if (!l.length) delete d.m[b.id]; return true;
        }); return out?.taken ? stop(409, 'taken') : out ? send(out) : stop(404, 'unknown');
      }
      await safUse(env, d => { const r = d.r[b.id]; if (!r || !safSee(r).fi.some(f => f.k === b.k)) return false; const w = d.w[b.id] ??= {}; if (note && b.k === 'gate' && w.gate) { out = { taken: 1 }; return false; } if (note) w[b.k] = { by: who.id, at: Date.now(), note, ...(b.ok && b.k === 'gate' && { ok: 1 }) }; else delete w[b.k]; if (!Object.keys(w).length) delete d.w[b.id]; out = { w: d.w[b.id] || {} }; return true; }); return out?.taken ? stop(409, 'decided') : out ? send(out) : stop(404, 'unknown');
    }
    if (raw) { if (!num(raw)) return stop(400, 'bad request'); const [x, j] = await Promise.all([opsGet(env, '/pireps/' + raw), opsGet(env, `/pireps/${raw}/position-reports`).catch(e => { if (e.message !== 'status 404') throw e; return []; })]), d = x.data || {}, b = d.booking || {}, t = d.route || {}; return send({ pirep_data: d.pirep_data, log: arr(d.log).slice(-3000),
      pos: arr(Array.isArray(j) ? j : j.data).map(p => [Math.round(msOf(p.created_at) / 1000), +p.latitude, +p.longitude, +p.altitude || 0, +p.groundspeed || 0, +p.phase || 0]).filter(p => p[0] && Number.isFinite(p[1]) && Number.isFinite(p[2])).sort((a, c) => a[0] - c[0]),
      d: { no: d.flight_number, net: d.network, type: d.booking_type || d.type, dist: d.flight_distance, fuel: d.fuel_used, cred: d.credited_time, sim: d.simulator_version, acars: d.acars_version, std: b.departure_time, sta: b.arrival_time || b.estimated_arrival_time, pax: b.passengers, cargo: b.cargo, ci: b.cost_index || t.cost_index, fl: b.altitude || t.altitude, route: b.user_route || t.route, notes: mine ? [] : arr(d.comments).map(c => ({ by: c.hide_name ? '' : c.commenter_name, at: c.created_at, t: String(c.comment || '').slice(0, 2000) })) } }); }
    if (!names.size) await usersNeed(env, [0]); const name = r => ({ name: names.get(r.by) || '', ...(r.ev && { ev: r.ev.filter(e => e[0] !== 's10').map(e => e[0] === 'hgs' ? ['hgs', evLv(e[2], hgsOf(r.ty)), e[2]] : e).filter(e => e[1] || e[0] === 'ga') }) }); // older records may still hold the speed below 10,000 ft and the old G limits of the 737-800
    if (id) { await safUse(env, d => { const r = d.r[id]; if (r) { const { fi, ap, wait } = safSee(r, d.w[id]); out = { ...structuredClone(r), ...name(r), m: safMsg(d.m?.[id], mine), fi, wait, w: mine ? Object.fromEntries(Object.entries(d.w[id] || {}).map(([k, x]) => [k, { at: x.at, ok: x.ok }])) : { ...d.w[id] } }; out.ap.s = ap; } return false; }); if (!out) return stop(404, 'unknown'); return send({ ...out, kept: !!env.LOGBOOK && await env.LOGBOOK.has(+id) }); }
    if (url.searchParams.has('msg')) { await safUse(env, d => { const l = Object.entries(d.m || {}).map(([i, m]) => [d.r[i], m]).filter(([r]) => r && (!mine || r.by === who.id)); out = url.searchParams.get('msg') === 'n' ? { n: l.reduce((s, [, m]) => s + m.filter(x => !x.rd && !x.p === mine).length, 0) } : { rows: l.map(([r, m]) => ({ id: r.id, cs: r.cs, by: r.by, name: names.get(r.by) || '', from: r.from, to: r.to, reg: r.reg, ty: r.ty, in: r.in, st: r.st, m: safMsg(m, mine) })) }; return false; }); return send(out); }
    if (url.searchParams.has('gate') && !mine) { await safUse(env, d => { const l = Object.values(d.r).filter(safGate), n = l.filter(r => !d.w[r.id]?.gate).length; out = url.searchParams.get('gate') === 'n' ? { n } : { n, rows: l.sort((a, b) => b.in - a.in).map(({ ap, sc, bo, v, ev, nl, nv, ...r }) => ({ ...r, name: names.get(r.by) || '', c: ap.c[0], g: d.w[r.id]?.gate })) }; return false; }); return send(out); }
    const q = url.searchParams.get('q') || safQ(Date.now()), one = mine ? who.id : url.searchParams.get('pilot'), inQ = safIn(q), kept = new Set(await env.LOGBOOK?.ids?.() || []);
    await safUse(env, d => { const l = Object.values(d.r); out = { q, qs: [...new Set([safQ(Date.now()), ...l.map(r => safQ(r.in))])].filter(q => Date.UTC(q.slice(0, 4), (q.slice(5) - 1) * 3) >= SAF0).sort().reverse(), learn: learnPoints(d, one, Date.now()), lim: EVL, left: SQ.size, end: safBack.end, err: safErr, rows: l.filter(r => inQ(r.in) && (!one || r.by === one)).sort((a, b) => b.in - a.in).map(({ ap, sc, bo, v, nl, nv, ...r }) => { const { off, ...x } = safSee({ ...r, ap }, d.w[r.id]); return { ...r, ...name(r), ...x, kept: kept.has(r.id), w: off }; }) }; return false; });
    return send(out);
  } catch (e) { console.error('safety', e.message); return stop(500, e.message === 'sign-in' ? 'key' : 'no data'); }
}

// e-Learning (learn.mjs). GET: the own exams; n = only their number; all = every pilot, one = one attempt with its answers (staff). POST { start: topic, k: type } begins an exam, { id, a: [] } hands it in. Until LEARN_ALL in js/config.js is true, only staff get an answer, and everything they do is a preview (pv)
async function learn(req, env, url) {
  if (!env.SAFETY) return stop(503, 'not set up'); const send = o => json(JSON.stringify(o), 200, 'no-store'), now = Date.now(), has = k => url.searchParams.has(k); let out, why;
  try {
    const who = await pilot(req, env), post = req.method === 'POST', b = post ? await req.json().catch(() => null) : null; if (!who.id || !who.ok && (!who.live || has('all') || has('one'))) return stop(403, 'staff only');
    if (post && !b) return stop(400, 'bad request'); if (has('all') && !names.size && env.VAMSYS_OPS_ID) await usersNeed(env, [0]).catch(() => { });
    let roster = null; if (!has('all') && !has('one')) try { roster = JSON.parse((await env.PILOTS?.get(who.id))?.k?.r?.[1] || 'null'); } catch (e) { return stop(500, 'no data'); }
    await safUse(env, d => {
      const pv = !who.live; let r;
      if (post) { r = b.start !== undefined ? learnStart(d, who.id, roster, String(b.start), String(b.k), now, pv) : learnEnd(d, who.id, +b.id, b.a, now); ({ out, why } = r); return !!r.ch; }
      if (has('all')) { out = { live: who.live, rows: learnAll(d, id => names.get(id) || '', now) }; return false; }
      if (has('one')) { out = learnOne(d, +url.searchParams.get('one'), now); return false; }
      r = learnOwn(d, who.id, roster, now, pv); out = has('n') ? { n: r.out.n } : r.out; return r.ch;
    });
    return out ? send(out) : stop(why === 'bad request' || why === 'type' ? 400 : why && why !== 'unknown' ? 409 : 404, why || 'unknown');
  } catch (e) { console.error('learn', e.message); return stop(500, 'no data'); }
}

let vaBusy = false; const vaWait = new Map();
export async function amlTick(env) {
  if (vaBusy || !env.AML || !env.VAMSYS_OPS_ID || !env.VAMSYS_OPS_SECRET) return; vaBusy = true;
  const use = fn => { const r = amlJob.then(async () => { const d = await env.AML.get(); await env.AML.put(d, !!d && fn(d)); }); amlJob = r.catch(() => { }); return r; };
  try {
    try { await fleetLoad(env, 6e5); } catch (e) { if (e.message !== 'loading') console.error('aml: fleet', e.message); } // aircraft of vAMSYS, read again every 10 min
    if (Date.now() - hardAt >= 12e4) {
      hardAt = Date.now(); let rows = []; try { rows = (await opsGet(env, '/pireps?sort=-id&page[size]=100')).data || []; } catch (e) { console.error('pireps', e.message); }
      try { await hardStep(env, use, rows); } catch (e) { console.error('aml: hard landing', e.message); }
      try { await logStep(env, rows); } catch (e) { console.error('logbook', e.message); }
      if (rows.length) safStep(env, rows).then(() => bonStep(env)); // FOQA, runs beside this
    }
    if (env.VAMSYS_WRITE !== 'on') return; const todo = [];
    await use(d => {
      const save = amlAge(env, d), down = new Map(); d.va ??= {}; for (const [, p] of Object.values(d.p)) if (p.st === 'shop' && (!down.has(p.reg) || p.aog) && !(p.hl && !d.va[p.reg] && Date.now() - p.hl.at < 9e5)) down.set(p.reg, p); // a hard landing waits 15 min: the tool vamsys-tdz hides the aircraft first, otherwise it would leave it hidden afterwards
      const shown = reg => { const a = P.ac.get(vaIds(reg.replace(/[^A-Z0-9]/g, ''))[0]); return !!a && !a.hide && vaLines({ internal_remarks: a.rem }).some(l => l.startsWith(MCCTAG)); }; // another tool has shown it again, but our line is still there: not yet returned to service by MCC
      for (const [reg, p] of down) if (!Object.hasOwn(d.va, reg) || shown(reg)) todo.push([reg, `${p.aog ? `AOG until ${new Date(p.aog.until).toISOString().slice(0, 10)}` : 'AOG'}: ${p.ata || ''} ${p.text || ''}`]); for (const reg in d.va) if (!down.has(reg)) todo.push([reg, '', d.va[reg].was]); return save;
    });
    for (const [reg, note, hid] of todo) {
      if ((vaWait.get(reg + !note) || 0) > Date.now()) continue;
      try {
        const path = await vaPath(env, reg.replace(/[^A-Z0-9]/g, '')), a = (await opsGet(env, path)).data, own = vaLines(a).some(l => l.startsWith(MCCTAG)), was = !!a.hide_in_phoenix && !own;
        if (note) { if (!a.hide_in_phoenix || !own) await vaSet(env, path, a, true, note, 'AML'); await use(d => { d.va[reg] = { was: a.hide_in_phoenix && d.va[reg] ? d.va[reg].was : was }; return true; }); }
        else { await vaSet(env, path, a, !!a.hide_in_phoenix && (hid || vaLines(a).some(vaHeld)), '', ''); await use(d => { delete d.va[reg]; return true; }); }
        console.log('aml: vAMSYS', reg, note ? 'out of service' : 'in service');
      } catch (e) { if (e.message !== 'loading') vaWait.set(reg + !note, Date.now() + 6e5); console.error('aml: vAMSYS', reg, e.message); } // not again for 10 min
    }
  } catch (e) { console.error('aml', e.message); } finally { vaBusy = false; }
}

// Parking stand of a Garuda or Pelita Air (al=ip; user, 2027-01-02) flight at an Indonesian station, from the public flight schedule of Gapura, for signed-in pilots. The first question of a day (date at
// the station) reads the list of yesterday and today once and keeps it; everything else that day is answered from there, without a request to Gapura.
// Kept in the KV database bound as STANDS; without it only in the cache of the Cloudflare location. Same work in .claude/stand.ps1
const STN = { 7: 'BDO BKS BTH BTJ BWX CGK DHX DJB DTB FLZ GNS HLP JOG KJT KNO PDG PGK PKU PLM PNK SOC SRG SUB TJQ TKG TNJ YIA', 8: 'AAP BDJ BMU BPN DPS KOE LBJ LOP MDC PLW UPG', 9: 'AMQ BIK DJJ MKQ MKW NBX' }, stands = new Map(), standJobs = new Map(), standBad = new Map();
async function standList(dir, ap, day, al = 'GA') { // rows "flight|other aerodrome|stand" of the day and of the day before
  const flip = s => s.split('-').reverse().join('-'), d1 = flip(day), d0 = flip(new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10)), out = { [d0]: [], [d1]: [] };
  for (let i = 0, n = 1; i < n; i++) {
    const r = await fetch(`https://cgk.gapura.id/flightschedule/web/${dir}/${ap.toLowerCase()}/${d0}-00-00/${d1}-23-59/${al.toLowerCase()}/all/all/all/${i * 20}`, { headers: { 'User-Agent': 'flight-info-relay/1.0' } }), h = r.ok ? await r.text() : '', total = h.match(/TOTAL\s*:\s*(\d+)/)?.[1];
    if (!total || !h.includes('FLT NBR')) throw new Error('no data'); n = Math.min(20, Math.ceil(total / 20));
    for (const [x] of h.matchAll(/<tr valign[\s\S]*?<\/tr>/g)) {
      const c = [...x.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1].replace(/<[^>]+>|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()), no = c[1]?.startsWith(al) && c[1].match(/^..0*(\d+)$/)?.[1]; if (c.length < 11 || !out[c[0]] || !no) continue;
      const s = dir === 'arrival' && c.at(-1).match(/\b([A-Z]?\d{1,3}[A-Z]?) TOW /)?.[1] || c[dir === 'departure' ? 6 : 5]; if (/^[A-Z0-9]{1,5}$/.test(s)) out[c[0]].push(`${no}|${c[2]}|${s.replace(/^0+(?=\d)/, '')}`); // towed later: the first stand is the one after landing
    }
  }
  return { day, today: out[d1], before: out[d0] };
}
// Every list that was read also goes into the log of OCC (tab Parking Stand): log = { "departure-CGK": { "2026-12-26": rows } }, Pelita Air "departure-CGK-IP", 90 days. The list of a day is complete only when it is read again on the next day
let standLogJob = Promise.resolve();
const standLog = (env, k, e) => standLogJob = standLogJob.then(async () => {
  const log = await env.STANDS.get('log', 'json') || {}, d = log[k] ??= {}, d0 = new Date(Date.parse(e.day) - 864e5).toISOString().slice(0, 10), old = new Date(Date.parse(e.day) - 90 * 864e5).toISOString().slice(0, 10);
  if (e.before.length) d[d0] = e.before; if (e.today.length) d[e.day] = e.today; for (const x of Object.keys(d)) if (x < old) delete d[x]; await env.STANDS.put('log', JSON.stringify(log));
}).catch(x => console.error('stand log', x));
// Garuda destinations in Indonesia (movement plans and the schedule of 26 Dec 2026). Gapura publishes no stands for GTO KDI PKY SOQ TIM TTE, so they are not in STN
const GADEST = 'AAP AMQ BDJ BDO BPN BTH BTJ CGK DJB DJJ DPS GTO KDI KNO KOE LOP MDC PDG PGK PKU PKY PLM PLW PNK SOC SOQ SRG SUB TIM TKG TTE UPG YIA'.split(' ');
const PADEST = 'BDJ BPN BTH BTJ CGK DPS KNO LOP PDG PKU PLM PNK SUB UPG YIA'.split(' '); // Pelita Air: the roster timetable
const stnOff = ap => +Object.keys(STN).find(k => STN[k].split(' ').includes(ap)) || 0, stnDay = ap => new Date(Date.now() + stnOff(ap) * 36e5).toISOString().slice(0, 10);
function standToday(env, dir, ap, al) { const day = stnDay(ap), k = dir + ap + al + day; if (!standJobs.has(k)) standJobs.set(k, standDay(env, dir, ap, day, al).finally(() => standJobs.delete(k))); return standJobs.get(k); } // who asks at the same moment shares one reading
// for staff: rows [date, station, departure or arrival, flight, other aerodrome, stand], newest first. day "last" = the newest day. Staff who choose a station make the server read its list, once a day like for the pilots
async function standTable(req, env, url) {
  if (!env.STANDS) return stop(503, 'not set up'); const q = k => url.searchParams.get(k) || '', ap = q('ap'), flt = q('flt'), way = q('dir'), al = q('al') === 'ip' ? 'IP' : 'GA'; let day = q('day'), miss = false; if (!/^([A-Z]{3})?$/.test(ap) || !/^(\d{4}-\d\d-\d\d|last)?$/.test(day) || !/^(departure|arrival)?$/.test(way) || !/^\d{0,4}$/.test(flt)) return stop(400, 'bad request');
  try {
    if (!await isStaff(req, env)) return stop(403, 'staff only'); const none = !!ap && !stnOff(ap);
    if (ap && !none && (!day || day === 'last' || day === stnDay(ap))) for (const d of ['departure', 'arrival']) await standToday(env, d, ap, al).catch(() => { miss = true; });
    await standLogJob; const log = Object.fromEntries(Object.entries(await env.STANDS.get('log', 'json') || {}).filter(([k]) => k.endsWith('-IP') === (al === 'IP'))), aps = new Set(al === 'IP' ? PADEST : GADEST), days = new Set(), rows = [];
    if (day === 'last') day = Object.entries(log).filter(([k]) => !ap || k.split('-')[1] === ap).flatMap(([, l]) => Object.keys(l)).sort().pop() || '';
    for (const [k, l] of Object.entries(log)) { const [dir, a] = k.split('-'); aps.add(a); for (const [d, r] of Object.entries(l)) { days.add(d); if (ap && a !== ap || way && dir !== way || day && d !== day) continue; for (const x of r) { const [n, o, s] = x.split('|'); if (!flt || n === String(+flt)) rows.push([d, a, dir, n, o, s]); } } }
    rows.sort((a, b) => b[0].localeCompare(a[0]) || a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]) || a[3] - b[3]); return json(JSON.stringify({ aps: [...aps].sort(), days: [...days].sort().reverse(), day, none, miss, n: rows.length, rows: rows.slice(0, 1000) }), 200, 'no-store');
  } catch (e) { console.error(e); return stop(500, 'The table cannot be read'); }
}
async function standDay(env, dir, ap, day, al) {
  const k = `${dir}-${ap}${al === 'IP' ? '-IP' : ''}`, at = `https://stands.invalid/${k}/${day}`; let e = stands.get(k); if (e?.day === day) return e;
  if (env.STANDS) e = await env.STANDS.get(k, 'json'); else { const c = await caches.default.match(at); e = c ? await c.json() : null; }
  if (e?.day !== day) {
    if (standBad.get(k) > Date.now()) throw new Error('no data');
    try { e = await standList(dir, ap, day, al); } catch (x) { standBad.set(k, Date.now() + 18e5); throw x; } // no answer: not again for 30 min
    if (env.STANDS) { await env.STANDS.put(k, JSON.stringify(e)); await standLog(env, k, e); } else await caches.default.put(at, new Response(JSON.stringify(e), { headers: { 'Cache-Control': 'public, max-age=86400' } }));
  }
  stands.set(k, e); return e;
}
async function stand(req, env, url) {
  const q = k => url.searchParams.get(k) || '', dir = q('dir'), ap = q('ap'), via = q('via');
  if (!/^(departure|arrival)$/.test(dir) || !/^[A-Z]{3}$/.test(ap) || !/^[A-Z]{0,3}$/.test(via) || !/^\d{1,4}$/.test(q('flt'))) return stop(400, 'bad request');
  try {
    if (!(await pilot(req, env)).id) return stop(403, 'pilots only'); let hit = '';
    if (stnOff(ap)) {
      const e = await standToday(env, dir, ap, q('al') === 'ip' ? 'IP' : 'GA');
      for (const l of [e.today, e.before]) { const m = l.filter(r => r.startsWith(+q('flt') + '|')); hit ||= m.find(r => r.split('|')[1] === via) || m[0] || ''; }
    }
    return json(JSON.stringify({ stand: hit.split('|')[2] || '' }), 200, 'no-store');
  } catch (e) { return stop(502, 'no data'); }
}
// Telex of OCC through Hoppie's ACARS, for all staff together, with the station and the codes of the current EFB (HOPPIE_LOGON for IVAO, HOPPIE_LOGON_VATSIM).
// Hoppie gives a message once only, so this server never polls that station: the pollers of the current EFB do, and env.INBOX reads the staff inbox they write.
// Staff can send under another name. Answers go to that name, so it is polled here for 2 h after each telex, on the network of the telex.
// shortcut: sent messages, names and their answers are in memory and lost on a restart, and names are polled only while a staff page is open; use a volume when that loses too much
const HOPPIE = 'https://www.hoppie.nl/acars/system/connect.html', STATION = 'IJVOPS', TX = { l: [], names: new Map(), next: 0, job: null, err: {} }; // names: "network name" -> last telex
const hopNets = env => [['IVAO', env.HOPPIE_LOGON], ['VATSIM', env.HOPPIE_LOGON_VATSIM]].filter(([, k], i, l) => k && l.findIndex(x => x[1] === k) === i);
async function hop(logon, from, type, to, packet = '') { // answers "ok ..." or "error {reason}"
  let t; try { const r = await fetch(HOPPIE, { method: 'POST', body: new URLSearchParams({ logon, from, to, type, packet }), signal: AbortSignal.timeout(10000) }); t = r.ok ? (await r.text()).trim() : ''; } catch (e) { throw new Error('No connection to Hoppie'); }
  if (/in use/i.test(t)) throw new Error(`The name ${from} is in use with another logon code. Choose another name`);
  if (!/^ok\b/i.test(t)) throw new Error('Hoppie: ' + (t.replaceAll(logon, '').replace(/^error\s*/i, '').replace(/[{}]/g, '').slice(0, 100) || 'no answer')); return t.slice(2).trim();
}
function txPoll(env) { // Hoppie wants one request in 45 to 75 s; staff who ask in between share the last answer
  if (Date.now() < TX.next) return TX.job; TX.next = Date.now() + 45000 + Math.random() * 30000; for (const [k, at] of TX.names) if (Date.now() - at > 72e5) TX.names.delete(k);
  return TX.job = (async () => {
    const bad = {}; await Promise.all([...TX.names.keys()].map(async k => {
      const [net, st] = k.split(' '); try { for (const [, cs, type, text] of (await hop(hopNets(env).find(n => n[0] === net)[1], st, 'poll', 'SERVER')).matchAll(/\{([\w-]+) (\w+) \{([^}]*)\}\}/g)) if (type.toLowerCase() === 'telex') txKeep({ out: false, cs: cs.toUpperCase(), text: text.trim(), net, st }); } catch (e) { bad[st] = `${net}: ${e.message}`; }
    })); TX.err = bad;
  })();
}
const txKeep = m => { m = { id: crypto.randomUUID(), at: Date.now(), ...m }; TX.l.push(m); return m; };
async function received(env) { // rows { time (s), from, text, network: ivao or vatsim }
  return JSON.parse(await env.INBOX()).map(m => ({ id: [m.time, m.network, m.from, m.text].join('|'), at: m.time * 1000, out: false, cs: m.from, text: m.text, net: (m.network || 'ivao').toUpperCase(), st: STATION }));
}
async function hopOnline(env, cs) { // the networks on which this call sign is logged on. A ping does not put our station online
  const bad = [], l = await Promise.all(hopNets(env).map(async ([net, k]) => { try { return (await hop(k, STATION, 'ping', 'SERVER', cs)).toUpperCase().split(/[^A-Z0-9_-]+/).includes(cs) ? net : ''; } catch (e) { bad.push(e.message); return ''; } }));
  const on = l.filter(Boolean); if (!on.length && bad.length) throw new Error(bad[0]); return on;
}
// Flight Watch: which of these call signs are logged on. One ping per network for all of them, kept for 60 s; null = Hoppie did not answer (user, 2026-12-28)
const HOPS = new Map();
async function hopMany(env, l) {
  const now = Date.now(); for (const [k, v] of HOPS) if (now - v.at > 6e4) HOPS.delete(k); const ask = l.filter(c => !HOPS.has(c));
  if (ask.length) { let bad = false; const nets = await Promise.all(hopNets(env).map(async ([net, k]) => { try { return [net, (await hop(k, STATION, 'ping', 'SERVER', ask.join(' '))).toUpperCase().split(/[^A-Z0-9_-]+/)]; } catch (e) { bad = true; return [net, []]; } })); for (const c of ask) { const on = nets.filter(([, x]) => x.includes(c)).map(x => x[0]); HOPS.set(c, { at: now, on: on.length || !bad ? on : null }); } }
  return Object.fromEntries(l.map(c => [c, HOPS.get(c)?.on ?? null]));
}
async function telex(req, env, url) {
  const send = o => json(JSON.stringify(o), 200, 'no-store'), okCs = cs => /^[A-Z0-9]{3,10}$/.test(cs); if (!hopNets(env).length || !env.INBOX) return stop(503, 'not set up'); let who;
  try { who = await pilot(req, env); } catch (e) { return stop(500, 'No connection to vAMSYS'); } if (!who.ok) return stop(403, 'staff only');
  try {
    if (req.method === 'POST') {
      const b = await req.json().catch(() => null), st = String(b?.st || STATION), to = String(b?.to || ''), text = String(b?.text || '').toUpperCase().replace(/[^A-Z0-9 .,:/()?+'-]+/g, ' ').replace(/ +/g, ' ').trim(); if (!okCs(to) || !text || text.length > 220) return stop(400, 'Check the call sign and the message');
      if (st !== who.id && !/^[A-Z]{3,10}$/.test(st) || st === to) return stop(400, 'The sender name has 3 to 10 letters, or is your IJV ID'); // no digits: not the call sign of a flight
      const on = await hopOnline(env, to), net = on.length > 1 ? on.find(n => n === b.net) : on[0]; // the same call sign on both networks can be two pilots
      if (!net) return stop(409, on.length ? `${to} is online on both networks. Select the flight on the Live Map` : `${to} is not online on Hoppie`);
      const name = `${net} ${st}`; if (st !== STATION && !TX.names.has(name) && TX.names.size >= 10) return stop(409, 'Too many sender names are in use. Take ' + STATION);
      await hop(hopNets(env).find(n => n[0] === net)[1], st, 'telex', to, text); if (st !== STATION) TX.names.set(name, Date.now()); return send({ m: txKeep({ out: true, cs: to, text, net, st, by: who.id }) });
    }
    const many = url.searchParams.get('on'); if (many != null) return send({ on: await hopMany(env, [...new Set(many.split(','))].filter(okCs).slice(0, 60)) });
    const cs = url.searchParams.get('ping'); if (cs != null) return okCs(cs) ? send({ nets: await hopOnline(env, cs) }) : stop(400, 'Check the call sign');
    await txPoll(env); const now = Date.now(), day = m => now - m.at < 864e5; TX.l = TX.l.filter(day); return send({ at: now, err: TX.err[url.searchParams.get('st')] || '', data: [...(await received(env)).filter(day), ...TX.l].sort((a, b) => a.at - b.at).slice(-200), ls: lsLog() });
  } catch (e) { return stop(500, e.message); } // not 502: Cloudflare replaces the text of a 502 with its own page
}
// Load sheet by ACARS (user, 2026-12-26): the pilot signs it in vGIA, this server sends it 30 to 50 s later through Hoppie, before the pushback, under the name of the real load control.
// The flight must be online on Hoppie and, when vAMSYS shows it, stand still at the departure aerodrome; otherwise it is checked again every minute.
// OCC reads the log of the last 24 h (LSLOG) in the tab Telex, Loadsheet.
// shortcut: jobs and log are in memory; after a restart vGIA sends a waiting load sheet again. The names of the phases before the pushback are not documented by vAMSYS, so the speed decides and the phase is logged
const LS = new Map(), LSFROM = 'QUCGKXGGA', LSLOG = [];
const lsLog = () => { while (LSLOG.length > 500 || LSLOG[0] && Date.now() - LSLOG[0].made > 864e5) LSLOG.shift(); return LSLOG.map(j => ({ id: j.no, cs: j.cs, by: j.by, text: j.text, st: j.st === 'send' ? 'wait' : j.st, why: j.why, made: j.made, sent: j.sent || 0, net: j.net || '' })); };
const lsOut = j => json(JSON.stringify(j ? { st: j.st, why: j.why, at: j.sent || 0, net: j.net || '' } : { st: 'none' }), 200, 'no-store');
function lsText(b) { // built here from checked values, so that nobody can send another text
  const ok = (v, re) => re.test(String(v ?? '')) ? String(v) : null, n = (v, a, z) => Number.isFinite(v) && v >= a && v <= z ? v : null, d = new Date(+b.sig || NaN), p = v => String(v).padStart(2, '0');
  const flt = ok(b.flt, /^[A-Z0-9]{2,8}\/\d\d$/), fr = ok(b.fr, /^[A-Z]{3,4}$/), to = ok(b.to, /^[A-Z]{3,4}$/), tob = n(b.tob, 1, 700), zfw = n(b.zfw, 10000, 400000), mt = n(b.mt, 1, 60); if (!flt || !fr || !to || !tob || !zfw || !mt || !(Math.abs(Date.now() - d) < 1728e5)) return '';
  const day = p(d.getUTCDate()) + 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ')[d.getUTCMonth()] + String(d.getUTCFullYear()).slice(2), mz = n(b.mz, 1, 60), stab = ok(b.stab, /^STAB[A-Z0-9 :\/.]{1,30}$/);
  return [`LOADSHEET ${day} ${p(d.getUTCHours())}${p(d.getUTCMinutes())} E${n(b.ed, 1, 99) || 1}`, `${flt} ${fr} ${to}`, `TOB ${Math.round(tob)}`, `ZFW ${Math.round(zfw)}`, mz && `MACZFW ${mz.toFixed(1)}`, `MACTOW ${mt.toFixed(1)}`, stab].filter(Boolean).join('\n');
}
async function lsStep(j, env) {
  const open = () => LS.get(j.key) === j && j.st === 'wait', end = (st, why) => { j.st = st; j.why = why; }; if (!open()) return;
  try {
    let f = null; try { f = (await flightMap(env)).find(x => x.booking?.callsign === j.cs && x.departureAirport?.icao === j.dep) || null; } catch (e) { /* no data: the signature and Hoppie decide */ }
    if (!open()) return; const p = f?.progress || {}, ap = f?.departureAirport || {}, rad = Math.PI / 180;
    if (f && f.pilot?.username && f.pilot.username.toUpperCase() !== j.by) return end('err', `vAMSYS shows ${j.cs} with another pilot`);
    if (f && j.phase !== p.currentPhase) { j.phase = p.currentPhase; console.log('load sheet: phase', p.currentPhase, 'speed', p.groundSpeed); }
    if (p.groundSpeed >= 2) return end('late', 'The aircraft was already moving');
    if (p.latitude != null && ap.lat != null && Math.hypot(p.latitude - ap.lat, (p.longitude - ap.lon) * Math.cos(ap.lat * rad)) * 60 > 5) j.why = `vAMSYS does not show the aircraft at ${j.dep} yet`;
    else {
      const on = await hopOnline(env, j.cs), net = on.length > 1 ? on.find(n => n === String(f?.booking?.network || '').toUpperCase()) : on[0]; if (!open()) return;
      if (!net) j.why = on.length ? `${j.cs} is online on both networks` : `${j.cs} is not online on Hoppie yet`;
      else { j.st = 'send'; await hop(hopNets(env).find(n => n[0] === net)[1], LSFROM, 'telex', j.cs, j.text); end('sent', ''); j.sent = Date.now(); j.net = net; TX.names.set(`${net} ${LSFROM}`, j.sent); return; }
    }
  } catch (e) { if (j.st === 'send') j.st = 'wait'; j.why = e.message; }
  if (!open()) return; if (Date.now() > j.until) return end('late', 'Not sent within 12 hours'); setTimeout(lsStep, 60000, j, env);
}
async function loadsheet(req, env, url) { // body: the values of the load sheet, or off = the pilot has opened it again or left the block
  if (!hopNets(env).length) return stop(503, 'not set up'); let who; try { who = await pilot(req, env); } catch (e) { return stop(500, 'No connection to vAMSYS'); } if (!who.id) return stop(403, 'Sign in with vAMSYS first');
  const b = req.method === 'POST' ? await req.json().catch(() => null) : { id: url.searchParams.get('id') }, key = `${who.id} ${b?.id}`, old = LS.get(key); if (!/^[\w-]{1,40}$/.test(b?.id || '')) return stop(400, 'bad request');
  if (req.method === 'GET') return lsOut(old);
  const drop = (st, why) => { if (old?.st !== 'wait') return false; old.st = st; old.why = why; LS.delete(key); return true; };
  if (b.off) return lsOut((b.out ? drop('late', 'The pilot had left the block') : drop('off', 'The pilot opened the load sheet again')) ? null : old);
  const text = lsText(b), cs = String(b.cs || ''), dep = String(b.dep || ''); if (!text || !/^[A-Z0-9]{3,10}$/.test(cs) || !/^[A-Z]{4}$/.test(dep)) return stop(400, 'Check the call sign and the load sheet');
  if (old && old.text === text && old.cs === cs && /wait|send|sent/.test(old.st)) return lsOut(old); // the same edition goes out once
  const now = Date.now(); for (const [k, x] of LS) if (now - x.made > 864e5) LS.delete(k);
  if ([...LS.values()].filter(x => x.by === who.id && x.st === 'wait' && x.key !== key).length >= 5) return stop(409, 'Too many load sheets are waiting');
  drop('off', 'Replaced by a newer load sheet'); const j = { key, no: crypto.randomUUID(), by: who.id, cs, dep, text, st: 'wait', why: 'OCC prepares the message', made: now, until: now + 432e5 }; LS.set(key, j); LSLOG.push(j); setTimeout(lsStep, 30000 + Math.random() * 20000, j, env); return lsOut(j);
}
// Aircraft database of OCC, the only one for OCC, MCC and vGIA. env.AIRCRAFT keeps it: get() gives the list, put(list) saves it. Staff change it, pilots read what vGIA needs
const AC_TXT = 'airline name eng thr sfp msn tab hex selcal status sbId biasOn clb crz des wake eq xpdr pbn rmk'.split(' '), AC_NUM = 'sf sc sw sy dow mzfw mtow mlw fuel bias ci ceil etops wpax wbag'.split(' ');
const AC_READ = 'reg type airline name eng thr sfp status sf sc sw sy dow mzfw mtow mlw fuel etops'.split(' '); let acJob = Promise.resolve();
function acClean(r) { // throws the reason when the values cannot be right: the limits of all flights depend on them
  const reg = String(r?.reg || ''), a = { reg, type: String(r?.type || '') }, no = t => { throw new Error(`${reg || 'Aircraft'}: ${t}`); };
  if (!/^[A-Z0-9]{1,3}-?[A-Z0-9]{1,5}$/.test(reg)) no('check the registration'); if (!/^[A-Z][A-Z0-9]{1,3}$/.test(a.type)) no('check the type');
  for (const k of AC_TXT) if (r[k] != null && r[k] !== '') a[k] = String(r[k]).slice(0, k === 'rmk' ? 2000 : 80);
  for (const k of AC_NUM) if (r[k] != null && r[k] !== '') { const n = Number(r[k]); if (!Number.isFinite(n) || Math.abs(n) > 1e6 || n < 0 && k !== 'bias') no('check the numbers'); a[k] = n; }
  if (a.dow > a.mzfw || a.mzfw > a.mtow || a.mlw > a.mtow) no('check the weights'); return a;
}
async function aircraft(req, env) {
  const post = req.method === 'POST'; if (!env.AIRCRAFT) return stop(503, 'not set up'); let who;
  try { who = await pilot(req, env); } catch (e) { return stop(500, 'No connection to vAMSYS'); } if (!(post ? who.ok : who.id)) return stop(403, post ? 'staff only' : 'pilots only');
  if (!post) try { const l = await env.AIRCRAFT.get(); return json(JSON.stringify({ ac: who.ok ? l : l.map(a => Object.fromEntries(AC_READ.filter(k => k in a).map(k => [k, a[k]]))) }), 200, 'no-store'); } catch (e) { console.error(e); return stop(500, 'The database cannot be read'); }
  // body: put = aircraft to save, old + at = the one they replace and its last change, all = import (same registrations are replaced)
  const b = await req.json().catch(() => null), job = acJob.then(async () => { // one change after the other
    const l = await env.AIRCRAFT.get(), old = b?.old ? l.find(a => a.reg === b.old) : null, at = Date.now(); let put;
    if (!b || !b.old && !b.put?.length || b.put && (!Array.isArray(b.put) || b.put.length > 100)) return stop(400, 'bad request');
    try { put = (b.put || []).map(r => ({ ...acClean(r), by: who.id, at })); } catch (e) { return stop(400, e.message); }
    if (b.old && (!old || (old.at || 0) !== (+b.at || 0))) return stop(409, `${b.old} was changed by ${old?.by || 'somebody else'} in the meantime. Open it again`);
    const has = put.find(p => l.some(a => a !== old && a.reg === p.reg)); if (has && !b.all) return stop(409, has.reg + ' is already in the database');
    const n = [...l.filter(a => a !== old && !put.some(p => p.reg === a.reg)), ...put]; if (n.length > 1000) return stop(400, 'too many aircraft'); await env.AIRCRAFT.put(n); return json(JSON.stringify({ ac: n }), 200, 'no-store');
  }).catch(e => { console.error(e); return stop(500, 'The server could not save the database'); });
  acJob = job; return job;
}
// Data of one pilot for all own devices (js/sync.js), without the AML: parts with a are left from v167 and no longer sent. Only the pilot can reach them: the ID comes from the own vAMSYS key. env.PILOTS keeps { e, k: { part: [number, text or null] } } per ID.
// body: e = mark of the record, k = numbers that the device knows, put = its changes. A change of an older number is refused and the newer part is sent instead
const stJobs = new Map();
function stLock(id, fn) { const r = (stJobs.get(id) || Promise.resolve()).then(fn), job = r.catch(() => { }); stJobs.set(id, job); job.then(() => { if (stJobs.get(id) === job) stJobs.delete(id); }); return r; } // one change after the other
async function state(req, env) {
  if (!env.PILOTS) return stop(503, 'not set up'); let who; try { who = await pilot(req, env); } catch (e) { return stop(500, 'No connection to vAMSYS'); } if (!/^[A-Z]{3}\d{1,6}$/.test(who.id)) return stop(403, 'Sign in with vAMSYS first');
  const b = await req.json().catch(() => null), obj = x => x && typeof x === 'object' && !Array.isArray(x); if (!obj(b) || !obj(b.k) || !obj(b.put) || Object.entries(b.put).some(([k, v]) => !/^[a-z](:[\w.-]{1,80})?$/.test(k) || v !== null && typeof v !== 'string')) return stop(400, 'bad request');
  return stLock(who.id, async () => {
    let d = await env.PILOTS.get(who.id), save = !d; d ||= { e: crypto.randomUUID(), k: {} }; const same = b.e === d.e, k = {}, get = {}, no = x => d.k[x]?.[0] || 0, knows = x => Number(b.k[x]) || 0;
    if (same) for (const [x, v] of Object.entries(b.put)) if (no(x) === knows(x)) { d.k[x] = [no(x) + 1, v]; k[x] = no(x); save = true; }
    const log = new Set(Object.keys(k).filter(x => /^[fo]:/.test(x)).map(x => x.slice(2))); if (env.LOGBOOK && log.size) try { for (const i of await logMatch(env, d, who.id)) { log.add(i); delete k['f:' + i]; } } catch (e) { console.error('logbook', e.message); } // the PIREP was there before the flight
    for (const x in d.k) if (x[0] !== 'a' && !(x in k) && (!same || no(x) !== knows(x))) get[x] = d.k[x];
    if (save) { if (Object.keys(d.k).length > 10000 || Object.values(d.k).reduce((s, x) => s + (x[1]?.length || 0), 0) > 12e6) return stop(413, 'too much data'); await env.PILOTS.put(who.id, d); if (env.LOGBOOK) for (const i of log) try { await logKeep(env, d, who.id, i); } catch (e) { console.error('logbook', e.message); } }
    return json(JSON.stringify({ id: who.id, e: d.e, k, get }), 200, 'no-store');
  }).catch(e => { console.error('state', e.message); return stop(500, 'The server could not save the data'); });
}
// Shared AML of all aircraft (gia/js/amlsync.js). env.AML keeps { e, n, seq: { reg: next number }, p: { id: [number of the change, page] } }; env.AML.late = the 24-hour rules of gia/js/amldb.js.
// Pilots may add their own pages and change them until MCC has decided; staff may do everything. put = groups of [number that the device knows, page], a group is taken as a whole or not at all. redo = the device knows another or a newer database (new server, backup): nothing was taken, it sends again.
let amlJob = Promise.resolve();
function amlAge(env, d) { let n = false; for (const [, p] of Object.values(d.p)) if (p.st === 'review') { env.AML.late(p); if (p.st !== 'review') { d.p[p.id] = [++d.n, p]; n = true; } } return n; } // no review within 24 hours
async function amlShared(req, env) {
  if (!env.AML) return stop(503, 'not set up'); let who; try { who = await pilot(req, env); } catch (e) { return stop(500, 'No connection to vAMSYS'); } if (!/^[A-Z]{3}\d{1,6}$/.test(who.id)) return stop(403, 'Sign in with vAMSYS first');
  const b = await req.json().catch(() => null), str = JSON.stringify; if (!b || !Array.isArray(b.put) || !Array.isArray(b.regs) || b.put.length > 2000 || b.regs.length > 10 || !Number.isInteger(b.n)) return stop(400, 'bad request');
  const own = p => String(p.byId || '').toUpperCase().replace(/\s/g, '') === who.id && p.src === 'pilot', open = p => ['review', 'shop', 'hil'].includes(p.st);
  return amlJob = amlJob.then(async () => { // one after the other
    let d = await env.AML.get(), save = !d; d ||= { e: crypto.randomUUID(), n: 0, seq: {}, p: {} }; const mark = p => { d.p[p.id] = [++d.n, p]; save = true; }, cur = id => Object.hasOwn(d.p, id) ? d.p[id] : null;
    if (amlAge(env, d)) save = true;
    const may = x => {
      const [n, p] = Array.isArray(x) ? x : []; if (!p || typeof p !== 'object' || !/^[a-z0-9][\w.-]{0,59}$/i.test(p.id) || !/^[A-Z0-9-]{3,8}$/.test(p.reg) || !['nil', 'review', 'hil', 'shop', 'closed', 'void'].includes(p.st) || !Number.isFinite(p.at) || str(p).length > 20000) return false;
      const c = cur(p.id), o = c?.[1]; if ((c?.[0] || 0) !== n) return false; if (who.ok) return true; if (!own(p) || p.act && p.act.by !== 'AUTO' && str(p.act) !== str(o?.act)) return false;
      return o ? own(o) && o.reg === p.reg && str(o.dec) === str(p.dec) && p.st !== 'closed' && (o.pre && !o.wr || !o.dec && !['closed', 'void'].includes(o.st)) : !p.dec && (p.st !== 'closed' || p.rel?.by === 'AUTO');
    };
    const same = b.e === d.e && b.n <= d.n, no = [], back = new Set(), num = new Map(), took = [];
    if (same) b.put.forEach((g, i) => {
      if (!Array.isArray(g) || !g.every(may) || new Set(g.map(x => x[1].id)).size < g.length) { no.push(i); for (const x of Array.isArray(g) ? g : []) if (cur(x?.[1]?.id)) back.add(x[1].id); return; }
      for (const [, p] of g) { if (!cur(p.id)) { p.seq = d.seq[p.reg] || 0; d.seq[p.reg] = (p.seq + 1) % 100; num.set(p.id, p.seq); } mark(p); took.push(p); back.add(p.id); }
    });
    for (const p of took) if (num.has(p.cl?.id)) p.cl.seq = num.get(p.cl.id); // the server gives the numbers of the pages
    // answer: what has changed since n. Without n: all open items, for staff also the closed pages of 100 days. regs = aircraft of the pilot's flights, with their last closed pages
    const n0 = same && b.all === who.ok ? b.n : 0, l = Object.values(d.p), last = (x, n) => x.sort((a, z) => z[1].at - a[1].at).slice(0, n), get = new Set(l.filter(([n, p]) => back.has(p.id) || (n0 ? n > n0 : open(p))));
    if (!n0 && who.ok) for (const x of last(l.filter(([, p]) => !open(p) && p.at > Date.now() - 864e7), 1500)) get.add(x);
    if (!who.ok) for (const r of b.regs) for (const x of last(l.filter(([, p]) => p.reg === r && !open(p)), 60)) get.add(x);
    const pages = [...get].map(([n, p]) => { if (who.ok || own(p)) return [n, p]; const { pre0, ...q } = p; return [n, { ...q, by: p.src === 'mcc' ? 'MCC' : '' }]; }), fl = fleetList(d, who.ok), res = json(str({ id: who.id, ...(fl && fl.v !== b.f ? { fleet: fl } : {}), e: d.e, n: d.n, all: who.ok, fresh: !n0, redo: !same, seq: d.seq, no, pages }), 200, 'no-store'); // other pilots see the IJV ID, never the name
    await env.AML.put(d, save); if (save) setTimeout(amlTick, 0, env); return res;
  }).catch(e => { console.error('aml', e.message); return stop(500, 'The server could not save the AML'); });
}
// Flights that a pilot can book (user, 2026-12-27): the routes of vAMSYS with a Garuda call sign that are open for booking, and the aircraft of their fleets that are in service.
// The booking itself is made in the browser with the key of the pilot (js/booking.js). Routes and aerodromes are read again after 6 h
const SCH = { at: 0, bad: 0, r: null, run: null, ap: new Map() }, DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
async function schRead(env) {
  const all = async (path, f) => { for (let c = '', i = 0; i < 60; i++) { const j = await opsGet(env, path + 'page[size]=100' + (c ? '&page[cursor]=' + encodeURIComponent(c) : '')); (j.data || []).forEach(f); c = j.meta?.next_cursor; if (!c) return; } throw new Error('too many'); };
  const ap = new Map(), v = new Map(), r = [], t = x => String(x || '').match(/(\d\d:\d\d)(:\d\d)?/)?.[1] || '', mins = x => { const m = /^(\d+):(\d\d)/.exec(x || ''); return m ? +m[1] * 60 + +m[2] : 0; }; /* most routes of vAMSYS have no arrival time */ await all('/airports?', a => ap.set(a.id, String(a.icao || '').toUpperCase()));
  await all('/routes?filter[hidden]=false&', x => {
    const cs = String(x.callsign || '').toUpperCase(), fn = String(x.flight_number || '').toUpperCase(), from = ap.get(x.departure_id), to = ap.get(x.arrival_id), pas = /^PAS/.test(cs) || /^IP ?\d/.test(fn); if (x.hidden || !from || !to || !pas && !/^GIA/.test(cs) && !/^GA ?\d/.test(fn)) return; v.set(x.id, rvOf(x));
    r.push({ id: x.id, cs: cs || (pas ? 'PAS' : 'GIA') + fn.replace(/\D/g, ''), from, to, dep: t(x.departure_time), arr: t(x.arrival_time), days: (x.service_days || []).map(d => DAYS.indexOf(String(d).toLowerCase()) + 1).filter(Boolean).join(''), a: String(x.start_date || '').slice(0, 10), z: String(x.end_date || '').slice(0, 10), f: (x.fleet_ids || []).map(Number), fl: x.altitude || 0, len: mins(x.flight_length), nm: +x.flight_distance || 0 });
  });
  const used = new Set(r.flatMap(x => [x.from, x.to])); Object.assign(SCH, { r, v, ap, ids: Object.fromEntries([...ap].filter(([, i]) => used.has(i)).map(([k, i]) => [i, k])), at: Date.now() });
}
const rawReg = r => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
async function schedule(req, env, now) { // now: the pilot misses a flight or an aircraft, so read again when the list is older than 1 min (staff may just have changed the route)
  if (!env.VAMSYS_OPS_ID || !env.VAMSYS_OPS_SECRET) return stop(503, 'not set up');
  try {
    if (!(await pilot(req, env)).id) return stop(403, 'pilots only'); if (!SCH.run && Date.now() - SCH.at > (now ? 6e4 : 216e5) && Date.now() - SCH.bad > 2e4) SCH.run = schRead(env).catch(e => { SCH.bad = Date.now(); throw e; }).finally(() => { SCH.run = null; });
    if (!SCH.r || now && SCH.run) { if (!SCH.run) return stop(503, 'loading'); const ok = await Promise.race([SCH.run, new Promise(f => setTimeout(f, 2e4, 'wait'))]); if (ok === 'wait') return stop(503, 'loading'); } else SCH.run?.catch(e => console.error('schedule', e.message));
    await fleetLoad(env); const down = new Set(Object.values((await env.AML?.get())?.p || {}).filter(([, p]) => ['shop', 'review'].includes(p.st)).map(([, p]) => rawReg(p.reg))), use = new Set(SCH.r.flatMap(x => x.f)), seen = new Set(), ac = [];
    for (const [i, a] of [...P.ac].sort(([x], [y]) => (vaIds(P.regs.get(y))[0] === y) - (vaIds(P.regs.get(x))[0] === x))) { // the aircraft of today before an old one with the same registration
      const g = P.regs.get(i), o = P.occ?.get(g), k = g + a.type; if (!use.has(+P.fleet.get(i)) || a.hide || a.fh || down.has(g) || o && o.type === a.type && o.status && o.status !== 'Active' || seen.has(k)) continue;
      seen.add(k); ac.push({ id: i, reg: a.reg, type: a.type, f: +P.fleet.get(i), at: P.ap.get(P.last.get(i)?.ap)?.icao || SCH.ap.get(P.last.get(i)?.ap) || '' });
    }
    const has = new Set(ac.map(a => a.f)); return json(JSON.stringify({ at: SCH.at, ap: SCH.ids, r: SCH.r.filter(x => x.f.some(f => has.has(f))), ac: ac.sort((a, b) => a.reg < b.reg ? -1 : 1) }), 200, 'no-store');
  } catch (e) { console.error('schedule', e.message); return /^loading$|^status (429|5\d\d)$/.test(e.message) ? /* vAMSYS is busy, mostly after a restart of the server: the EFB asks again */ stop(503, 'loading') : stop(500, e.message === 'sign-in' ? 'key' : 'no data'); }
}
// What the dispatch of a flight needs: newest company route, approved alternates, and the data of the aircraft in the form of the SimBrief dispatch link (weights in 1000 lb there, passenger weight in lb with baggage)
const sbHome = i => /^W[AIR]/.test(i), sbWide = t => /^(A33|A34|B77)/.test(t);
function sbLink(a, type, from, to) {
  const lb = x => +x > 0 ? +(x * 2.2046226 / 1000).toFixed(3) : null, home = sbHome(from) && sbHome(to), et = sbWide(type) && !/^A34/.test(type) /* four engines: no ETOPS (user, 2026-12-27) */ && !home && ![from, to].some(i => ['WMKK', 'WSSS', 'VTBS'].includes(i));
  const o = { type, orig: from, dest: to, units: 'KGS', navlog: 1, stepclimbs: 1, notams: 1, firnot: 1, contpct: type === 'A320' ? '0.05/5' : '0.05/15', resvrule: 30, etops: et ? 1 : 0, ...(et ? { etopsrule: 180 } : {}), ...(TAXI[from] ? { taxiout: TAXI[from] } : {}) }; if (!a) return o;
  const i18 = String(a.rmk || '').match(/FPL item 18: *([^\n]*?)\.?(?:\n|$)/)?.[1].split(/, */) || [], ac = { oew: lb(a.dow), mzfw: lb(a.mzfw), mtow: lb(a.mtow), mlw: lb(a.mlw), maxfuel: lb(a.fuel), maxpax: ['sf', 'sc', 'sw', 'sy'].reduce((s, k) => s + (+a[k] || 0), 0) || null, paxwgt: type === 'A320' ? 170 : home ? 185 : 220, hexcode: a.hex, per: i18.find(x => /^PER\/[A-E]$/.test(x))?.slice(4), extrarmk: i18.filter(x => !x.startsWith('PER/')).join(' ') };
  if (a.wake && a.eq && a.xpdr) Object.assign(ac, { cat: a.wake, equip: a.eq, transponder: a.xpdr }); if (a.pbn) ac.pbn = pbnOf(a.pbn);
  Object.assign(o, { reg: rawReg(a.reg), selcal: String(a.selcal || '').replace(/[^A-Z]/g, ''), climb: a.clb, descent: a.des, acdata: JSON.stringify(filled(ac)) }); if (typeof a.bias === 'number') o.fuelfactor = (a.bias < 0 ? 'M' : 'P') + String(Math.round(Math.abs(a.bias))).padStart(2, '0'); // whole percent only: SimBrief ignores P05.4 and plans with P00
  if (a.crz === 'CI') Object.assign(o, { cruise: 'CI', civalue: +a.ci || CIPLAN[type] }); else if (a.crz) o.cruise = a.crz; return filled(o);
}
// Load for a booking: lowest and highest share of the seats and cargo (kg) in the company OFPs of the route (n = number of OFPs), else of the type, else round figures; q = spread of all OFPs of the type at 0, 10, 25, 50, 75, 90 and 100 % (made by database/mkroutes.py, 2026-12-30). The EFB draws the load itself (BK.load in booking.js)
const LOADQ = { A320: { lf: [.58, .64, .8, .88, .98, .99, 1], cgo: [0, 0, 0, 500, 1200, 2300, 3300] }, B738: { lf: [.25, .56, .73, .86, .96, 1, 1], cgo: [100, 300, 750, 1500, 3000, 4000, 4500] }, A333: { lf: [.24, .6, .7, .79, .88, .97, .99], cgo: [2500, 4500, 5000, 9000, 16470, 18600, 21000] }, A339: { lf: [.59, .59, .8, .97, .98, .99, .99], cgo: [4380, 4380, 5000, 13000, 16000, 19300, 19300] }, B77W: { lf: [.25, .49, .71, .93, .97, .99, 1], cgo: [1300, 2000, 3100, 7500, 10500, 15600, 22000] } };
function loadOf(l, a, type, from, to) {
  const seats = ['sf', 'sc', 'sw', 'sy'].reduce((s, k) => s + (+a?.[k] || 0), 0); if (!seats) return null; const wide = sbWide(type), t = wide || type === 'A320' ? [type] : [type, 'B738'], get = (f, d, n) => t.map(y => l.find(x => x.from === f && x.to === d && x.type === y && x.n >= n)).find(Boolean), own = get(from, to, 2), x = own || get('', '', 5) || (wide ? { lf: [.55, 1], cgo: [3000, 15000] } : { lf: [.6, 1], cgo: [500, 3500] });
  return { seats, lf: x.lf, cgo: x.cgo, n: own?.n || 0, q: LOADQ[type] || LOADQ[wide ? 'A333' : 'B738'], max: Math.max(0, a.mzfw - a.dow) || 0, dow: a.dow || 0, mtow: a.mtow || 0, kg: type === 'A320' ? 77 : sbHome(from) && sbHome(to) ? 84 : 100 };
}
// Signature for the SimBrief API (user, 2026-12-27): SimBrief then makes the plan by itself in a small window. The key stays on the server (SIMBRIEF_SIGN in server.mjs); without it the EFB opens the filled-in page of SimBrief
async function sbSign(req, env) {
  try {
    if (!(await pilot(req, env)).id) return stop(403, 'pilots only'); if (!env.SIMBRIEF_SIGN) return stop(503, 'not set up'); const b = await req.json().catch(() => null) || {}, ts = Math.round(Date.now() / 1000);
    if (![b.orig, b.dest].every(x => /^[A-Z]{4}$/.test(x)) || !/^[A-Z0-9]{3,4}$/.test(b.type) || !/^https?:\/\/[\w.:-]{3,80}\/$/.test(b.out)) return stop(400, 'bad request');
    const outputpage = b.out.replace('http://', ''); return json(JSON.stringify({ apicode: env.SIMBRIEF_SIGN(b.orig + b.dest + b.type + ts + outputpage), outputpage, timestamp: ts }), 200, 'no-store');
  } catch (e) { return stop(500, e.message === 'sign-in' ? 'key' : 'no data'); }
}
// PK-GRD, the A340-500 of the government (user, 2026-12-27). GIA1: ZFW 192 t and 1 h 30 min of extra fuel. GIA3791 between Jakarta and Halim: ZFW 185 t, own route and level, tankering up to a landing weight of 3 to 5 % below the MLW.
// SimBrief takes extra fuel only, not a landing weight, so contingency, reserve and alternate fuel are an estimate here (10.2 t, company OFP 10.7 t) and the middle of the range is the aim
const GOVLEG = { WIIIWIHH: { r: 'RUNOV DCT DKI DCT BIBUM', fl: 70, altn: 'WIII' }, WIHHWIII: { r: 'DCT DKI W26 BUNIK BUNIK2M', fl: 60, altn: 'WIHH' } };
function govPlan(a, cs, leg) {
  const n = a && rawReg(a.reg) === 'PKGRD' && /^GIA0*(1|3791)$/.exec(cs)?.[1], g = GOVLEG[leg], dow = +a?.dow || 0; if (!n || !dow || n === '3791' && !g) return null;
  if (n === '1') return { pld: Math.max(0, 192000 - dow), sb: { addedfuel: 90, addedfuel_units: 'min' } };
  return { ...g, pld: Math.max(0, 185000 - dow), sb: { addedfuel: +((a.mlw * (.957 + Math.random() * .006) - 185000 - 10200) / 1000).toFixed(1), addedfuel_units: 'wgt' } };
}
async function dispatch(req, env, url) {
  const q = k => url.searchParams.get(k) || '', from = q('from'), to = q('to'), type = q('type'), reg = rawReg(q('reg')); if (![from, to].every(x => /^[A-Z]{4}$/.test(x)) || !/^[A-Z0-9]{3,4}$/.test(type) || !/^[A-Z0-9]{4,7}$/.test(reg)) return stop(400, 'bad request');
  try {
    if (!(await pilot(req, env)).id) return stop(403, 'pilots only'); const d = await env.ROUTES?.get() || {}, a = (await env.AIRCRAFT?.get() || []).find(x => rawReg(x.reg) === reg && x.type === type), has = x => { const l = Array.isArray(x.types) ? x.types : Object.keys(x.types || {}); return !l.length || l.includes(type) || type === 'A320' && l.includes('B738'); /* the aerodromes of the 737 suit the A320 too */ };
    const lv = (d.routes || []).filter(x => x.from === from && x.to === to && sbWide(x.type) === sbWide(type)), own = lv.filter(x => x.type === type), fl = (own.length ? own : lv).flatMap(x => x.fl || []).map(x => /^F\d{3}$/.test(x) ? +x.slice(1) : 0).filter(Boolean); // planned levels of the company OFPs
    const r = (d.routes || []).filter(x => x.from === from && x.to === to && sbWide(x.type) === sbWide(type)).sort((x, y) => (y.type === type) - (x.type === type) || (x.last < y.last ? 1 : -1))[0], m = new Map();
    for (const x of (d.alternates || []).filter(x => x.to === to && has(x)).sort((x, y) => x.last < y.last ? 1 : -1)) if (!m.has(x.altn)) m.set(x.altn, { i: x.altn, nm: x.nm, ofp: x.last }); for (const x of (d.rom || []).filter(x => x.to === to && has(x))) if (!m.has(x.altn)) m.set(x.altn, { i: x.altn, nm: x.nm });
    const gov = govPlan(a, q('cs').toUpperCase(), from + to), gr = gov?.r ? { r: gov.r, last: '', type } : null;
    return json(JSON.stringify({ ...(gov ? { gov: { pld: gov.pld, fl: gov.fl, altn: gov.altn } } : {}), route: gr || (r ? { r: r.route, last: r.last, type: r.type, nm: r.nm } : null), altn: [...m.values()].filter(x => x.i !== from || x.nm).sort((x, y) => (x.nm || 9e3) - (y.nm || 9e3)), sb: { ...sbLink(a, type, from, to), ...gov?.sb }, fl, load: loadOf(d.load || [], a, type, from, to), occ: !!a }), 200, 'no-store');
  } catch (e) { return stop(502, 'no answer'); }
}
// Manuals of the library: only for members who are signed in with vAMSYS, never as a file with an own address (user, 2026-12-27)
async function manual(req, env, url) {
  const id = url.searchParams.get('id') || ''; if (!/^(index|EFB|EFB-GUIDE|EFB-FAQ|G-(OFP|LS|CARD|AML|PERF)|OM-[A-Z]|PAS-(OM-[A-D]|FCOM-320)|AOC|OPSPEC|ACL|CL-737|FCOM-(737|38M|777|330|345)|FCTM-(737|38M|777|330))$/.test(id)) return stop(400, 'bad request');
  try {
    const who = await pilot(req, env), f = id + (who.ok && /^(index|EFB|AOC|OPSPEC|ACL)$/.test(id) ? '-STAFF' : '') + (id === 'index' ? '.js' : '.html'); if (!who.id) return stop(403, 'sign in'); if (id === 'FCOM-345' && !who.ok) return stop(403, 'staff only'); // staff get their own editions; the A340-500 of the government is for staff only (user, 2026-12-29)
    const h = {}; for (const k of ['Accept-Encoding', 'If-None-Match']) if (req.headers.get(k)) h[k] = req.headers.get(k);
    const r = await env.ASSETS.fetch(new Request(new URL('/gia/docs/' + f, req.url), { headers: h })); if (r.status === 404) return stop(404, 'unknown');
    const x = new Headers(r.headers); x.set('Content-Type', 'text/plain; charset=utf-8'); x.set('Cache-Control', 'private, no-cache'); x.set('Vary', 'Authorization, Accept-Encoding'); return new Response(r.body, { status: r.status, headers: x });
  } catch (e) { return stop(502, 'no answer'); }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/api/doc') return req.method === 'GET' ? manual(req, env, url) : stop(405, 'bad request');
    if (/^\/gia\/docs(\/|$)|\.pdf$/i.test(url.pathname)) return stop(404, 'not found');
    if (url.pathname === '/gia/wx.php') return req.method === 'GET' ? sigwx(url) : stop(405, 'bad request');
    if (url.pathname === '/gia/wxdata') return req.method === 'GET' ? wxData(url) : stop(405, 'bad request');
    if (url.pathname === '/api/live') return req.method === 'GET' ? liveFlights(req, env) : stop(405, 'bad request');
    if (url.pathname === '/api/positions') return req.method === 'GET' ? positions(req, env) : stop(405, 'bad request');
    if (url.pathname === '/api/aircraft-log') return req.method === 'GET' ? aircraftLog(req, env, url) : stop(405, 'bad request');
    if (url.pathname === '/api/aircraft-state') return req.method === 'GET' || req.method === 'POST' ? aircraftState(req, env, url) : stop(405, 'bad request');
    if (url.pathname === '/api/aircraft') return req.method === 'GET' || req.method === 'POST' ? aircraft(req, env) : stop(405, 'bad request');
    if (url.pathname === '/api/aml') return req.method === 'POST' ? amlShared(req, env) : stop(405, 'bad request');
    if (url.pathname === '/api/state') return req.method === 'POST' ? state(req, env) : stop(405, 'bad request');
    if (url.pathname === '/api/telex') return req.method === 'GET' || req.method === 'POST' ? telex(req, env, url) : stop(405, 'bad request');
    if (url.pathname === '/api/loadsheet') return req.method === 'GET' || req.method === 'POST' ? loadsheet(req, env, url) : stop(405, 'bad request');
    if (url.pathname === '/api/logbook') return req.method === 'GET' ? logbook(req, env, url) : stop(405, 'bad request');
    if (url.pathname === '/api/safety') return req.method === 'GET' || req.method === 'POST' ? safety(req, env, url) : stop(405, 'bad request');
    if (url.pathname === '/api/learn') return req.method === 'GET' || req.method === 'POST' ? learn(req, env, url) : stop(405, 'bad request');
    if (url.pathname === '/api/routes') return req.method === 'GET' || req.method === 'POST' ? companyRoutes(req, env) : stop(405, 'bad request');
    if (url.pathname === '/api/route-values') return req.method === 'GET' || req.method === 'POST' ? routeVals(req, env) : stop(405, 'bad request');
    if (url.pathname === '/api/notams') return req.method === 'GET' || req.method === 'POST' ? coNotams(req, env, url) : stop(405, 'bad request');
    if (url.pathname === '/api/enroute') return req.method === 'GET' ? enroute(req, env, url) : stop(405, 'bad request');
    if (url.pathname === '/api/runways') { const d = req.method === 'GET' && await env.RUNWAYS?.get(); return d ? json(JSON.stringify(d), 200, 'public, max-age=3600') : stop(404, 'no data'); }
    if (url.pathname === '/api/simbrief') return req.method === 'POST' ? sbSign(req, env) : stop(405, 'bad request');
    if (url.pathname === '/api/schedule') return req.method === 'GET' ? schedule(req, env, url.searchParams.has('new')) : stop(405, 'bad request');
    if (url.pathname === '/api/dispatch') return req.method === 'GET' ? dispatch(req, env, url) : stop(405, 'bad request');
    if (url.pathname === '/api/taxi') return req.method === 'GET' || req.method === 'POST' ? taxiTimes(req, env) : stop(405, 'bad request');
    if (url.pathname === '/api/stands') return req.method === 'GET' ? standTable(req, env, url) : stop(405, 'bad request');
    if (url.pathname === '/api/stand') return req.method === 'GET' ? stand(req, env, url) : stop(405, 'bad request');
    return env.ASSETS.fetch(req);
  }
};
