import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContext, runInContext, runInNewContext } from 'node:vm';
import { server } from './server.mjs';
import worker, { amlTick } from './worker.mjs';

let at;
before(() => new Promise(ok => server.listen(0, '127.0.0.1', () => { at = `http://127.0.0.1:${server.address().port}`; ok(); })));
after(() => { server.close(); server.closeAllConnections(); });
const raw = path => new Promise((ok, no) => request(at, { path }, r => { r.resume(); ok(r.statusCode); }).on('error', no).end()); // fetch would tidy up the path

test('serves the home page, vGIA and clean addresses', async () => {
  for (const p of ['/', '/privacy', '/gia/', '/gia/js/core.js?v=1']) assert.equal((await fetch(at + p)).status, 200, p);
  assert.equal((await fetch(at + '/gia', { redirect: 'manual' })).headers.get('location'), '/gia/');
  assert.equal((await fetch(at + '/nothing')).status, 404);
});
test('never leaves its folders', async () => {
  for (const p of ['/../server.mjs', '/%2e%2e/worker.mjs', '/gia/..%2f..%2fserver.mjs', '/worker.mjs', '//server.mjs']) assert.equal(await raw(p), 404, p);
});
test('answers 304 for a known file', async () => {
  const etag = (await fetch(at + '/js/config.js')).headers.get('etag');
  assert.equal(await new Promise((ok, no) => request(at + '/js/config.js', { headers: { 'If-None-Match': etag } }, r => { r.resume(); ok(r.statusCode); }).on('error', no).end()), 304);
});
test('gives the API to the worker and limits input', async () => {
  assert.equal((await fetch(at + '/gia/wxdata?k=metar&id=1')).status, 400);
  assert.equal((await fetch(at + '/api/live')).status, 503); // no vAMSYS key
  assert.equal((await fetch(at + '/api/stand?dir=arrival&ap=CGK&flt=1')).status, 403); // not signed in
  assert.equal((await fetch(at + '/api/aircraft-state', { method: 'POST', body: 'x'.repeat(70000) })).status, 413);
  assert.equal((await fetch(at + '/', { method: 'DELETE' })).status, 405);
});
test('gives the manuals to signed-in members only and never as a file', async t => {
  for (const p of ['/gia/docs/OM-A.pdf', '/gia/docs/OM-A.html', '/gia/docs/OM-A', '/gia/docs/index.js', '/gia/docs/', '/GIA/docs/OM-A.html', '/gia//docs/OM-A.html', '/gia/docs%2FOM-A.html', '/gia/js/../docs/OM-A.html', '/x.pdf']) { const r = await fetch(at + p); assert.equal(r.status, 404, p); assert.ok(!(await r.text()).includes('Operations Manual'), p); }
  const real = globalThis.fetch; t.mock.method(globalThis, 'fetch', (u, o) => String(u).startsWith(at) ? real(u, o) : Promise.resolve(o.headers.Authorization === 'Bearer member-key-1' ? Response.json({ data: { username: 'IJV0100' } }) : new Response('', { status: 401 })));
  const get = (id, key, h = {}) => fetch(at + '/api/doc?id=' + id, { headers: { ...(key ? { Authorization: 'Bearer ' + key } : {}), ...h } });
  assert.deepEqual([(await get('OM-A')).status, (await get('OM-A', 'stranger-key')).status, (await get('index')).status], [403, 403, 403]);
  for (const id of ['AOC', 'OPSPEC', 'ACL', 'CL-737', 'FCOM-737', 'FCTM-737', 'FCOM-38M', 'FCTM-38M', 'FCOM-777', 'FCTM-777', 'FCOM-330', 'FCTM-330', 'G-OFP', 'G-LS', 'G-CARD', 'G-AML', 'G-PERF', 'PAS-OM-A', 'PAS-OM-B', 'PAS-OM-C', 'PAS-OM-D', 'PAS-FCOM-320']) { assert.equal((await get(id)).status, 403); assert.ok((await (await get(id, 'member-key-1')).text()).toLowerCase().includes('for flight simulation only')); }
  const r = await get('OM-A', 'member-key-1'), x = await r.text(); assert.equal(r.status, 200); assert.ok(x.includes('Operations Manual Part A')); assert.match(r.headers.get('cache-control'), /private/); assert.match(r.headers.get('content-type'), /text\/plain/);
  assert.match(await (await get('index', 'member-key-1')).text(), /DOC_INDEX/); assert.deepEqual([(await get('OM-Z', 'member-key-1')).status, (await get('../js/data', 'member-key-1')).status, (await get('G-XX', 'member-key-1')).status, (await get('FCTM-345', 'member-key-1')).status], [404, 400, 400, 400]);
});
test('gives staff their own edition of the EFB manual', async t => {
  const real = globalThis.fetch, id = { 'member-key-2': 'IJV0100', 'staff-key-2': 'IJV0008' }; t.mock.method(globalThis, 'fetch', (u, o) => { if (String(u).startsWith(at)) return real(u, o); const k = o.headers.Authorization.slice(7); return Promise.resolve(id[k] ? Response.json({ data: { username: id[k] } }) : new Response('', { status: 401 })); });
  const get = (x, key) => fetch(at + '/api/doc?id=' + x, { headers: key ? { Authorization: 'Bearer ' + key } : {} });
  assert.equal((await get('EFB')).status, 403); assert.equal((await get('EFB', 'stranger-key')).status, 403); assert.equal((await get('EFB-STAFF', 'member-key-2')).status, 400);
  const g = await get('EFB-GUIDE', 'member-key-2'); assert.equal(g.status, 200); assert.ok((await g.text()).includes('First Flight Guide')); assert.equal((await get('EFB-GUIDE')).status, 403); const q = await get('EFB-FAQ', 'member-key-2'); assert.equal(q.status, 200); assert.ok((await q.text()).includes('I forgot to sign the AML')); assert.equal((await get('EFB-FAQ')).status, 403);
  const m = await (await get('EFB', 'member-key-2')).text(), s = await (await get('EFB', 'staff-key-2')).text(); assert.ok(m.includes('My FOQA') && !m.includes('Staff Edition') && !m.includes('Staff Functions')); assert.ok(s.includes('Staff Edition') && s.includes('Staff Functions') && s.includes('My FOQA'));
  assert.equal((await get('FCOM-345', 'member-key-2')).status, 403); assert.equal((await get('FCOM-345', 'staff-key-2')).status, 200); // the A340-500 of the government: staff only
  for (const d of ['index', 'AOC', 'OPSPEC', 'ACL', 'OM-A', 'EFB']) { const m = await (await get(d, 'member-key-2')).text(), s = await (await get(d, 'staff-key-2')).text(); assert.ok(m.length > 5000 && !/A340|PK-GRD|GIA3791/.test(m), d); if (d !== 'OM-A') assert.ok(s.includes('A340'), d); if (d !== 'index') assert.equal((await get(d + '-STAFF', 'member-key-2')).status, 400); assert.equal((await fetch(at + '/gia/docs/' + d + '-STAFF.html')).status, 404); }
  assert.equal((await fetch(at + '/gia/docs/index-STAFF.js')).status, 404); assert.ok(!(await fetch(at + '/api/doc?id=AOC', { headers: { Authorization: 'Bearer staff-key-2' } })).headers.get('cache-control').includes('public'));
  assert.ok(!(await (await get('index', 'member-key-2')).text()).includes('Staff Edition')); assert.equal((await fetch(at + '/gia/docs/EFB-STAFF.html')).status, 404);
});
test('asks for the same weather once', async t => {
  const real = globalThis.fetch; let n = 0;
  t.mock.method(globalThis, 'fetch', (u, o) => String(u).startsWith(at) ? real(u, o) : (n++, Promise.resolve(Response.json([{ rawOb: 'METAR EHAM', rawTaf: 'TAF EHAM' }]))));
  const get = async q => (await fetch(at + '/gia/wxdata?k=metar&id=EHAM' + q)).json();
  const [a, b] = await Promise.all([get(''), get('&x=1')]);
  assert.equal(a.metar, 'METAR EHAM'); assert.deepEqual(b, a); assert.deepEqual(await get(''), a); assert.equal(n, 1);
});
test('gives live flights to staff with a read only key', async t => {
  let scope, who = 'IJV0008';
  t.mock.method(globalThis, 'fetch', async (u, o) => {
    if (u.endsWith('/oauth/token')) { scope = o.body.get('scope'); return Response.json({ access_token: 'k', expires_in: 3600 }); }
    if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: who } });
    if (u.endsWith('/flight-map')) return Response.json({ data: [{ bookingId: 1, pilot: { username: 'IJV0008' } }] });
    if (u.includes('/pilots?')) return Response.json({ data: [{ username: 'IJV0008', name: 'Test Pilot' }] });
    throw new Error('unexpected ' + u);
  });
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0008'];") } };
  const live = key => worker.fetch(new Request('http://efb/api/live', { headers: { Authorization: 'Bearer ' + key } }), env);
  const r = await live('staff-token-1'); assert.equal(r.status, 200); const j = await r.json();
  assert.equal(j.data.length, 1); assert.equal(j.names.IJV0008, 'Test Pilot'); assert.equal(scope, 'ops:read');
  who = 'IJV9999'; assert.equal((await live('pilot-token-2')).status, 403);
});
test('lets any number of staff use the telex of OCC', async t => {
  const online = { ivao: ['GIA714', 'GIA1'], vatsim: ['GIA1'] }, sent = [], now = Math.floor(Date.now() / 1000); const polls = []; let refuse = false;
  t.mock.method(globalThis, 'fetch', async (u, o) => {
    if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } });
    assert.ok(u.includes('hoppie')); const b = Object.fromEntries(o.body); assert.ok(b.type !== 'poll' || b.from !== 'IJVOPS'); if (b.type === 'ping') assert.equal(b.from, 'IJVOPS'); // a poll of IJVOPS would take messages from the current EFB
    if (b.type === 'poll') { polls.push([b.logon, b.from]); return new Response('ok {GIA1 telex {FOR DISPATCH}} {GIA1 cpdlc {/data2/1//Y/X}}'); }
    if (b.type === 'ping') return new Response(`ok {${online[b.logon].filter(c => c === b.packet).join(' ')}}`);
    if (refuse) return new Response('error {callsign already in use}');
    sent.push([b.logon, b.from, b.to, b.packet]); return new Response('ok');
  });
  const inbox = [{ time: now - 9e4, from: 'GIA714', text: 'YESTERDAY', network: 'ivao' }, { time: now - 60, from: 'GIA714', text: 'HELLO OCC', network: 'ivao' }, { time: now - 30, from: 'GIA1', text: 'HI', network: 'vatsim' }];
  const env = { HOPPIE_LOGON: 'ivao', HOPPIE_LOGON_VATSIM: 'vatsim', INBOX: async () => JSON.stringify(inbox), ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001', 'IJV0002'];") } };
  const ask = (id, q = '', body, e = env) => worker.fetch(new Request('http://efb/api/telex' + q, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer telextest-' + id }, body: body && JSON.stringify(body) }), e);
  assert.equal((await ask('IJV0001', '', undefined, { ...env, HOPPIE_LOGON: '', HOPPIE_LOGON_VATSIM: '' })).status, 503);
  assert.equal((await ask('IJV0009')).status, 403); assert.equal((await ask('IJV0009', '', { to: 'GIA714', text: 'X' })).status, 403);
  const [a, b] = await Promise.all(['IJV0001', 'IJV0002'].map(id => ask(id, '', { to: 'GIA714', text: 'Safe flight\n' + id }))); assert.deepEqual([a.status, b.status], [200, 200]);
  const [x, y] = await Promise.all(['IJV0001', 'IJV0002'].map(async id => (await ask(id)).json())); assert.deepEqual(x.data, y.data);
  assert.deepEqual(x.data.map(m => [m.out, m.text, m.net, m.by]).sort(), [[false, 'HELLO OCC', 'IVAO', undefined], [false, 'HI', 'VATSIM', undefined], [true, 'SAFE FLIGHT IJV0001', 'IVAO', 'IJV0001'], [true, 'SAFE FLIGHT IJV0002', 'IVAO', 'IJV0002']]);
  assert.equal((await ask('IJV0001', '', { to: 'GIA9', text: 'X' })).status, 409); // not online
  assert.equal((await ask('IJV0001', '', { to: 'GIA1', text: 'X' })).status, 409); // on both networks
  assert.equal((await ask('IJV0001', '', { to: 'GIA1', text: 'X', net: 'VATSIM' })).status, 200); assert.deepEqual(sent.at(-1), ['vatsim', 'IJVOPS', 'GIA1', 'X']); assert.equal(sent.length, 3);
  assert.equal((await ask('IJV0001', '', { to: 'gia 1', text: 'X' })).status, 400);
  for (const st of ['GIA714', 'IJV0002', 'AB']) assert.equal((await ask('IJV0001', '', { to: 'GIA1', text: 'X', net: 'VATSIM', st })).status, 400); // a flight, the ID of another, too short
  assert.deepEqual(polls, []); assert.equal((await ask('IJV0001', '', { to: 'GIA1', text: 'X', net: 'VATSIM', st: 'DISPATCH' })).status, 200); assert.deepEqual(sent.at(-1), ['vatsim', 'DISPATCH', 'GIA1', 'X']);
  assert.equal((await ask('IJV0001', '', { to: 'GIA714', text: 'X', st: 'IJV0001' })).status, 200);
  const now2 = Date.now(); t.mock.method(Date, 'now', () => now2 + 8e4); const all = await (await ask('IJV0002', '?st=IJVOPS')).json(); // after the last answer
  assert.deepEqual(polls, [['vatsim', 'DISPATCH'], ['ivao', 'IJV0001']]); assert.ok(all.data.some(m => !m.out && m.text === 'FOR DISPATCH' && m.st === 'DISPATCH' && m.net === 'VATSIM'));
  refuse = true; const r = await ask('IJV0001', '', { to: 'GIA714', text: 'X' }); assert.equal(r.status, 500); assert.equal((await r.json()).error, 'The name IJVOPS is in use with another logon code. Choose another name');
});
test('keeps one aircraft database for staff and pilots', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'efb-')), real = globalThis.fetch, was = process.env.DATA_DIR; process.env.DATA_DIR = dir;
  t.after(() => { rmSync(dir, { recursive: true }); if (was == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = was; });
  t.mock.method(globalThis, 'fetch', async (u, o) => String(u).startsWith(at) ? real(u, o) : Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }));
  const staff = readFileSync(new URL('home/js/config.js', import.meta.url), 'utf8').match(/STAFF = \[\s*'(\w+)'/)[1];
  const ask = async (id, body) => { const r = await fetch(at + '/api/aircraft', { method: body ? 'POST' : 'GET', headers: id ? { Authorization: 'Bearer actest-' + id } : {}, body: body && JSON.stringify(body) }); return { s: r.status, ...await r.json() }; };
  assert.equal((await ask('')).s, 403); assert.equal((await ask('IJV99999', { put: [{ reg: 'PK-AAA', type: 'B738' }] })).s, 403);
  for (const p of ['/data/ijv-aircraft.json', '/ijv-aircraft.json', '/%2e%2e/data/ijv-aircraft.json']) assert.equal(await raw(p), 404, p);
  const a = await ask(staff), n = a.ac.length, x = a.ac.find(q => q.reg === 'PK-GFM'); assert.ok(n > 50 && x.rmk);
  const pil = (await ask('IJV99999')).ac.find(q => q.reg === 'PK-GFM'); assert.equal(pil.mtow, x.mtow); assert.ok(!('rmk' in pil) && !('by' in pil) && !('sbId' in pil));
  const b = await ask(staff, { put: [{ ...x, dow: 43000 }], old: x.reg, at: x.at }); assert.equal(b.s, 200); assert.equal(b.ac.length, n);
  assert.equal((await ask('IJV99999')).ac.find(q => q.reg === 'PK-GFM').dow, 43000); assert.ok(readdirSync(dir).join() === 'aircraft.json');
  assert.equal((await ask(staff, { put: [{ ...x, dow: 1 }], old: x.reg, at: x.at })).s, 409); // somebody saved in the meantime
  assert.equal((await ask(staff, { put: [x] })).s, 409); // a new aircraft with a known registration
  for (const bad of [{ ...x, reg: '<b>' }, { ...x, reg: 'PK-NEW', mzfw: 99000 }, { ...x, reg: 'PK-NEW', dow: 'x' }, { reg: 'PK-NEW' }]) assert.equal((await ask(staff, { put: [bad] })).s, 400);
  assert.deepEqual((await Promise.all(['PK-AA1', 'PK-AA2', 'PK-AA3'].map(reg => ask(staff, { put: [{ reg, type: 'B738' }] })))).map(r => r.s), [200, 200, 200]); assert.equal((await ask(staff)).ac.length, n + 3); // none is lost
  assert.equal((await ask(staff, { put: [x], all: true })).ac.find(q => q.reg === 'PK-GFM').dow, x.dow); // import
  const d = (await ask(staff)).ac.find(q => q.reg === 'PK-AA1'); assert.equal((await ask(staff, { old: 'PK-AA1', at: d.at })).ac.length, n + 2);
  process.env.DATA_DIR = join(dir, 'missing'); assert.equal((await ask(staff, { put: [{ reg: 'PK-AA9', type: 'B738' }] })).s, 500); // not saved is never reported as saved
});
test('sends a signed load sheet by ACARS before the pushback', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2026, 11, 26, 9, 45) + 864e5 * 30 }); // later than the answers kept by the tests above
  let online = [], map = [], fail = false; const sent = [], flow = async () => { for (let i = 0; i < 30; i++) await new Promise(setImmediate); }, wait = async ms => { t.mock.timers.tick(ms); await flow(); };
  t.mock.method(globalThis, 'fetch', async (u, o) => {
    if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } });
    if (u.endsWith('/oauth/token')) return Response.json({ access_token: 'k', expires_in: 3600 });
    if (u.endsWith('/flight-map')) return map ? Response.json({ data: map }) : new Response('', { status: 500 });
    const b = Object.fromEntries(o.body); if (b.type === 'poll') { assert.equal(b.from, 'QUCGKXGGA'); return new Response('ok'); } if (b.type === 'ping') return new Response(`ok {${online.includes(b.logon) ? b.packet : ''}}`);
    if (fail) return new Response('error {down}'); sent.push([b.logon, b.from, b.to, b.packet]); return new Response('ok');
  });
  t.mock.method(console, 'log', () => {});
  const env = { HOPPIE_LOGON: 'ivao', HOPPIE_LOGON_VATSIM: 'vatsim', VAMSYS_OPS_ID: 'x', VAMSYS_OPS_SECRET: 'x', ASSETS: { fetch: async () => new Response('const STAFF = [];') } };
  const ask = async (id, q, body, e = env) => { const r = await worker.fetch(new Request('http://efb/api/loadsheet' + (q ? '?id=' + q : ''), { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer loadsheet-' + id }, body: body && JSON.stringify(body) }), e); return { ...await r.json(), code: r.status }; };
  const sheet = (id, more) => ({ id, cs: 'GIA420', dep: 'WIII', flt: 'GA420/26', fr: 'CGK', to: 'DPS', ed: 1, sig: Date.now(), tob: 165, zfw: 59035, mz: 21.44, mt: 23.6, stab: 'STAB:26K FLAP 1/5 5.1 UP', ...more });
  const flight = (speed, more) => ({ pilot: { username: 'IJV0100' }, booking: { callsign: 'GIA420', network: 'VATSIM' }, departureAirport: { icao: 'WIII', lat: -6.13, lon: 106.66 }, progress: { latitude: -6.12, longitude: 106.65, groundSpeed: speed, currentPhase: 'x' }, ...more });
  assert.equal((await ask('IJV0100', 'a', undefined, { ...env, HOPPIE_LOGON: '', HOPPIE_LOGON_VATSIM: '' })).code, 503); assert.equal((await ask('IJV0100', 'a')).st, 'none');
  for (const bad of [{ flt: 'HELLO' }, { zfw: '59035' }, { mt: null }, { cs: 'GIA 420' }, { sig: 1 }]) assert.equal((await ask('IJV0100', '', sheet('a', bad))).code, 400);
  online = ['ivao', 'vatsim']; map = [flight(0)]; assert.equal((await ask('IJV0100', '', sheet('a'))).st, 'wait'); await wait(29000); assert.equal(sent.length, 0); await wait(21000); // 30 to 50 s; both networks: the one of the booking
  assert.deepEqual(sent, [['vatsim', 'QUCGKXGGA', 'GIA420', 'LOADSHEET 25JAN27 0945 E1\nGA420/26 CGK DPS\nTOB 165\nZFW 59035\nMACZFW 21.4\nMACTOW 23.6\nSTAB:26K FLAP 1/5 5.1 UP']]);
  const log = async () => (await (await worker.fetch(new Request('http://efb/api/telex', { headers: { Authorization: 'Bearer loadsheet-IJV0001' } }), { ...env, INBOX: async () => '[]', ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } })).json()).ls;
  assert.equal((await ask('IJV0100', 'a')).st, 'sent'); assert.equal((await ask('IJV0101', 'a')).st, 'none'); await wait(3e5); assert.equal(sent.length, 1); // once only, own flights only
  await ask('IJV0100', '', sheet('a', { ed: 2 })); await ask('IJV0100', '', { id: 'a', off: true }); await wait(12e4); assert.equal(sent.length, 1); // opened again before it was sent
  online = []; await ask('IJV0100', '', sheet('a', { ed: 3, mz: null, stab: '' })); await wait(5e4); assert.match((await ask('IJV0100', 'a')).why, /not online/);
  online = ['ivao']; map = [flight(0, { departureAirport: { icao: 'WIII', lat: 5, lon: 106 } })]; await wait(6e4); assert.match((await ask('IJV0100', 'a')).why, /not show the aircraft/);
  map = null; fail = true; await wait(6e4); assert.match((await ask('IJV0100', 'a')).why, /down/); fail = false; await wait(6e4); assert.equal(sent.at(-1)[3].split('\n').slice(3).join(), 'ZFW 59035,MACTOW 23.6'); assert.equal(sent.length, 2); // no vAMSYS data: Hoppie is enough
  map = [flight(4)]; await wait(6e4); await ask('IJV0100', '', sheet('b')); await wait(5e4); assert.equal((await ask('IJV0100', 'b')).st, 'late'); // pushback has begun
  map = [flight(0)]; await wait(6e4); await ask('IJV0200', '', sheet('c')); await wait(5e4); assert.match((await ask('IJV0200', 'c')).why, /another pilot/); assert.equal(sent.length, 2);
  await ask('IJV0100', '', sheet('d')); await ask('IJV0100', '', { id: 'd', off: true, out: true }); const l = await log(); assert.deepEqual(l.map(m => m.st), ['sent', 'off', 'sent', 'late', 'err', 'late']); // the log of OCC
  assert.deepEqual([l[0].cs, l[0].by, l[0].net, l[0].text === sent[0][3], l[0].sent > l[0].made, l[1].sent], ['GIA420', 'IJV0100', 'VATSIM', true, true, 0]);
});
test('keeps the data of a pilot for all own devices', async t => {
  t.mock.method(globalThis, 'fetch', async (u, o) => Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }));
  const db = new Map(), env = { PILOTS: { get: async i => structuredClone(db.get(i) || null), put: async (i, d) => db.set(i, structuredClone(d)) }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const ask = async (id, body, e = env) => { const r = await worker.fetch(new Request('http://efb/api/state', { method: 'POST', headers: id ? { Authorization: 'Bearer statekey-' + id } : {}, body: JSON.stringify(body) }), e); return { ...await r.json(), code: r.status }; };
  assert.equal((await ask('', { e: '', k: {}, put: {} })).code, 403); assert.equal((await ask('IJV0008', { e: '', k: {}, put: {} }, { ...env, PILOTS: null })).code, 503); assert.equal((await ask('IJV0008', { e: '', k: {}, put: { __proto__x: 'a' } })).code, 400);
  const a = await ask('IJV0008', { e: '', k: {}, put: { g: 'lost' } }); assert.deepEqual([a.id, a.k, a.get], ['IJV0008', {}, {}]); // the first answer only gives the mark
  const e = a.e; assert.deepEqual((await ask('IJV0008', { e, k: {}, put: { g: '1', 'f:x': 'PC' } })).k, { g: 1, 'f:x': 1 });
  assert.deepEqual((await ask('IJV0008', { e: '', k: {}, put: {} })).get, { g: [1, '1'], 'f:x': [1, 'PC'] }); // tablet
  assert.deepEqual((await ask('IJV0008', { e, k: { g: 1, 'f:x': 1 }, put: { 'f:x': 'tablet' } })).k, { 'f:x': 2 });
  const c = await ask('IJV0008', { e, k: { g: 1, 'f:x': 1 }, put: { 'f:x': 'old PC', g: '2' } }); assert.deepEqual([c.k, c.get], [{ g: 2 }, { 'f:x': [2, 'tablet'] }]);
  await ask('IJV0008', { e, k: { 'f:x': 2 }, put: { 'f:x': null } }); assert.deepEqual((await ask('IJV0008', { e, k: { g: 2, 'f:x': 2 }, put: {} })).get, { 'f:x': [3, null] });
  assert.deepEqual((await ask('IJV0300', { e, k: {}, put: { g: 'no' } })).get, {}); assert.equal(db.get('IJV0008').k.g[1], '2'); // another pilot
});
test('shares the AML of an aircraft between pilots and MCC', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 26, 9) }); t.mock.method(globalThis, 'fetch', async (u, o) => Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }));
  let file = null; const late = p => { if (p.st === 'review' && Date.now() >= p.at + 864e5) p.st = 'shop'; }, env = { AML: { get: async () => structuredClone(file), put: async (d, save) => { if (save) file = structuredClone(d); }, late }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001', 'IJV0002'];") } };
  const ask = async (id, b = {}) => { const r = await worker.fetch(new Request('http://efb/api/aml', { method: 'POST', headers: id ? { Authorization: 'Bearer amlkeys-' + id } : {}, body: JSON.stringify({ e: file?.e || '', n: 0, all: id < 'IJV0100', regs: [], put: [], ...b }) }), env); return { ...await r.json(), code: r.status }; };
  const page = (id, by, x) => ({ id, reg: 'PK-GUC', src: 'pilot', by: 'NAME', byId: by, at: Date.now(), text: 'PACK', st: 'review', seq: 55, ...x });
  assert.equal((await ask('')).code, 403); await ask('IJV0300', { put: [[[0, page('lost', 'IJV0300')]]] }); assert.deepEqual(file.p, {}); // the first answer only gives the mark
  const a = await ask('IJV0300', { put: [[[0, page('a', 'IJV0300')]], [[0, page('x', 'IJV0400')]], [[0, page('y', 'IJV0300', { dec: { by: 'IJV0001' } })]], [[0, page('z', 'IJV0300', { act: { by: 'IJV0001' } })]], [[0, page('__proto__', 'IJV0300')]]] });
  assert.deepEqual([a.no, a.seq, a.pages.map(x => [x[0], x[1].id, x[1].seq, x[1].by])], [[1, 2, 3, 4], { 'PK-GUC': 1 }, [[1, 'a', 0, 'NAME']]]); // only own pages without a decision; the server gives the number
  assert.equal((await ask('IJV0400')).pages[0][1].by, ''); assert.equal((await ask('IJV0001')).pages[0][1].by, 'NAME'); // names only for staff
  const p = file.p.a[1], q = page('b', 'IJV0001', { src: 'mcc', st: 'closed' }), m = await ask('IJV0001', { n: 1, put: [[[1, { ...p, st: 'closed', dec: { by: 'IJV0001' }, cl: { id: 'b', seq: 9 } }], [0, q]]] }); assert.deepEqual([m.no, file.p.a[1].cl.seq, file.p.b[1].seq], [[], 1, 1]);
  const s = await ask('IJV0002', { n: 1, put: [[[1, { ...p, st: 'hil' }], [0, page('c', 'IJV0002')]]] }); assert.deepEqual([s.no, s.pages.length, 'c' in file.p, file.p.a[1].st], [[0], 2, false, 'closed']); // the first decision stays, the group is refused as a whole
  assert.deepEqual((await ask('IJV0300', { n: 3, put: [[[2, { ...file.p.a[1], text: 'NO' }]]] })).no, [0]); assert.deepEqual((await ask('IJV0400')).pages, []); assert.equal((await ask('IJV0400', { n: 3, regs: ['PK-GUC'] })).pages.length, 2); // decided; closed pages only for the own aircraft
  await ask('IJV0300', { n: 3, put: [[[0, page('d', 'IJV0300')]]] }); t.mock.timers.setTime(Date.UTC(2026, 11, 27, 10)); const e = await ask('IJV0400', { n: 4 }); assert.deepEqual([e.n, e.pages[0][1].st], [5, 'shop']); // 24 hours without MCC
});
test('runs the AML rules of the browser on the server', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'aml-')), real = globalThis.fetch; process.env.DATA_DIR = dir; t.after(() => { delete process.env.DATA_DIR; rmSync(dir, { recursive: true, force: true }); });
  t.mock.method(globalThis, 'fetch', async (u, o) => String(u).startsWith(at) ? real(u, o) : Response.json({ data: { username: 'IJV0300' } }));
  const ask = async b => (await fetch(at + '/api/aml', { method: 'POST', headers: { Authorization: 'Bearer amlrules-IJV0300' }, body: JSON.stringify({ n: 0, all: false, regs: ['PK-GUC'], put: [], ...b }) })).json(), { e } = await ask({ e: '' });
  const p = { reg: 'PK-GUC', src: 'pilot', byId: 'IJV0300', text: 'PACK', st: 'review' }; await ask({ e, put: [[[0, { ...p, id: 'one', at: Date.now() - 30 * 36e5 }]], [[0, { ...p, id: 'two', at: Date.now() - 50 * 36e5 }]]] });
  const r = await ask({ e }); assert.deepEqual(r.pages.map(x => [x[1].id, x[1].st]).sort(), [['one', 'shop'], ['two', 'shop']]); assert.equal(JSON.parse(readFileSync(join(dir, 'aml.json'), 'utf8')).p.two[1].act.by, 'AUTO'); // never out of the hangar by itself
});
test('takes an aircraft in the hangar out of service in vAMSYS until MCC returns it', async t => {
  const now = Date.UTC(2026, 11, 28, 9); t.mock.timers.enable({ apis: ['Date'], now }); const puts = [], tdz = '[MX-AUTO] check', AC = { 1: { id: 1, registration: 'PK-AA1', hide_in_phoenix: false, internal_remarks: 'Keep me' }, 2: { id: 2, registration: 'PK-AA2', hide_in_phoenix: true, internal_remarks: null }, 3: { id: 3, registration: 'PK-AA3', hide_in_phoenix: false, internal_remarks: null }, 4: { id: 4, registration: 'PK-AA4' }, 5: { id: 5, registration: 'PK-AA4' } };
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => {
    const p = String(u).replace(/^https:\/\/vamsys\.io(\/api\/v3\/operations)?/, ''), id = p.match(/^\/fleet\/7\/aircraft\/(\d)$/)?.[1]; if (p === '/oauth/token') return Response.json({ access_token: 'k', expires_in: 86400 });
    if (id && o.method === 'PUT') { puts.push(id); Object.assign(AC[id], JSON.parse(o.body)); return Response.json({}); } return Response.json({ data: id ? AC[id] : p.startsWith('/fleet?') ? [{ id: 7 }] : Object.values(AC) });
  });
  const pg = (id, reg, st, x) => [1, { id, reg, st, at: now, ata: '49', text: 'APU U/S', ...x }], file = { e: 'x', n: 1, seq: {}, p: { a: pg('a', 'PK-AA1', 'shop'), b: pg('b', 'PK-AA2', 'shop', { aog: { until: now + 864e5 } }), c: pg('c', 'PK-AA3', 'hil'), d: pg('d', 'PK-AA4', 'shop'), r: pg('r', 'PK-AA3', 'review') } };
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', VAMSYS_WRITE: 'on', AML: { get: async () => file, put: async () => { }, late: p => { if (Date.now() > p.at + 864e5) p.st = 'shop'; } } };
  await amlTick({ ...env, VAMSYS_WRITE: '' }); assert.deepEqual(puts, []);
  await amlTick(env); assert.deepEqual([puts, file.va], [['1', '2'], { 'PK-AA1': { was: false }, 'PK-AA2': { was: true } }]); assert.match(AC[1].internal_remarks, /^Keep me\n\[MCC\] AOG: 49 APU U\/S \(AML/); assert.match(AC[2].internal_remarks, /AOG until 2026-12-29/); // twice in vAMSYS = not touched
  await amlTick(env); assert.equal(puts.length, 2); // only once
  file.p.a[1].st = 'closed'; file.p.b[1].st = 'hil'; await amlTick(env); assert.deepEqual([AC[1].hide_in_phoenix, AC[1].internal_remarks, AC[2].hide_in_phoenix, AC[2].internal_remarks, file.va], [false, 'Keep me', true, null, {}]); // hidden before for another reason: stays hidden
  t.mock.timers.setTime(now + 9e7); await amlTick(env); assert.equal(AC[3].hide_in_phoenix, true); AC[3].internal_remarks += '\n' + tdz; file.p.r[1].st = 'closed'; await amlTick(env); assert.deepEqual([AC[3].hide_in_phoenix, AC[3].internal_remarks], [true, tdz]); // no review in 24 h; the mark of the other tool holds it
});
test('opens an AML page for a hard landing and hides the aircraft until MCC releases it', async t => {
  const { default: w, amlTick: tick } = await import('./worker.mjs?hard'), now = Date.UTC(2027, 1, 1, 9), iso = m => new Date(now + m * 6e4).toISOString(); t.mock.timers.enable({ apis: ['Date'], now });
  const hard = runInNewContext(readFileSync(join(import.meta.dirname, 'gia/js/amldb.js'), 'utf8') + ';amlHard'), AC = { 1: { id: 1, registration: 'PK-CC1', hide_in_phoenix: false, internal_remarks: null }, 2: { id: 2, registration: 'PK-CC2', hide_in_phoenix: false, internal_remarks: null } }, puts = [];
  const pir = (id, x) => ({ id, aircraft_id: 1, departure_airport_id: 5, arrival_airport_id: 6, callsign: 'GIA424', status: 'accepted', type: 'scheduled', landing_rate: -200, landing_g: 1.2, landing_time: iso(3), created_at: iso(4), flight_length: 6000, ...x }); let rows = [pir(1, { landing_g: 2.5, created_at: iso(-60) })];
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => {
    const p = String(u).replace(/^https:\/\/vamsys\.io(\/api\/v3\/operations)?/, ''), id = p.match(/aircraft\/(\d)$/)?.[1]; if (p === '/oauth/token') return Response.json({ access_token: 'k', expires_in: 86400 }); if (id && o.method === 'PUT') { puts.push(id); Object.assign(AC[id], JSON.parse(o.body)); return Response.json({}); }
    return Response.json({ data: id ? AC[id] : p.startsWith('/pireps') ? rows : p === '/airports/6' ? { iata: 'DPS', icao: 'WADD' } : p.startsWith('/airports') ? { iata: 'CGK' } : p.startsWith('/fleet?') ? [{ id: 7, code: 'B738' }] : Object.values(AC) });
  });
  const file = { e: 'x', n: 4, seq: { 'PK-CC1': 7 }, p: {} }, env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', VAMSYS_WRITE: 'on', AIRCRAFT: { get: async () => [{ reg: 'PK-CC1', type: 'A333' }] }, AML: { get: async () => file, put: async () => { }, late() { }, hard } }, at = async m => { t.mock.timers.setTime(now + m * 6e4); await tick(env); };
  await at(0); assert.deepEqual([file.p, file.hl], [{}, now]); // PIREPs from before the start stay out
  rows = [pir(6, { aircraft_id: 2, landing_g: 2.5 }), pir(5, { landing_rate: null, landing_g: 1.8 }), pir(4, { landing_rate: -900, landing_g: 1.79 }), pir(3, { landing_g: 2.5, status: 'rejected' }), pir(2, { landing_rate: -310, landing_g: 1.85 }), ...rows]; // 6: not in OCC
  await at(6); assert.deepEqual(Object.values(file.p).map(([n, p]) => [n, p.id, p.reg, p.seq, p.st, p.dep, p.arr, p.text]), [[5, 'hl2', 'PK-CC1', 7, 'shop', 'CGK', 'DPS', 'HARD LANDING AT DPS, 1.85 G / -310 FPM.'], [6, 'hl5', 'PK-CC1', 8, 'shop', 'CGK', 'DPS', 'HARD LANDING AT DPS, 1.8 G.']]); assert.match(file.p.hl5[1].act.text, /INSPECTION REQUIRED, ABOUT 24 HOURS/);
  assert.deepEqual(puts, []); await at(12); assert.equal(Object.keys(file.p).length, 2); await at(22); assert.deepEqual([puts, AC[1].hide_in_phoenix, file.va], [['1'], true, { 'PK-CC1': { was: false } }]); // once, and in vAMSYS after 15 min
  AC[1].hide_in_phoenix = false; await at(34); assert.equal(AC[1].hide_in_phoenix, true); // shown again by another tool, but not released
  file.p.hl2[1].st = 'closed'; await at(36); assert.equal(AC[1].hide_in_phoenix, true); file.p.hl5[1].st = 'closed'; await at(42); assert.deepEqual([AC[1].hide_in_phoenix, AC[1].internal_remarks, Object.keys(file.p).length], [false, null, 2]);
  assert.deepEqual([['B738', 2.09], ['B738', 2.1], ['A345', 1.79], ['A345', 1.8], ['B38M', 1.8], ['B77W', 1.8]].map(([type, g]) => hard({ type, hl: { g }, at: 1 })), [false, true, false, true, true, true]);
  assert.ok(w);
});
test('closes a flight with its PIREP and keeps it in the logbook', async t => {
  const { default: w, amlTick: tick } = await import('./worker.mjs?log'), now = Date.UTC(2027, 1, 1, 9), iso = m => new Date(now + m * 6e4).toISOString(); t.mock.timers.enable({ apis: ['Date'], now });
  const pir = (id, x) => ({ id, pilot_id: 8, aircraft_id: 1, departure_airport_id: 5, arrival_airport_id: 6, callsign: 'GIA415', flight_number: 'GA415', status: 'complete', off_blocks_time: iso(-120.5), departure_time: iso(-110), landing_time: iso(-15), on_blocks_time: iso(-8), created_at: iso(-5), fuel_used: 4100, landing_rate: -150, landing_g: 1.2, block_length: 6750, ...x }); let rows = [pir(1)], asked = '';
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => {
    const p = String(u).replace(/^https:\/\/vamsys\.io(\/api\/v3\/operations)?/, ''); if (p === '/oauth/token') return Response.json({ access_token: 'k', expires_in: 86400 }); if (p.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }); if (p.startsWith('/pireps')) asked = p;
    return Response.json({ data: p.startsWith('/pireps') ? rows : p.startsWith('/pilots') ? [{ id: 8, username: 'IJV0008', name: 'A' }, { id: 9, username: 'IJV0300', name: 'B' }] : p === '/airports/5' ? { icao: 'WADD' } : p.startsWith('/airports') ? { icao: 'WIII' } : p.startsWith('/fleet?') ? [{ id: 7, code: 'B738' }] : [{ id: 1, registration: 'PK-GNR' }] });
  });
  const std = now - 78e5, fl = (id, x) => JSON.stringify({ id, callsign: 'GIA415', no: 'GA415', reg: 'PK-GNR', std, t: { out: std + 6e4, off: 0, on: 0, in: 0 }, fuel: { out: '9 000', in: '' }, ...x }), plan = c => JSON.stringify({ from: { icao: c } }), db = new Map([['IJV0008', { e: 'x', k: { g: [1, '{}'], 'f:a': [4, fl('a')], 'o:a': [1, plan('WADD')], 'f:b': [1, fl('b', { std: std - 36e5 })], 'o:b': [1, plan('WIII')], 'f:c': [1, fl('c', { std: std - 864e5 })], 'o:c': [1, plan('WADD')] } }]]), log = new Map(), copy = x => structuredClone(x);
  const file = { e: 'x', n: 1, seq: {}, p: { q: [1, { id: 'q', reg: 'PK-GNR', st: 'hil', by: 'Somebody', src: 'pilot', byId: 'IJV0100' }] } }, env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', AIRCRAFT: { get: async () => [] }, AML: { get: async () => file, put: async () => { }, late() { } }, PILOTS: { get: async i => copy(db.get(i) || null), put: async (i, d) => db.set(i, copy(d)) }, LOGBOOK: { has: async i => log.has(i), get: async i => copy(log.get(i) || null), put: async (i, d) => log.set(i, copy(d)) }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const get = async (id, q) => { const r = await w.fetch(new Request('http://efb/api/logbook?' + q, { headers: { Authorization: 'Bearer logkey-' + id } }), env); return [r.status, await r.json()]; }, state = async (id, body) => (await w.fetch(new Request('http://efb/api/state', { method: 'POST', headers: { Authorization: 'Bearer logkey-' + id }, body: JSON.stringify(body) }), env)).json();
  await tick(env); const part = () => db.get('IJV0008').k['f:a'], a = JSON.parse(part()[1]); assert.equal(part()[0], 5); assert.deepEqual([a.pirep.id, a.t.out, a.t.in, a.fuel.in], [1, std + 6e4, Date.parse(iso(-8)), '4900']); assert.equal(db.get('IJV0008').k['f:b'][0] + db.get('IJV0008').k['f:c'][0], 2); // the time of the pilot stays; another departure and another day are not touched
  assert.deepEqual([log.get(1).id, log.get(1).o.from.icao, log.get(1).hold.map(p => p.id)], ['IJV0008', 'WADD', ['q']]);
  const s = await state('IJV0008', { e: 'x', k: { g: 1, 'f:a': 5, 'o:a': 1, 'f:b': 1, 'o:b': 1, 'f:c': 1, 'o:c': 1 }, put: { 'f:a': JSON.stringify({ ...a, closed: 5 }) } }); assert.deepEqual([s.k, s.get, log.get(1).f.closed], [{ 'f:a': 6 }, {}, 5]); // a later change
  await state('IJV0008', { e: 'x', k: { g: 1, 'f:a': 6, 'o:a': 1, 'f:b': 1, 'o:b': 1, 'f:c': 1, 'o:c': 1 }, put: { 'f:a': null, 'o:a': null } }); assert.equal(log.get(1).f.closed, 5); await t.mock.timers.setTime(now + 18e4); await tick(env); assert.equal(db.get('IJV0008').k['f:b'][0], 1); // removed by the pilot: the logbook stays, no other flight takes its place
  rows = [pir(2, { pilot_id: 9 }), ...rows]; t.mock.timers.setTime(now + 36e4); await tick(env); const n = await state('IJV0300', { e: '', k: {}, put: {} }), m = await state('IJV0300', { e: n.e, k: {}, put: { 'f:z': fl('z'), 'o:z': plan('WADD') } }); assert.deepEqual([m.k, m.get['f:z'][0], JSON.parse(m.get['f:z'][1]).pirep.id, log.has(2)], [{ 'o:z': 1 }, 2, 2, true]); // the PIREP was there before the flight
  assert.equal((await get('IJV0300', 'log=1'))[0], 404); assert.equal((await get('IJV0300', ''))[0], 403); const own = await get('IJV0008', 'log=1'), staff = await get('IJV0001', 'log=1'); assert.deepEqual([own[1].hold[0].by, staff[1].hold[0].by, own[1].f.id], ['', 'Somebody', 'a']);
  const [, l] = await get('IJV0001', 'pilot=ijv0300'); assert.match(asked, /filter\[pilot_id\]=9&/); assert.deepEqual([l.rows[0].by, l.rows[0].from, l.rows[0].to, l.rows[0].reg, l.rows[0].kept, l.more], ['IJV0300', 'WADD', 'WIII', 'PK-GNR', true, false]); assert.deepEqual((await get('IJV0001', 'pilot=IJV9999'))[1].rows, []);
});
test('tells MCC and pilots which aircraft are out of service in vAMSYS', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 5, 9) }); let list = [['PK-BB1', false, null], ['PK-BB2', true, '[MX-AUTO] Inspection until 2027-01-06 (auto)'], ['PK-BB3', true, null], ['PK-BB4', true, 'x'], ['PK-BB4', false, null], ['PK-BB5', true, '[MCC] In hangar: APU (AML, x)']];
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => { u = String(u); return u.endsWith('/pilot/profile') ? Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }) : u.endsWith('/oauth/token') ? Response.json({ access_token: 'k', expires_in: 86400 }) : Response.json({ data: u.includes('/fleet?') ? [{ id: 9, code: 'A320', name: 'Heritage', max_pax: 180 }] : list.map(([registration, hide_in_phoenix, internal_remarks], i) => ({ id: 90 + i, registration, hide_in_phoenix, internal_remarks })) }); });
  const file = { e: 'x', n: 0, seq: {}, p: {}, va: { 'PK-BB5': { was: false } } }, env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', AML: { get: async () => file, put: async () => { }, late() { } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const ask = async (id, f = '') => (await worker.fetch(new Request('http://efb/api/aml', { method: 'POST', headers: { Authorization: 'Bearer fleetkey-' + id }, body: JSON.stringify({ e: 'x', n: 0, all: false, regs: [], put: [], f }) }), env)).json();
  await amlTick(env); const s = (await ask('IJV0001')).fleet; assert.deepEqual(s.l.map(a => [a.r, a.f + a.t, a.p, a.k, a.w, a.o]), [['PK-BB1', 'HeritageA320', 180, '', '', undefined], ['PK-BB2', 'HeritageA320', 180, 'mx', 'Inspection until 2027-01-06', undefined], ['PK-BB3', 'HeritageA320', 180, 'out', '', undefined], ['PK-BB4', 'HeritageA320', 180, '', '', undefined], ['PK-BB5', 'HeritageA320', 180, '', '', undefined], ['PK-BB4', 'HeritageA320', 180, 'out', '', 1]]);
  assert.equal((await ask('IJV0001', s.v)).fleet, undefined); assert.deepEqual((await ask('IJV0300')).fleet.l, [{ r: 'PK-BB2', k: 'mx' }, { r: 'PK-BB3', k: 'out' }]); // pilots: no remarks
  list = [['PK-BB1', true, null]]; t.mock.timers.setTime(Date.UTC(2027, 0, 5, 9, 11)); await amlTick(env); assert.deepEqual((await ask('IJV0001', s.v)).fleet.l.map(a => [a.r, a.k]), [['PK-BB1', 'out']]); // removed in vAMSYS
});
test('takes the right aircraft when a registration is used twice, and adds a missing one', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 9, 9) }); const sent = []; const V = { 11: [{ id: 101, registration: 'PK-CC1', name: 'Boeing 737-8U3(WL)', created_at: '2023-01-01' }, { id: 103, registration: 'PK-CC2', name: 'Boeing 737-8U3(WL)', created_at: '2023-01-01' }, { id: 104, registration: 'PK-CC2', name: 'Boeing 737-8U3(WL)', created_at: '2025-01-01' }], 12: [{ id: 102, registration: 'PK-CC1', name: 'Fokker F28', created_at: '2026-01-01', hide_in_phoenix: true }] };
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => {
    u = String(u); if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }); if (u.endsWith('/oauth/token')) return Response.json({ access_token: 'k', expires_in: 86400 });
    const f = u.match(/\/fleet\/(\d+)\/aircraft(?:\/(\d+))?/); if (o.method === 'POST' || o.method === 'PUT') { sent.push([o.method, +f[1], f[2] && +f[2], JSON.parse(o.body)]); if (o.method === 'POST') V[f[1]].push({ id: 105, ...JSON.parse(o.body), created_at: '2027-01-09' }); return Response.json({}, { status: o.method === 'POST' ? 201 : 200 }); }
    return Response.json({ data: f?.[2] ? V[f[1]].find(a => a.id === +f[2]) : f ? V[f[1]] : [{ id: 11, code: 'B738', name: 'Boeing 737-8U3' }, { id: 12, code: 'F28', name: 'Fokker F28' }] });
  });
  const occ = ['PK-CC1', 'PK-CC2', 'PK-CC3'].map(reg => ({ reg, type: 'B738', name: 'Boeing 737-8U3', sc: 12, sy: 150, selcal: 'DJ-MR', hex: '8A020E' })), file = { e: 'x', n: 1, seq: {}, va: {}, p: { a: [1, { id: 'a', reg: 'PK-CC1', st: 'shop', at: Date.now(), text: 'APU' }], b: [1, { id: 'b', reg: 'PK-CC2', st: 'shop', at: Date.now(), text: 'APU' }] } };
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', VAMSYS_WRITE: 'on', AIRCRAFT: { get: async () => occ }, AML: { get: async () => file, put: async () => { }, late() { } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  await amlTick(env); assert.deepEqual(sent.map(x => x.slice(0, 3)), [['PUT', 11, 101], ['PUT', 11, 104]]); sent.length = 0; // type of OCC first, then the newest
  const call = async (id, q, b) => { const r = await worker.fetch(new Request('http://efb/api/aircraft-state' + q, { method: b ? 'POST' : 'GET', headers: { Authorization: 'Bearer addkey-' + id }, body: b && JSON.stringify(b) }), env); return [r.status, await r.json()]; };
  const want = { name: 'Boeing 737-8U3(WL)', registration: 'PK-CC3', selcal: 'DJMR', hexcode: '8A020E', passengers: 162, hide_in_phoenix: false };
  assert.deepEqual(await call('IJV0001', '?add&reg=PK-CC3'), [200, { fleet: 'Boeing 737-8U3', ac: want, write: true }]); assert.equal((await call('IJV0300', '', { reg: 'PK-CC3', add: true }))[0], 403); assert.deepEqual(sent, []);
  assert.equal((await call('IJV0001', '', { reg: 'PK-CC3', add: true }))[0], 200); assert.deepEqual(sent, [['POST', 11, undefined, want]]); assert.deepEqual(await call('IJV0001', '', { reg: 'PK-CC3', add: true }), [404, { error: 'exists' }]); assert.equal((await call('IJV0001', '', { reg: 'PK-CC1', add: true }))[0], 404); assert.equal(sent.length, 1);
  const s = await (await worker.fetch(new Request('http://efb/api/aml', { method: 'POST', headers: { Authorization: 'Bearer addkey-IJV0001' }, body: JSON.stringify({ e: 'x', n: 0, all: false, regs: [], put: [], f: '' }) }), env)).json(); assert.deepEqual(s.fleet.l.map(a => [a.r, a.t, a.o, a.c]), [['PK-CC1', 'B738', undefined, '2023-01-01'], ['PK-CC2', 'B738', undefined, '2025-01-01'], ['PK-CC3', 'B738', undefined, undefined], ['PK-CC1', 'F28', 1, '2026-01-01'], ['PK-CC2', 'B738', 1, '2023-01-01']]);
});
test('never takes a part of the vAMSYS fleet for the whole', async t => {
  const { default: w, amlTick: tick } = await import('./worker.mjs?part'); let free, gate = new Promise(f => { free = f; }), n = 0;
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => { u = String(u); if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: 'IJV0001' } }); if (u.endsWith('/oauth/token')) return Response.json({ access_token: 'k', expires_in: 86400 });
    if (u.includes('/pireps')) return Response.json({ data: [], meta: { next_cursor: ++n < 9 ? 'x' : null } }); if (u.includes('/fleet/3/')) await gate; const f = u.match(/fleet\/(\d)\/aircraft/)?.[1]; return Response.json({ data: f ? [{ id: +f, registration: 'PK-DD' + f, name: 'x' }] : [1, 2, 3].map(id => ({ id, code: 'B738', name: 'B' })) }); });
  const file = { e: 'x', n: 0, seq: {}, p: {} }, env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', VAMSYS_WRITE: 'on', AIRCRAFT: { get: async () => [1, 2, 3].map(i => ({ reg: 'PK-DD' + i, type: 'B738' })) }, AML: { get: async () => file, put: async () => { }, late() { } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const get = async p => { const r = await w.fetch(new Request('http://efb/api/' + p, { headers: { Authorization: 'Bearer partkey-IJV0001' } }), env); return [r.status, await r.json()]; };
  const a = tick(env), b = get('positions'); await new Promise(f => setTimeout(f, 30)); assert.deepEqual(await get('aircraft-state?add&reg=PK-DD3'), [503, { error: 'loading' }]); // the third fleet is still being read
  free(); await Promise.all([a, b]); assert.deepEqual(await get('aircraft-state?add&reg=PK-DD3'), [404, { error: 'exists' }]);
});
test('sends the aircraft data of OCC to vAMSYS and keeps the other overrides', async t => {
  const { default: w } = await import('./worker.mjs?sb'); const put = []; let no = false; let so = { fuel: { atcfuel: '350' }, acdata: { oew: 43000, cat: 'M' }, dispatch: { climb: 'NORM', descent: null }, planformat: 'gia', paxwgt: null, altnsadv_tsfgfz: null, weight_unit: 'kg' };
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => { u = String(u); if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }); if (u.endsWith('/oauth/token')) return Response.json({ access_token: 'k', expires_in: 86400 });
    if (o.method === 'PUT') { if (no) return Response.json({ message: 'x', errors: { 'simbrief_overrides.dispatch.climb': ['Not valid.'] } }, { status: 422 }); const b = JSON.parse(o.body); put.push([u.split('/operations')[1], b]); so = structuredClone(b.simbrief_overrides); if (so.acdata?.oew) so.acdata.oew -= 0.1; return Response.json({}); } const a = { id: 5, registration: 'PK-EE1', name: 'x', selcal: 'AB-CD', simbrief_overrides: so }; return Response.json({ data: /aircraft\/5\?weight_unit=kg$/.test(u) ? a : u.includes('/aircraft') ? [a] : [{ id: 4, code: 'B738', name: 'B' }] }); });
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', VAMSYS_WRITE: 'on', AIRCRAFT: { get: async () => [{ reg: 'PK-EE1', type: 'B738', dow: 43880, mzfw: 61688, mtow: 79015, mlw: '', bias: 5.8, ci: 15, crz: 'CI', selcal: 'AB-CD', wake: 'M', pbn: 'PBN/A1D1', clb: '250/280/78', rmk: 'Test.\nFPL item 18: NAV/RNP2, SUR/RSP180, PER/D.' }] }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const call = async (id, q, b, e = env) => { const r = await w.fetch(new Request('http://efb/api/aircraft-state' + q, { method: b ? 'POST' : 'GET', headers: { Authorization: 'Bearer sbkey-' + id }, body: b && JSON.stringify(b) }), e); return [r.status, await r.json()]; };
  const now = { selcal: 'ABCD', oew: 43000, mzfw: null, mtow: null, cat: 'M', pbn: null, per: null, extrarmk: null, fuelfactor: null, cruisemode: null, cruisesub: null, climb: 'NORM', contpct: null, resvrule: null }, next = { selcal: 'ABCD', oew: 43880, mzfw: 61688, mtow: 79015, cat: 'M', pbn: 'A1D1', per: 'D', extrarmk: 'NAV/RNP2 SUR/RSP180', fuelfactor: '1.058', cruisemode: 'CI', cruisesub: '15', climb: '250/280/78', contpct: '0.05/15', resvrule: '30' }, send = { reg: 'PK-EE1', sb: true, now, next };
  assert.deepEqual(await call('IJV0001', '?sb&reg=PK-EE1'), [200, { now, next, write: true }]); assert.equal((await call('IJV0300', '', send))[0], 403); assert.equal((await call('IJV0001', '', send, { ...env, VAMSYS_WRITE: '' }))[0], 503); assert.equal((await call('IJV0001', '', { ...send, now: { ...now, oew: 1 } }))[0], 409); assert.deepEqual(put, []);
  no = true; { const [c, j] = await call('IJV0001', '', send); assert.deepEqual([c, j.why, j.sent.selcal], [422, '422, simbrief_overrides.dispatch.climb: Not valid.', 'ABCD']); } no = false;
  assert.deepEqual(await call('IJV0001', '', send), [200, { now: next, next, write: true }]);
  assert.deepEqual(put, [['/fleet/4/aircraft/5', { selcal: 'ABCD', simbrief_overrides: { fuel: { atcfuel: '350' }, acdata: { oew: 43880, cat: 'M', mzfw: 61688, mtow: 79015, pbn: 'A1D1', per: 'D', extrarmk: 'NAV/RNP2 SUR/RSP180' }, dispatch: { climb: '250/280/78', fuelfactor: '1.058', cruisemode: 'CI', cruisesub: '15', contpct: '0.05/15', resvrule: '30' }, planformat: 'gia' } }]]);
  so = { weight_unit: 'kg' }; assert.deepEqual(await call('IJV0001', '', { reg: 'PK-EE1', sb: true, now: { oew: null }, next: { oew: 43880 } }), [200, { now: { oew: 43880 }, next: { oew: 43880 }, write: true }]); assert.deepEqual(put.at(-1)[1], { simbrief_overrides: { acdata: { oew: 43880 } } }); assert.equal((await call('IJV0001', '', { reg: 'PK-EE1', sb: true, now: {}, next: {} }))[0], 400); // a part of the values
  so = { ...so, weight_unit: 'lbs' }; assert.deepEqual(await call('IJV0001', '?sb&reg=PK-EE1'), [404, { error: 'unit' }]);
});
test('sends the taxi times of the company to vAMSYS', async t => {
  const { default: w } = await import('./worker.mjs?taxi'), put = [], ap = [{ id: 1, icao: 'WIII', taxi_out_minutes: null }, { id: 2, icao: 'WADD', taxi_out_minutes: 22 }, { id: 3, icao: 'KLAX', taxi_out_minutes: 9 }];
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => { u = String(u); if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }); if (u.endsWith('/oauth/token')) return Response.json({ access_token: 'k', expires_in: 86400 });
    if (o.method === 'PUT') { const b = JSON.parse(o.body), i = +u.split('/').pop(); put.push([i, b]); Object.assign(ap.find(a => a.id === i), b); return Response.json({}); } return Response.json(u.includes('cursor') ? { data: ap.slice(1) } : { data: ap.slice(0, 1), meta: { next_cursor: 'x' } }); });
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', VAMSYS_WRITE: 'on', ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } }, call = async (id, b, e = env) => { const r = await w.fetch(new Request('http://efb/api/taxi', { method: b ? 'POST' : 'GET', headers: { Authorization: 'Bearer taxikey-' + id }, body: b && JSON.stringify(b) }), e); return [r.status, await r.json()]; };
  const now = { WIII: null, WADD: 22 }; assert.deepEqual((await call('IJV0001'))[1].l, { WIII: { id: 1, now: null, next: 29 }, WADD: { id: 2, now: 22, next: 22 } });
  assert.equal((await call('IJV0300', { now }))[0], 403); assert.equal((await call('IJV0001', { now }, { ...env, VAMSYS_WRITE: '' }))[0], 503); assert.equal((await call('IJV0001', { now: { ...now, WADD: 1 } }))[0], 409); assert.deepEqual(put, []);
  assert.equal((await call('IJV0001', { now }))[1].l.WIII.now, 29); assert.deepEqual(put, [[1, { taxi_out_minutes: 29 }]]);
});
test('keeps the parking stands of each day for OCC', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 26, 9) }); const db = new Map(), day = (d, l) => l.map(([f, o, s]) => `<tr valign="top"><td>${[d, f, o, '', '', '', s, '', '', '', ''].join('</td><td>')}</td></tr>`).join(''); let page = '', reads = 0;
  t.mock.method(globalThis, 'fetch', async (u, o) => {
    if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } });
    assert.ok(u.includes('gapura')); reads++; return new Response(`TOTAL : 3 FLT NBR ${page}`);
  });
  const env = { STANDS: { get: async k => JSON.parse(db.get(k) ?? 'null'), put: async (k, v) => db.set(k, v) }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const ask = async (id, path, e = env) => { const r = await worker.fetch(new Request('http://efb/api/' + path, { headers: { Authorization: 'Bearer standlog-' + id } }), e); return { ...await r.json(), code: r.status }; };
  assert.deepEqual((await ask('IJV0001', 'stands')).rows, []); assert.equal((await ask('IJV0300', 'stands')).code, 403); assert.equal((await ask('IJV0001', 'stands?day=x')).code, 400);
  page = day('25-12-2026', [['GA420', 'DPS', 'G41']]) + day('26-12-2026', [['GA420', 'DPS', 'G43']]); assert.equal((await ask('IJV0300', 'stand?dir=departure&ap=SUB&flt=420&via=DPS')).stand, 'G43');
  t.mock.timers.setTime(Date.UTC(2026, 11, 27, 9)); page = day('26-12-2026', [['GA420', 'DPS', 'G44'], ['GA42', 'UPG', '7']]) + day('27-12-2026', [['GA420', 'DPS', 'G45']]); await ask('IJV0300', 'stand?dir=departure&ap=SUB&flt=420&via=DPS'); assert.equal(reads, 2);
  const a = await ask('IJV0001', 'stands'); assert.deepEqual([a.aps.length, a.days, a.n], [33, ['2026-12-27', '2026-12-26', '2026-12-25'], 4]);
  assert.deepEqual((await ask('IJV0001', 'stands?flt=0420&day=2026-12-26&ap=SUB')).rows, [['2026-12-26', 'SUB', 'departure', '420', 'DPS', 'G44']]); assert.equal((await ask('IJV0001', 'stands?ap=CGK&day=2026-12-25')).n, 0); assert.equal(reads, 2);
  assert.deepEqual([(await ask('IJV0001', 'stands?day=last&dir=departure')).rows.length, (await ask('IJV0001', 'stands?dir=arrival')).n, (await ask('IJV0001', 'stands?ap=SOQ')).none, reads], [1, 0, true, 2]);
  const c = await ask('IJV0001', 'stands?ap=MDC&day=last'); assert.deepEqual([c.day, c.n, reads], ['2026-12-27', 1, 4]); await ask('IJV0001', 'stands?ap=MDC'); assert.equal(reads, 4); // staff choose a station: departures and arrivals, once a day
  page = day('27-12-2026', [['IP420', 'DPS', 'G61'], ['GA9', 'DPS', '1']]); assert.equal((await ask('IJV0300', 'stand?dir=departure&ap=SUB&flt=420&via=DPS&al=ip')).stand, 'G61'); assert.equal((await ask('IJV0300', 'stand?dir=departure&ap=SUB&flt=420&via=DPS')).stand, 'G45'); // Pelita Air has its own lists
  const p = await ask('IJV0001', 'stands?al=ip'); assert.deepEqual([p.aps.length, p.rows, reads], [15, [['2026-12-27', 'SUB', 'departure', '420', 'DPS', 'G61']], 5]); assert.equal((await ask('IJV0001', 'stands')).rows.some(r => r[5] === 'G61'), false);
});
// position reports every 4 s of a straight approach to runway 07: rate(h) = sink rate in ft/min at height h, gs(h) = ground speed
const approach = (on, rate = () => 700, gs = () => 140, off = () => 0) => {
  const l = [], at = (t, a, d, v, ph, y = 0) => l.push({ created_at: new Date(on + t * 1000).toISOString(), altitude: Math.round(a + 34), phase: ph, groundspeed: v, latitude: -6.1 + (d * Math.cos(1.2217) + y) / 111195, longitude: 106.6 + d * Math.sin(1.2217) / 111195 / Math.cos(6.1 * Math.PI / 180) });
  for (let t = 0, h = 0, d = 0; h < 2400; t -= 4) { at(t, h, d, gs(h), t ? 8 : 9, off(h)); h += rate(h) / 15; d -= gs(h) * .51444 * 4; } for (let i = 1; i < 6; i++) at(i * 4, 0, i * 200, 100 - i * 15, 9); return l;
};
test('judges an approach from the position reports', async () => {
  const { safApproach: ap, safFind: find } = await import('./worker.mjs'), on = Date.UTC(2026, 11, 20, 9), s = (...a) => { const r = ap(approach(on, ...a)); return [r.s, r.c[0].bad, r.c[1].bad]; };
  assert.deepEqual(s(), ['ok', [], []]); assert.deepEqual(s(h => h > 550 ? 1300 : 700), ['vmc', ['sink'], []]); assert.equal(s(h => h > 150 ? 1400 : 700)[0], 'un'); assert.deepEqual(s(() => 700, h => 140 + h / 12)[2], ['spd']); assert.deepEqual(s(() => 700, () => 140, h => h > 200 ? h : 0)[2], ['trk']);
  const f = m => [{ time: new Date(on - m * 1000).toISOString(), position: 30 }]; assert.deepEqual(ap(approach(on), { pirep_data: { flaps: f(20) } }).c.map(c => c.bad), [['cfg'], ['cfg']]); assert.deepEqual(ap(approach(on), { pirep_data: {}, log: [{ time: new Date(on - 6e4).toISOString(), message: 'Flaps 30' }] }).s, 'vmc'); assert.equal(ap(approach(on), { pirep_data: { flaps: f(300) } }).s, 'ok');
  const rep = (v, gear = 'down', vs = -700) => ({ pirep_data: { landing_report: [1000, 501, 299, 100, 50, 10].map((h, i) => ({ [h]: { altitude: String(h), airspeed: String(v[i] ?? 140), vertical_speed: String(vs), gear: i ? 'down' : gear } })) } }); assert.deepEqual([ap([], rep([])).s, ap([], rep([165])).s, ap([], rep([140, 170])).s, ap([], rep([], 'up')).s, ap([], rep([], 'down', -1300)).s, ap([], rep([], 'down', -1050)).s], ['ok', 'vmc', 'un', 'vmc', 'un', 'ok']); assert.deepEqual(ap(approach(on, () => 850, h => 140 + h / 30), rep([155, 145])).c.map(c => [c.ias, c.bad]), [[15, []], [5, []]]); // the airspeed counts, not the ground speed
  assert.deepEqual(ap(approach(on), { pirep_data: { flap_changes: [{ time: new Date(on - 2e4).toISOString().replace('T', ' ').replace('Z', '170'), human: '30' }] } }).s, 'un'); // UTC, on every computer
  assert.equal(ap([]), null); assert.equal(ap(approach(on).filter((x, i) => i % 8 === 0)).s, 'na'); // too few reports: not judged
  const k = (d, a, p) => find(d, a, p).fi.map(x => x.k + x.n); assert.deepEqual(k({ landing_g: 1.79, pirep_data: { touchdowns: [{ distance_from_start_ft: 1500, lda: 9000, runway: 'RW07' }], scores: [{ name: 'Beacon off with engines running', points: -10 }, { name: 'Tail strike', points: -1 }, { name: 'Good', points: 5 }, { name: 'Exceeded 250kts below 10,000ft', points: -10 }], bonus_scores: [{ name: 'TDZ: Landed beyond TDZ', points: -200 }] } }), ['sc:Beacon off with engines running1', 'sc:Tail strike2']);
  assert.deepEqual(k({ landing_g: 1.8, log: [{ message: 'Unlimited fuel is OFF' }, { message: 'Unlimited fuel is ON' }], pirep_data: { landings: [{ fuel: 4000, fuel_unit: 'lb' }], touchdowns: [{ distance_from_start_ft: 3000, lda: 4000, runway: 'RW25R' }] } }, { s: 'un' }, { f: { res: 1900 } }), ['unst2', 'hard2', 'long1', 'fuel2', 'unl2']); assert.deepEqual(k({ pirep_data: { touchdowns: [{ distance_from_start_ft: -50, lda: 9000 }] } }), ['short2']); assert.deepEqual(k({}), []); assert.deepEqual([['B738', 2.09], ['B738', 2.1], ['A333', 1.8], ['B38M', 1.8]].map(([ty, g]) => find({ landing_g: g }, null, null, ty).fi.length), [0, 1, 1, 1]);
});
test('keeps a safety record of every PIREP for staff', async t => {
  const { default: w, amlTick: tick } = await import('./worker.mjs?safety'), now = Date.UTC(2026, 11, 27, 9), iso = m => new Date(now + m * 6e4).toISOString(); t.mock.timers.enable({ apis: ['Date'], now });
  const pir = (id, m, x) => ({ id, pilot_id: 8, aircraft_id: 1, departure_airport_id: 5, arrival_airport_id: 6, callsign: 'GIA415', status: 'accepted', off_blocks_time: iso(m - 120), landing_time: iso(m - 10), on_blocks_time: iso(m - 5), created_at: iso(m), landing_rate: -150, landing_g: 1.2, points: 100, ...x }), first = [pir(9, -5), pir(8, -60, { landing_g: 2.2 }), pir(7, -90, { type: 'claim' })], second = [pir(6, -9000), pir(5, -600000)]; let fail = true, bad = ''; const asked = [];
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => {
    const p = String(u).replace(/^https:\/\/vamsys\.io(\/api\/v3\/operations)?/, ''); asked.push(p); if (p === '/oauth/token') return Response.json({ access_token: 'k', expires_in: 86400 }); if (p.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } });
    const one = /^\/pireps\/(\d+)(\/.*)?$/.exec(p); if (one) { if (one[1] === '6' && fail) return new Response('', { status: 429 }); if (one[1] === bad) return new Response('', { status: 500 }); const r = [...first, ...second].find(x => x.id === +one[1]); return Response.json({ data: one[2] ? approach(Date.parse(r.landing_time)) : { ...r, pirep_data: { scores: [{ name: 'Smooth', points: 5 }], touchdowns: [{ runway: 'RW07', distance_from_start_ft: 1200, lda: 10000 }] }, log: [{ message: 'x' }] } }); }
    if (p.startsWith('/pireps')) return Response.json(p.includes('cursor') ? { data: second } : { data: first, meta: { next_cursor: 'c2' } });
    return Response.json({ data: p.startsWith('/pilots') ? [{ id: 8, username: 'IJV0008', name: 'A' }] : p === '/airports/5' ? { icao: 'WADD' } : p.startsWith('/airports') ? { icao: 'WIII' } : p.startsWith('/fleet?') ? [{ id: 7, code: 'B738' }] : [{ id: 1, registration: 'PK-GNR' }] });
  });
  let file = null, held = false; const file2 = { e: 'x', n: 0, seq: {}, p: {} }, env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', AML: { get: async () => file2, put: async () => { }, late() { } }, SAFETY: { get: async () => { assert.ok(!held); held = true; return file; }, put: async (d, save) => { held = false; file = d; } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const wait = () => new Promise(f => setTimeout(f, 60)), ask = async (id, q = '', body) => { const r = await w.fetch(new Request('http://efb/api/safety' + q, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer safekey-' + id }, body: body && JSON.stringify(body) }), env); return [r.status, await r.json()]; };
  await tick(env); await wait(); assert.deepEqual([Object.keys(file.r), file.r[9].e, file.r[8].e], [['8', '9'], 1, undefined]); const [, a] = await ask('IJV0001'), a8 = a.rows.find(r => r.id === 8); assert.deepEqual([a.q, a.left, a.end, a.err, a8.ap, a8.fi[0].k, a8.from, a8.reg, a8.name, a8.d, a8.l], ['2026-4', 1, true, 'status 429', 'ok', 'hard', 'WADD', 'PK-GNR', 'A', 366, 3414]); // 9 is new and is read again after 15 min, 7 a claim, 5 from before the start, 6 comes later
  fail = false; first[1].status = 'rejected'; t.mock.timers.setTime(now + 12e5); await tick(env); await wait(); assert.deepEqual([Object.keys(file.r), file.r[8].st, file.r[9].e], [['6', '8', '9'], 'rejected', undefined]); assert.equal(asked.filter(p => p === '/pireps/9').length, 2); const n = asked.length; t.mock.timers.setTime(now + 14e5); await tick(env); await wait(); assert.equal(asked.slice(n).filter(p => /^\/pireps\/\d/.test(p)).length, 0); // nothing is read a third time
  assert.equal((await ask('IJV0008'))[0], 403); assert.equal((await ask('IJV0008', '', { id: 8, k: 'hard', note: 'x' }))[0], 403); assert.equal((await ask('IJV0001', '', { id: 8, k: 'other', note: 'x' }))[0], 404);
  assert.equal((await ask('IJV0001', '', { id: 8, k: 'hard', note: ' Simulator  fault ' }))[1].w.hard.note, 'Simulator fault'); file.r[8].fi.push({ k: 'sc:Speed above 250 knots below FL100', n: 2, t: '' }); (file.r[8].ev ??= []).push(['s10', 3, 320]); const one = (await ask('IJV0001', '?id=8'))[1], row = (await ask('IJV0001'))[1].rows.find(r => r.id === 8); assert.deepEqual([one.fi.map(f => f.k), row.fi.map(f => f.k), one.ev.concat(row.ev).filter(e => e[0] === 's10')], [['hard'], ['hard'], []]); assert.deepEqual([one.w.hard.by, one.ap.s, one.sc, one.name], ['IJV0001', 'ok', [['Smooth', 5]], 'A']); assert.deepEqual((await ask('IJV0001'))[1].rows.map(r => r.w), [[], ['hard'], []]); await ask('IJV0001', '', { id: 8, k: 'hard' }); assert.deepEqual(file.w, {}); const old = file.r[8], was = [old.g, old.ev]; old.g = 1.9; old.ev = [['ga', 0, 1], ['hgs', 3, 1.9]]; for (const x of [(await ask('IJV0001', '?id=8'))[1], (await ask('IJV0001'))[1].rows.find(r => r.id === 8)]) assert.deepEqual([x.fi, x.ev], [[], [['ga', 0, 1], ['hgs', 1, 1.9]]]); [old.g, old.ev] = was; // a 737-800 record from before the limit of 2.1 G
  assert.deepEqual([(await ask('IJV0001', '?raw=8'))[1].log.length, (await ask('IJV0001', '?raw=x'))[0], (await ask('IJV0001', '?id=99'))[0], (await ask('IJV0001', '?q=2026-3'))[1].rows.length], [1, 400, 404, 0]);
  first.unshift(pir(12, 20), pir(11, 21), pir(10, 22)); bad = '12'; t.mock.timers.setTime(now + 26e5); await tick(env); await wait(); assert.deepEqual([[10, 11, 12].map(i => !!file.r[i]), (await ask('IJV0001'))[1].err], [[true, true, false], 'status 500']); // one PIREP that fails does not hold up the others
  bad = ''; t.mock.timers.setTime(now + 28e5); await tick(env); await wait(); assert.ok(file.r[12]);
});

test('gives the FOQA records of a quarter, of 6 and of 12 months', async t => {
  const { default: w } = await import('./worker.mjs?periods'); t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 27) });
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => String(u).endsWith('/pilot/profile') ? Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }) : String(u).endsWith('/oauth/token') ? Response.json({ access_token: 'k', expires_in: 86400 }) : Response.json({ data: [] }));
  const rec = (id, by, y, m, d) => ({ id, by, in: Date.UTC(y, m, d), ap: { s: 'na' }, fi: [], ev: [] }), r = Object.fromEntries([rec(1, 'IJV0008', 2026, 11, 1), rec(2, 'IJV0008', 2026, 7, 1), rec(3, 'IJV0009', 2026, 1, 1), rec(4, 'IJV0008', 2025, 11, 2)].map(x => [x.id, x]));
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', SAFETY: { get: async () => ({ r, w: {} }), put: async () => { } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } }, ask = async q => (await w.fetch(new Request('http://efb/api/safety' + q, { headers: { Authorization: 'Bearer perkey-IJV0001' } }), env)).json(), ids = async q => (await ask(q)).rows.map(x => x.id);
  assert.deepEqual([await ids('?q=2026-4'), await ids('?q=2026-1'), await ids('?q=6m'), await ids('?q=12m'), await ids('?q=12m&pilot=IJV0008')], [[1], [3], [1, 2], [1, 2, 3], [1, 2]]);
  assert.deepEqual((await ask('')).qs, ['2026-4', '2026-3', '2026-1']); // December 2025 alone is no quarter
});

test('keeps the company routes for staff only', async t => {
  const { default: w } = await import('./worker.mjs?routes'); t.mock.method(globalThis, 'fetch', async (u, o = {}) => Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }));
  let file = null; const env = { ROUTES: { get: async () => file, put: async d => { file = d; } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } }, ask = async (id, body) => { const r = await w.fetch(new Request('http://efb/api/routes', { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer rtekey-' + id }, body: body && JSON.stringify(body) }), env); return [r.status, await r.json()]; };
  const d = { made: '2026-12-27', ofps: 1, routes: [{ from: 'WIII', to: 'WADD', route: 'CA T3 MOVMO' }], alternates: [], enroute: [], taxi: [], rom: [], romEnroute: ['VCBI', '<b>'], other: 1 };
  assert.deepEqual([(await ask('IJV0008'))[0], (await ask('IJV0008', d))[0], (await ask('IJV0001', { ...d, routes: [{ from: 'x' }] }))[0], (await ask('IJV0001'))[1], file], [403, 403, 400, {}, null]);
  assert.equal((await ask('IJV0001', d))[0], 200); const [, r] = await ask('IJV0001'); assert.deepEqual([r.routes.length, r.by, r.romEnroute, r.other], [1, 'IJV0001', ['VCBI'], undefined]);
});

test('leaves the speed below 10,000 ft out of the findings', async () => {
  const { spd10 } = await import('./worker.mjs');
  for (const n of ['Exceeded 250kts below 10,000ft', 'Speed above 250 knots below FL100', 'Overspeed below 10000 feet', 'Below 10,000 ft: speed limit exceeded', '250 KIAS exceeded']) assert.ok(spd10(n), n);
  for (const n of ['Overspeed', 'Flap overspeed', 'VMO/MMO exceeded', 'Landing lights off below 10,000ft', 'Taxi speed above 30 kts', 'Overweight landing']) assert.ok(!spd10(n), n);
});

test('finds the FOQA events in three levels', async () => {
  const { safEvt } = await import('./worker.mjs'), t0 = Date.UTC(2026, 11, 26, 5), z = s => new Date(t0 + s * 1000).toISOString().replace('T', ' ').replace('Z', '123');
  const fly = (alt, gs = () => 200) => Array.from({ length: 451 }, (_, i) => ({ created_at: new Date(t0 + (i - 10) * 4000).toISOString(), altitude: 50 + (i < 10 ? 0 : alt((i - 10) * 4)), groundspeed: i < 10 ? 15 : gs((i - 10) * 4), latitude: 0, longitude: i / 100, phase: i < 10 ? 3 : i < 450 ? 6 : 9 }));
  const alt = s => Math.max(0, Math.min(s * 40, 9000, (1760 - s) * 12)), d = (x = {}) => ({ landing_g: 1.2, pirep_data: { liftoff: [{ time: z(0), max_pitch: 7, roll: 1 }], gear_changes: [{ time: z(3), change: 'raised' }, { time: z(1560), change: 'lowered' }], flaps_air: [{ time: z(40) }, { time: z(1600) }], touchdowns: [{ time: z(1760), pitch: '4', roll: '1' }], ...x } }), f = { d: 450, l: 3600 }, ev = (p, x, g = f) => safEvt(p, d(x), null, g).map(e => e.slice(0, 2).join(' '));
  assert.deepEqual(ev(fly(alt)), []);
  assert.deepEqual(ev(fly(alt), { liftoff: [{ time: z(0), max_pitch: 10.4, roll: 8 }], gear_changes: [{ time: z(20), change: 'raised' }, { time: z(1670), change: 'lowered' }], flaps_air: [{ time: z(8) }, { time: z(1722) }] }), ['top 2', 'tob 3', 'gup 2', 'fup 3', 'gdn 2', 'fdn 3']);
  assert.deepEqual(ev(fly(alt, () => 300)), []); assert.deepEqual(ev(fly(s => s < 1500 ? alt(s) : Math.max(0, (1650 - s) * 40))).filter(k => /rod/.test(k)), ['rod 3']);
  assert.deepEqual(ev(fly(s => s < 1000 || s > 1300 ? alt(s) : 9000 - 30 * Math.min(s - 1000, 1300 - s))), []); // a dip far above the ground is no go-around
  assert.deepEqual(ev(fly(s => s < 900 || s > 1300 ? alt(s) : Math.max(800, 9000 - 60 * Math.min(s - 900, 1300 - s)))).filter(k => /ga/.test(k)), ['ga 0']);
  assert.deepEqual([ev([], {}, { d: 1300, l: 3600 }), ev([], {}, { d: -20, l: 3600 }), ev([], { touchdowns: [{ time: z(0) }, { time: z(3) }] })], [['dep 3'], ['sho 3'], ['bnc 1']]);
  assert.deepEqual(safEvt([], { landing_g: 1.9 }, { s: 'un', c: [null, { ang: 4.7, bad: ['sink', 'ang'] }] }, {}).map(e => e.join(' ')), ['uns 3 2', 'stp 3 4.7', 'hgs 3 1.9']); assert.deepEqual([1.79, 1.8, 1.95, 2.1].map(g => safEvt([], { landing_g: g }, null, {}, 'B738').map(e => e[1])), [[], [1], [2], [3]]);
});
test('gives the enroute alternates of a route to the pilots, and 180 minutes ETOPS to the wide-body aircraft', async t => {
  const { default: w } = await import('./worker.mjs?enroute'); t.mock.method(globalThis, 'fetch', async (u, o = {}) => { u = String(u); if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] || '' } }); if (u.endsWith('/oauth/token')) return Response.json({ access_token: 'k', expires_in: 86400 });
    return Response.json({ data: /aircraft\/\d/.test(u) ? { id: 5, registration: 'PK-EE2', simbrief_overrides: {} } : /aircraft/.test(u) ? [{ id: 5, registration: 'PK-EE2', name: 'x' }] : [{ id: 4, code: 'A339', name: 'A339' }] }); });
  const e = (from, to, last, ...altn) => ({ from, to, type: 'B77W', altn, last, ofps: 3, notRom: [] }), env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', ROUTES: { get: async () => ({ routes: [{ route: 'secret' }, { from: 'WIII', to: 'OEJN', type: 'B77W', route: 'A B1 C', tracks: ['003', '001'], flights: ['secret'] }], enroute: [e('WIII', 'OEJN', '2025-01-01', 'WIII', 'VCBI'), e('WIII', 'OEJN', '2026-01-01', 'WIII', 'VOMM', 'OEJN'), e('RJTT', 'WIII', '2026-01-01', 'RJTT', 'ROAH', 'WIII')] }) }, AIRCRAFT: { get: async () => [{ reg: 'PK-EE2', type: 'A339' }] }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const ask = async (id, q) => { const r = await w.fetch(new Request('http://efb/api/' + q, { headers: id ? { Authorization: 'Bearer enroutekey-' + id } : {} }), env); return [r.status, await r.json().catch(() => null)]; };
  assert.deepEqual((await ask('IJV0300', 'enroute?from=WIII&to=OEJN'))[1], { sets: [{ type: 'B77W', altn: ['WIII', 'VOMM', 'OEJN'], last: '2026-01-01', notRom: [] }, { type: 'B77W', altn: ['WIII', 'VCBI'], last: '2025-01-01', notRom: [] }], tracks: [{ type: 'B77W', route: 'A B1 C', nbr: '003' }] });
  assert.deepEqual((await ask('IJV0300', 'enroute?from=WIII&to=RJTT'))[1].sets.map(s => s.altn), [['WIII', 'ROAH', 'RJTT']]); assert.deepEqual((await ask('IJV0300', 'enroute?from=WIII&to=VTBS'))[1], { sets: [], tracks: [] });
  assert.deepEqual([(await ask('', 'enroute?from=WIII&to=OEJN'))[0], (await ask('IJV0300', 'enroute?from=WIII&to=x'))[0], (await ask('IJV0300', 'routes'))[0]], [403, 400, 403]);
  assert.equal((await ask('IJV0001', 'aircraft-state?sb&reg=PK-EE2'))[1].next.etopsruleselector, '180');
});
test('gives the flights that can be booked, and the dispatch data of one flight, to signed-in pilots', async t => {
  const { default: w } = await import('./worker.mjs?schedule'), r = (id, cs, x = {}) => ({ id, callsign: cs, departure_id: 1, arrival_id: 2, departure_time: '03:00:00', arrival_time: null, flight_length: '01:50:00', fleet_ids: [7], service_days: null, hidden: false, ...x }); let reads = 0;
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => {
    u = String(u); if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] || '' } }); if (u.endsWith('/oauth/token')) return Response.json({ access_token: 'k', expires_in: 9999 });
    if (u.includes('/operations/routes')) { reads++; return u.includes('cursor') ? Response.json({ data: [r(5, 'GIA88', { service_days: ['monday', 'saturday'], start_date: '2026-10-25' })], meta: {} }) : Response.json({ data: [r(1, 'GIA410'), r(2, 'QTV1'), r(3, 'GIA1', { hidden: true }), r(4, 'GIA2', { fleet_ids: [9] })], meta: { next_cursor: 'c' } }); }
    if (u.includes('/operations/airports')) return Response.json({ data: [{ id: 1, icao: 'WIII' }, { id: 2, icao: 'WADD' }], meta: {} });
    if (/fleet\/7\/aircraft/.test(u)) return Response.json({ data: [['PK-SA1'], ['PK-SA2', true], ['PK-SA3'], ['PK-SA4']].map(([registration, h], i) => ({ id: i + 1, registration, hide_in_phoenix: !!h })), meta: {} });
    return Response.json({ data: /\/fleet\?/.test(u) ? [{ id: 7, code: 'B738', name: 'Garuda 737' }] : [], meta: {} });
  });
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', AML: { get: async () => ({ p: { a: [1, { id: 'a', reg: 'PK-SA3', st: 'shop' }], b: [2, { id: 'b', reg: 'PK-SA1', st: 'hil' }] } }) }, AIRCRAFT: { get: async () => [{ reg: 'PK-SA4', type: 'B738', status: 'Maintenance' }, { reg: 'PK-SA1', type: 'B738', status: 'Active', dow: 43000, mzfw: 62000, bias: -1.5, crz: 'CI', sc: 12, sy: 150, eq: 'SD', rmk: 'private' }] },
    ROUTES: { get: async () => ({ load: [{ from: 'WIII', to: 'WADD', type: 'B738', n: 4, lf: [.7, .9], cgo: [500, 2000] }, { from: '', to: '', type: 'B738', n: 40, lf: [.2, 1], cgo: [0, 5000] }], routes: [{ from: 'WIII', to: 'WADD', type: 'B738', route: 'OLD', fl: ['F350'], last: '2026-02-01' }, { from: 'WIII', to: 'WADD', type: 'B738', route: 'CA T3 MOVMO', fl: ['F310', 'F330'], last: '2026-12-01' }, { from: 'WIII', to: 'WADD', type: 'A333', route: 'WIDE', fl: ['F370'], last: '2026-12-20' }], alternates: [{ to: 'WADD', altn: 'WARR', types: { B738: 2 }, nm: 288, last: '2026-12-01' }], rom: [{ to: 'WADD', altn: 'WADL', types: ['B738'], nm: 72 }, { to: 'WADD', altn: 'WARR', types: ['B738'], nm: 290 }, { to: 'WADD', altn: 'WSSS', types: ['B77W'], nm: 900 }] }) }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const ask = async (id, q) => { const x = await w.fetch(new Request('http://efb/api/' + q, { headers: id ? { Authorization: 'Bearer schedulekey-' + id } : {} }), env); return [x.status, await x.json().catch(() => null)]; };
  const [s, d] = await ask('IJV0300', 'schedule'); assert.deepEqual([s, d.r.map(x => [x.cs, x.from, x.to, x.dep, x.len, x.days]), d.ac.map(a => a.reg), d.ap], [200, [['GIA410', 'WIII', 'WADD', '03:00', 110, ''], ['GIA88', 'WIII', 'WADD', '03:00', 110, '16']], ['PK-SA1'], { WIII: 1, WADD: 2 }]);
  await ask('IJV0300', 'schedule'); await ask('IJV0300', 'schedule?new'); assert.equal(reads, 2); const T = Date.now(); t.mock.method(Date, 'now', () => T + 7e4); await ask('IJV0300', 'schedule'); assert.equal(reads, 2); assert.equal((await ask('IJV0300', 'schedule?new'))[1].at, T + 7e4); assert.equal(reads, 4); const [, g] = await ask('IJV0300', 'dispatch?from=WIII&to=WADD&type=B738&reg=PK-SA1');
  assert.deepEqual([g.route.r, g.altn, g.sb.fuelfactor, g.sb.civalue, g.sb.etops, JSON.parse(g.sb.acdata)], ['CA T3 MOVMO', [{ i: 'WADL', nm: 72 }, { i: 'WARR', nm: 288, ofp: '2026-12-01' }], 'M02', 13, 0, { oew: 94.799, mzfw: 136.687, maxpax: 162, paxwgt: 185 }]); assert.deepEqual(g.fl, [350, 310, 330]); assert.ok(!JSON.stringify(g).includes('private')); assert.deepEqual(g.load, { seats: 162, lf: [.7, .9], cgo: [500, 2000], n: 4, q: { lf: [.25, .56, .73, .86, .96, 1, 1], cgo: [100, 300, 750, 1500, 3000, 4000, 4500] }, max: 19000, dow: 43000, mtow: 0, kg: 84 });
  assert.deepEqual([(await ask('IJV0300', 'dispatch?from=WIII&to=OEJN&type=B77W&reg=PK-GIA'))[1].sb.etopsrule, (await ask('', 'schedule'))[0], (await ask('', 'dispatch?from=WIII&to=WADD&type=B738&reg=PK-SA1'))[0], (await ask('IJV0300', 'dispatch?from=x'))[0]], [180, 403, 403, 400]);
});
test('offers Pelita flights apart from Garuda flights with the same number, with the A320 data', async t => {
  const { default: w } = await import('./worker.mjs?pelita'), r = (id, cs, x = {}) => ({ id, callsign: cs, departure_id: 1, arrival_id: 2, departure_time: '03:00:00', arrival_time: null, flight_length: '01:50:00', fleet_ids: [7], service_days: null, hidden: false, ...x });
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => {
    u = String(u); if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] || '' } }); if (u.endsWith('/oauth/token')) return Response.json({ access_token: 'k', expires_in: 9999 });
    if (u.includes('/operations/routes')) return Response.json({ data: [r(1, 'PAS102'), r(2, '', { flight_number: 'IP202' }), r(3, 'GIA102', { fleet_ids: [7] }), r(4, 'CTV102')], meta: {} });
    if (u.includes('/operations/airports')) return Response.json({ data: [{ id: 1, icao: 'WIII' }, { id: 2, icao: 'WADD' }], meta: {} });
    if (/fleet\/7\/aircraft/.test(u)) return Response.json({ data: [{ id: 1, registration: 'PK-PWP', hide_in_phoenix: false }], meta: {} });
    return Response.json({ data: /\/fleet\?/.test(u) ? [{ id: 7, code: 'A320', name: 'Pelita A320' }] : [], meta: {} });
  });
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', AML: { get: async () => ({ p: {} }) }, AIRCRAFT: { get: async () => [{ reg: 'PK-PWP', airline: 'PAS', type: 'A320', status: 'Active', dow: 42654, mzfw: 62500, mtow: 77000, mlw: 66000, bias: 4.4, crz: 'CI', sy: 180 }] }, ROUTES: { get: async () => ({ load: [], alternates: [], rom: [], taxi: [], enroute: [], routes: [{ from: 'WIII', to: 'WADD', type: 'B738', route: 'OTHER', fl: ['F330'], last: '2027-01-02' }, { from: 'WIII', to: 'WADD', type: 'A320', route: 'CA T3 MOVMO', fl: ['F350'], last: '2027-01-01' }] }) }, ASSETS: { fetch: async () => new Response("const STAFF = [];") } };
  const ask = async q => { const x = await w.fetch(new Request('http://efb/api/' + q, { headers: { Authorization: 'Bearer schedulekey-IJV0301' } }), env); return [x.status, await x.json().catch(() => null)]; };
  const [s, d] = await ask('schedule'); assert.equal(s, 200, JSON.stringify(d)); assert.deepEqual([s, d.r.map(x => x.cs)], [200, ['PAS102', 'PAS202', 'GIA102']]);
  const [, g] = await ask('dispatch?from=WIII&to=WADD&type=A320&reg=PK-PWP'), ac = JSON.parse(g.sb.acdata); assert.deepEqual([g.route.r, g.sb.contpct, g.sb.fuelfactor, ac.paxwgt, ac.maxpax, g.load.seats, g.load.kg], ['CA T3 MOVMO', '0.05/5', 'P04', 170, 180, 180, 77]);
});
test('draws the OFP, load sheet and AML page of vPAS without Garuda pages', async () => {
  const { readFileSync } = await import('node:fs'), rd = f => readFileSync(new URL('./gia/' + f, import.meta.url), 'utf8'), ix = rd('index.html'), at = f => ix.indexOf('js/' + f + '?');
  assert.ok(at('pas.js') > 0 && at('pas.js') < at('core.js')); const a = new Function(rd('js/amldb.js') + ';const CHAPTERS = {}, esc = String;return amlSlip')(); // without a browser
  const h = a({ type: 'A320', reg: 'PK-PWP', cs: 'PAS102', dep: 'CGK', arr: 'DPS', t: {}, src: 'pilot', by: 'Sample', id: 'x', text: '', at: 1.8e12 }); assert.match(h, /IP102/); assert.match(h, /AIRCRAFT MAINTENANCE LOG/); assert.doesNotMatch(h, /vGIA/);
});
test('chooses the alternate by the forecast', async () => {
  const { createRequire } = await import('node:module'), { readFileSync } = await import('node:fs'), m = { exports: {} }; new Function('module', 'require', readFileSync(new URL('./gia/js/altn.js', import.meta.url), 'utf8'))(m, createRequire(import.meta.url));
  const { alLook, alPick } = m.exports, ils = { runways: [{ hdg: 70, ils: ['07'] }] }, eta = Date.UTC(2026, 11, 27, 18), k = (s, altn) => alLook(ils, s && 'TAF WIII 271100Z 2712/2818 ' + s, eta, altn).k;
  assert.deepEqual(['27010KT 9999 FEW020', 'VRB05KT 2000 NSC BECMG 2717/2719 0500 BR', 'VRB05KT 9999 NSC PROB30 2716/2720 0500 FG', 'VRB05KT 9999 NSC PROB40 2716/2720 0500 FG', 'VRB05KT 9999 NSC TEMPO 2716/2720 0700 TSRA', 'VRB05KT 1300 BR', '34040KT 9999 NSC', ''].map(s => k(s)), ['ok', 'low', 'ok', 'low', 'ok', 'near', 'low', 'none']);
  assert.deepEqual([k('VRB05KT 9999 NSC TEMPO 2716/2720 0700 TSRA', true), k('VRB05KT 1300 BR', true), k('VRB05KT 1500 BR', true)], ['low', 'low', 'ok']);
  const a = (i, nm, s, ts) => ({ i, nm, look: { k: s, ts } }), pick = (d, l) => { const x = alPick({ k: d }, l); return [x.a, x.b, x.sure]; };
  assert.deepEqual([pick('ok', [a('FAR', 200, 'ok'), a('LOW', 85, 'low'), a('NEAR', 150, 'ok', true)]), pick('near', [a('FAR', 200, 'ok'), a('NEAR', 150, 'ok', true)]), pick('ok', [a('FAR', 200, 'none'), a('NEAR', 150, 'none')])], [['NEAR', '', true], ['FAR', 'NEAR', true], ['NEAR', '', false]]);
});
test('the crew and the stand stay when the pilot goes on with the next flight', async () => {
  const { readFileSync } = await import('node:fs'), rd = f => readFileSync(new URL('./gia/js/' + f, import.meta.url), 'utf8').replace(/\r/g, ''), h = 36e5, T = Date.UTC(2026, 11, 30, 4), b = rd('briefing.js'), part = b.slice(b.indexOf('const STANDS ='), b.indexOf('const standLine'));
  const asked = [], x = new Function('S', 'act', 'num', 'typeOf', 'govOf', 'uid', 'save', 'render', 'toast', 'F', 'HOME', 'fetch', 'page', '$', 'typing', rd('crew.js') + part + ';return { crewOf, prevLeg, standLoad, stOf, pilNo }'), S = { flights: {}, set: {} }, act = {};
  const g = x(S, act, Number, () => ({}), () => '', () => 'neu', () => {}, () => {}, () => {}, () => S.flights.b, '/', async u => { asked.push(u); return Response.json({ stand: 'W29' }); }, '', () => null, () => false);
  const fl = (id, cs, from, to, std, o = {}) => S.flights[id] = { id, callsign: cs, type: 'B738', reg: 'PK-GFQ', std, sta: std + 2.5 * h, t: {}, o: { gen: 1, pax: 150, from: { icao: from[0], iata: from[1] }, to: { icao: to[0], iata: to[1] } }, ...o }, CGK = ['WIII', 'CGK'], KNO = ['WIMM', 'KNO'];
  const names = c => [c.cp.id, c.fo.name, ...c.fa.map(y => y.name)], a = fl('a', 'GIA186', CGK, KNO, T, { stand: { arr: { s: 'W32', for: 'GIA186 KNO', gen: 1 } } }), f = fl('b', 'GIA189', KNO, CGK, T + 3.5 * h);
  f.stand = { dep: { s: 'W29', for: 'GIA189 KNO', gen: 1 } }; const ca = names(g.crewOf(a)), dx = g.crewOf(a).dx; assert.deepEqual(names(g.crewOf(f)), ca); assert.notDeepEqual(f.crew.dx, dx); f.crew.fo.name = 'X Y'; assert.equal(g.crewOf(f).fo.name, 'X Y'); assert.notEqual(a.crew.fo.name, 'X Y'); act.newCrew(); const nw = names(f.crew); assert.deepEqual(names(g.crewOf(f)), nw); assert.notDeepEqual(nw, ca);
  await g.standLoad(f); assert.equal(g.stOf(f, 'dep').s, 'W32'); assert.ok(!asked.some(u => u.includes('dir=departure'))); f.reg = 'PK-GMA'; await g.standLoad(f); assert.equal(g.stOf(f, 'dep').s, 'W29'); f.reg = 'PK-GFQ'; f.t.out = T + 3.6 * h; await g.standLoad(f); assert.equal(g.stOf(f, 'dep').s, 'W29');
  const other = o => { S.flights = {}; const p = fl('a', 'GIA186', CGK, KNO, T, { t: { in: o.in } }), q = fl('b', 'GIA189', o.from || KNO, CGK, T + (o.std || 3.5) * h, o.f); if (o.mid) fl('m', 'GIA1', KNO, ['WADD', 'DPS'], T + 3 * h); const n = names(g.crewOf(p)); return JSON.stringify(names(g.crewOf(q))) === JSON.stringify(n); };
  assert.deepEqual([{}, { in: T + 4 * h }, { std: 8 }, { from: ['WADD', 'DPS'] }, { f: { type: 'A333' } }, { f: { type: 'B38M' } }, { f: { ls: { sign: {} } } }, { mid: 1 }].map(other), [true, true, false, false, false, true, false, false]);
  S.flights = {}; fl('a', 'GIA980', CGK, ['OEJN', 'JED'], T, { type: 'B77W', sta: T + 9.7 * h }); const w = fl('b', 'GIA981', ['OEJN', 'JED'], CGK, T + 11.5 * h, { type: 'B77W', sta: T + 21 * h }); assert.equal(g.crewOf(w).rp.length, g.pilNo(w) - 2); assert.equal(g.crewOf(w).rp[0].name, S.flights.a.crew.rp[0].name);
});
test('makes the load of a booking: busy days, own range of the route, spread of the type, never over the limits', async () => {
  const { readFileSync } = await import('node:fs'), BK = new Function(readFileSync(new URL('./home/js/booking.js', import.meta.url), 'utf8') + ';return BK')(), l = { seats: 162, lf: [.7, .8], cgo: [500, 2000], n: 0, q: { lf: [.25, .56, .73, .86, .96, 1, 1], cgo: [100, 300, 750, 1500, 3000, 4000, 4500] }, max: 14000, kg: 84 }, n = 20000; let s = 7; const rnd = () => (s = s * 48271 % 2147483647) / 2147483647, D = (y, m, d) => Date.UTC(y, m - 1, d, 3);
  const run = (x, at, um) => Array.from({ length: n }, () => BK.load('', x, um, at, rnd)), low = D(2027, 1, 20), mid = a => a.map(x => x.pax).sort((a, b) => a - b)[n / 2];
  for (const x of [...run(l, low), ...run(l, D(2026, 12, 30))]) assert.ok(x.pax >= 40 && x.pax <= 162 && x.cargo >= 0 && x.cargo <= 4500 && x.pax * 84 + x.cargo <= 14000);
  assert.ok(Math.abs(mid(run(l, low)) - .86 * 162) < 3); assert.ok(run(l, low).filter(x => x.pax < .3 * 162).length < .03 * n); assert.ok(Math.abs(run({ ...l, n: 6 }, low).filter(x => x.pax >= 113 && x.pax <= 130).length / n - .83) < .1);
  assert.ok(run(l, D(2026, 12, 30)).every(x => x.pax >= 149)); assert.ok(run({ ...l, max: 0 }, low, true).every(x => x.pax >= 153)); assert.ok(run({ ...l, q: undefined }, low).every(x => x.pax >= 113 && x.pax <= 130));
  assert.deepEqual([[2026, 12, 17], [2026, 12, 18], [2027, 1, 5], [2027, 1, 6], [2027, 2, 6], [2027, 2, 20], [2027, 3, 1], [2027, 3, 22], [2027, 3, 28], [2027, 5, 16], [2027, 7, 1], [2027, 9, 1], [2028, 2, 26]].map(d => BK.season(D(...d))?.[0] || ''), ['', 'Year end', 'Year end', '', 'Lunar New Year', '', 'Idul Fitri', 'Idul Fitri', '', 'Idul Adha', 'School holidays', '', 'Idul Fitri']); assert.equal(BK.season(Date.UTC(2026, 11, 17, 18))[0], 'Year end'); // the day counts in WIB
  assert.deepEqual([BK.load('del', l), BK.load('pos', l), BK.load('', null)], [{ pax: 0, cargo: 0 }, { pax: 0, cargo: 0 }, { pax: null, cargo: null }]);
  assert.deepEqual([['OEJN', 'WARR'], ['WIPP', 'OEMA'], ['WIII', 'EHAM']].map(([from, to]) => BK.umrah({ from, to })), [true, true, false]); const kd = (from, to, type, kind) => BK.kind({ r: { from, to }, acs: [{ id: 1, type }], ai: 1, kind }); assert.deepEqual([kd('WARR', 'WIII', 'A339'), kd('WARR', 'WIII', 'B738'), kd('WIPP', 'WIII', 'B77W'), kd('WARR', 'WIII', 'A339', '')], ['pos', '', 'pos', '']);
});
test('works out the RTOW from the METAR and fits the load of a booking', async () => {
  const { readFileSync } = await import('node:fs'), vm = await import('node:vm'), c = { localStorage: { getItem: () => null } }; c.window = c; vm.createContext(c); for (const f of ['data', 'rwydb', 'a330calc', 'b738calc', 'b38m', 'b777calc', 'rtow']) vm.runInContext(readFileSync(new URL(`./gia/js/${f}.js`, import.meta.url), 'utf8'), c);
  const w = (type, icao, m, mtow) => c.rtowOf({ type, icao, metar: `METAR ${icao} 270300Z ${m} Q1009 TEMPO 40/20`, mtow, reg: 'PK-GMM' }), sub = w('A339', 'WARR', '09005KT 9999 33/24', 242000); assert.ok(sub.w > 238000 && sub.w < 242000 && sub.rwy === '10' && sub.met.oat === 33);
  assert.ok(w('A339', 'WARR', '09005KT 9999 25/24', 242000).w > sub.w); assert.equal(w('A339', 'OEJN', '33005KT CAVOK 30/20', 242000).w, 242000); const obs = w('A339', 'WARR', '28008KT 9999 33/24', 242000); assert.ok(obs.rwy === '28' && obs.code === 'OBSTACLE' && obs.w < 232000); assert.equal(w('A339', 'OEMA', '18003KT CAVOK 30/10', 242000).code, 'BRAKE ENERGY'); assert.equal(w('B738', 'WIII', '00000KT 9999 30/24', 79015).w, 79015); assert.equal(c.rtowOf({ type: 'A339', icao: 'WARR', metar: '', mtow: 242000 }), null);
  const l = c.rtowFit({ type: 'A339', w: 223000, dow: 128100, ms: 10.6 * 36e5, pax: 299, cargo: 9000, kg: 100 }); assert.ok(l.pax <= 299 && l.pax > 250 && l.cargo < 9000);
  const fit = w => { const q = c.rtowFit({ type: "A339", w, dow: 129748, ms: 11.1 * 36e5, pax: 299, cargo: 9000, kg: 100 }); return [q.pax, q.kg, q.cargo > 3000]; }; assert.deepEqual([242000, 232000].map(fit), [[299, 100, true], [299, 100, true]]); assert.ok(fit(225400)[0] === 299 && fit(225400)[1] < 100); assert.ok(fit(218000)[0] < 299 && fit(218000)[1] === 90); // cargo, then baggage, then passengers
});
test('signs a flight plan for SimBrief without giving the key away', async t => {
  const { default: w } = await import('./worker.mjs?simbrief'), { createHash } = await import('node:crypto'), md5 = x => createHash('md5').update(x).digest('hex'); t.mock.method(globalThis, 'fetch', async (u, o = {}) => Response.json({ data: { username: o.headers.Authorization.split('-')[1] || '' } })); t.mock.method(Date, 'now', () => 1.8e12);
  const env = { SIMBRIEF_SIGN: x => md5('KEY' + x), ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } }, b = { orig: 'WIII', dest: 'WIEE', type: 'B738', out: 'https://efb.test/' }, ask = async (id, body, e = env) => { const r = await w.fetch(new Request('http://efb/api/simbrief', { method: 'POST', headers: { Authorization: 'Bearer simbriefkey-' + id }, body: JSON.stringify(body) }), e); return [r.status, await r.json().catch(() => null)]; };
  assert.deepEqual(await ask('IJV0300', b), [200, { apicode: md5('KEYWIIIWIEEB7381800000000https://efb.test/'), outputpage: 'https://efb.test/', timestamp: 1.8e9 }]);
  assert.deepEqual([(await ask('', b))[0], (await ask('IJV0300', { ...b, out: 'javascript:x' }))[0], (await ask('IJV0300', b, { ...env, SIMBRIEF_SIGN: undefined }))[0]], [403, 400, 503]);
});

test('adds times, alternates and expected fuel of vGIA to the live flights', async t => {
  const { default: w } = await import('./worker.mjs?watch'), now = Date.UTC(2026, 11, 27, 5); t.mock.timers.enable({ apis: ['Date'], now });
  const o = { altns: [{ icao: 'WARR' }], f: { altn: 1500, res: 1100 }, wps: [{ rem: 7000 }, { rem: 5000 }, { rem: 3500 }] }, f = x => JSON.stringify({ callsign: 'GIA420', std: now - 36e5, sta: now + 36e5, t: { out: now - 35e5 }, log: { 1: { afob: '4 200' } }, ...x });
  const get = async k => { t.mock.method(globalThis, 'fetch', async (u, q = {}) => { u = String(u); if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: 'IJV0001' } }); if (u.endsWith('/oauth/token')) return Response.json({ access_token: 'k', expires_in: 86400 }); return Response.json({ data: u.endsWith('/flight-map') ? [{ bookingId: 7, pilot: { username: 'IJV0100' }, booking: { callsign: 'GIA420' } }, { bookingId: 8, pilot: { username: '../x' }, booking: { callsign: 'GIA1' } }] : [] }); });
    return (await w.fetch(new Request('http://efb/api/live', { headers: { Authorization: 'Bearer staff-key-123' } }), { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', PILOTS: { get: async id => { assert.equal(id, 'IJV0100'); return k; } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } })).json(); };
  assert.deepEqual((await get({ k: { 'f:a': [1, f()], 'o:a': [1, JSON.stringify(o)], 'f:b': [1, f({ closed: 1, std: now })], 'o:b': [1, JSON.stringify(o)] } })).efb, { 7: { std: now - 36e5, sta: now + 36e5, out: now - 35e5, off: 0, on: 0, alt: ['WARR'], fuel: 2700, res: 1100, need: 2600 } });
  t.mock.timers.setTime(now + 7e4); assert.equal((await get({ k: { 'f:a': [1, f({ log: {} })], 'o:a': [1, JSON.stringify(o)] } })).efb[7].fuel, null); t.mock.timers.setTime(now + 14e4); assert.deepEqual((await get({ k: {} })).efb, {});
});

test('finds the flights that need attention in Flight Watch', async () => {
  const c = createContext({ console, localStorage: { getItem: () => null, setItem() { } }, document: { addEventListener() { }, documentElement: { dataset: {} } }, location: { hostname: 'x', pathname: '/' }, setInterval() { }, setTimeout() { } }); c.window = c;
  const src = f => readFileSync(new URL(f, import.meta.url), 'utf8'), pick = (s, n) => s.split(/\r?\n/).find(l => l.startsWith(n)); const map = src('home/js/occmap.js');
  runInContext(src('gia/js/airports.js') + ";const OM={at:0,l:[]},STAFF_ACT={},FLEET={B738:{xw:{Wet:25}}},acFind=()=>({type:'B738'}),amlOver=p=>p.due<'2026',p2=n=>String(n).padStart(2,'0'),hm=ms=>new Date(ms).toISOString().slice(11,16),HR=36e5;" + src('gia/js/altn.js').replace(/^if \(typeof module.*$/m, '') + pick(map, 'const EMG') + '\n' + pick(map, 'const omGround').replace(/, omSel = .*$/, ';') + "\nconst omNum=v=>String(v);" + src('home/js/watch.js') + ';globalThis.W={fwFind,OM}', c);
  const now = Date.UTC(2026, 11, 27, 5), ok = { WADD: { metar: 'METAR WADD 270500Z 09008KT 9999 SCT020 30/24 Q1010', taf: 'TAF WADD 270400Z 2704/2804 09008KT 9999 SCT020' }, WARR: { taf: 'TAF WARR 270400Z 2704/2804 09008KT 9999 SCT020' } }; c.W.OM.at = now;
  const fl = (x, e) => ({ cs: 'GIA420', reg: 'PK-GFA', from: { icao: 'WIII' }, to: { icao: 'WADD' }, gs: 440, rem: 300, dist: 530, ete: '00:45', sq: '2000', efb: { std: now - 36e5, sta: now + 27e5, out: 1, alt: ['WARR'], fuel: 3500, res: 1100, need: 2600, ...e }, ...x });
  const k = (f, x = {}) => Array.from(c.W.fwFind(f, { wx: ok, aml: [], tx: [], ...x }, now), q => q.k + q.n).join(' ');
  assert.equal(k(fl()), ''); assert.equal(k(fl({ sq: '7700' })), 'sq3'); assert.equal(k(fl({}, { sta: now + 17e5 })), 'late2'); assert.equal(k(fl({}, { fuel: 2000 })), 'fuel2'); assert.equal(k(fl({}, { fuel: 900 })), 'fuel3'); assert.equal(k(fl({ efb: null })), '');
  const low = { ...ok, WADD: { metar: 'METAR WADD 270500Z 27012KT 0400 FG VV001 24/24 Q1010', taf: ok.WADD.taf } }; assert.equal(k(fl(), { wx: low }), 'wx3'); assert.equal(k(fl({ ete: '03:00', efb: null }), { wx: low }), ''); // the METAR counts in the last hour only
  assert.equal(k(fl({ ete: '03:00', efb: null }), { wx: { WADD: { taf: 'TAF WADD 270400Z 2704/2804 27012KT 0400 FG VV001' } } }), 'wx3'); assert.equal(k(fl({ efb: null }), { wx: {} }), ''); assert.equal(k(fl(), { wx: { ...ok, WARR: { taf: 'TAF WARR 270400Z 2704/2804 09008KT 0500 FG VV001' } } }), 'alt2');
  assert.equal(k(fl(), { tx: [{ out: true, at: 1 }, { out: false, at: now }] }), 'tx2'); assert.equal(k(fl(), { tx: [{ out: false, at: 1 }, { out: true, at: now }] }), '');
  assert.equal(k(fl(), { aml: [{ st: 'shop' }] }), 'ac3'); assert.equal(k(fl(), { aml: [{ st: 'hil', due: '2025-01-01' }] }), 'ac2'); assert.equal(k(fl(), { aml: [{ st: 'hil', due: '2027-01-01' }] }), 'ac1');
  assert.equal(k(fl({ gs: 0, rem: 530, ete: '' }, { std: now - 2e6, out: 0 })), 'late2'); assert.equal(k(fl({ gs: 5, rem: 2, ete: '' }, { on: 1, out: 0, fuel: 900 })), ''); // landed
});

test('keeps booked times, delay code and planned fuel, and shows a pilot the own records only', async t => {
  const { default: w, amlTick: tick } = await import('./worker.mjs?reports'), now = Date.UTC(2026, 11, 27, 9), iso = m => new Date(now + m * 6e4).toISOString(); t.mock.timers.enable({ apis: ['Date'], now });
  const pir = (id, by) => ({ id, pilot_id: by, aircraft_id: 1, departure_airport_id: 5, arrival_airport_id: 6, callsign: 'GIA41' + id, status: 'accepted', off_blocks_time: iso(-140), landing_time: iso(-30), on_blocks_time: iso(-25), created_at: iso(-20), fuel_used: 5200, landing_rate: -150, landing_g: 1.2, points: 100 }), l = [pir(1, 8), pir(2, 9)];
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => {
    const p = String(u).replace(/^https:\/\/vamsys\.io(\/api\/v3\/operations)?/, ''); if (p === '/oauth/token') return Response.json({ access_token: 'k', expires_in: 86400 }); if (p.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } });
    const one = /^\/pireps\/(\d+)(\/.*)?$/.exec(p); if (one) return Response.json({ data: one[2] ? [] : { ...l[one[1] - 1], booking: { departure_time: iso(-160), estimated_arrival_time: iso(-30) }, comments: [{ comment: 'staff only' }] } }); if (p.startsWith('/pireps')) return Response.json({ data: l });
    return Response.json({ data: p.startsWith('/pilots') ? [{ id: 8, username: 'IJV0008', name: 'A' }, { id: 9, username: 'IJV0009', name: 'B' }] : p === '/airports/5' ? { icao: 'WADD' } : p.startsWith('/airports') ? { icao: 'WIII' } : p.startsWith('/fleet?') ? [{ id: 7, code: 'B738' }] : [{ id: 1, registration: 'PK-GNR' }] });
  });
  let file = null; const aml = { e: 'x', n: 0, seq: {}, p: {} }, book = { 1: { f: { rep: { dc: '15' } }, o: { to: { icao: 'WIII' }, perf: 5, f: { trip: 5000, taxi: 200 } } }, 2: { f: {}, o: { to: { icao: 'WARR' }, perf: 5, f: { trip: 5000, taxi: 200 } } } };
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', AML: { get: async () => aml, put: async () => { }, late() { } }, LOGBOOK: { has: async i => !!book[i], get: async i => book[i], put: async () => { }, ids: async () => [1, 2] }, SAFETY: { get: async () => file, put: async d => { file = d; } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const ask = async (id, q) => { const r = await w.fetch(new Request('http://efb/api/safety' + q, { headers: { Authorization: 'Bearer repkey-' + id } }), env); return [r.status, await r.json()]; };
  await tick(env); await new Promise(f => setTimeout(f, 80)); const { std, sta, dc, pf } = file.r[1]; assert.deepEqual([std, sta, dc, pf, file.r[2].pf], [now - 160 * 6e4, now - 30 * 6e4, '15', [5000, 200, 5], undefined]); // no planned fuel after a diversion
  file.w[1] = { hard: { by: 'IJV0001', at: 5, note: 'secret' } }; const m = (await ask('IJV0008', '?mine=1&pilot=IJV0009'))[1]; assert.deepEqual(m.rows.map(r => r.id), [1]); assert.deepEqual((await ask('IJV0008', '?mine=1&id=1'))[1].w, { hard: { at: 5 } }); assert.deepEqual((await ask('IJV0008', '?mine=1&raw=1'))[1].d.notes, []);
  assert.deepEqual([(await ask('IJV0008', ''))[0], (await ask('IJV0008', '?mine=1&id=2'))[0], (await ask('IJV0008', '?mine=1&raw=2'))[0], (await ask('', '?mine=1'))[0]], [403, 404, 404, 403]); assert.equal((await ask('IJV0001', ''))[1].rows.length, 2);
});
test('renews the runway ends once in every AIRAC cycle and keeps the old ones when the file is not complete', async t => {
  const { default: w, rwyTick } = await import('./worker.mjs?runways'); let now = Date.UTC(2026, 11, 27), reads = 0, part = false, d = null; t.mock.method(Date, 'now', () => now); t.mock.method(console, 'log', () => {}); t.mock.method(console, 'error', () => {});
  const head = '"id","airport_ref","airport_ident","length_ft","width_ft","surface","lighted","closed","le_ident","le_latitude_deg","le_longitude_deg","le_elevation_ft","le_heading_degT","le_displaced_threshold_ft","he_ident","he_latitude_deg","he_longitude_deg"\n', row = (i, c = 0) => `1,2,"${i}",11811,197,"CON, X",1,${c},"7L",-6.12106,106.639,27,68,,"25R",-6.10899,106.668999\n`;
  t.mock.method(globalThis, 'fetch', async () => { reads++; return new Response(head + (part ? '' : row('WIII') + row('WIII', 1)) + row('WARQ') + row('KJFK')); });
  const env = { ASSETS: { fetch: async () => new Response('window.RWYPOS = `WAHQ|x\nWIII|x`;') }, RUNWAYS: { get: async () => d, put: async x => { d = x; } } }, get = async () => { const r = await w.fetch(new Request('http://efb/api/runways'), env); return [r.status, (await r.json()).airac]; };
  assert.equal((await get())[0], 404); await rwyTick(env); assert.deepEqual([d.airac, d.txt], ['2613', 'WAHQ|07L,-6.1211,106.6390,25R,-6.1090,106.6690\nWIII|07L,-6.1211,106.6390,25R,-6.1090,106.6690']); assert.deepEqual(await get(), [200, '2613']);
  now += 864e5 * 24; await rwyTick(env); assert.equal(reads, 1); part = true; now += 864e5; await rwyTick(env); assert.deepEqual([reads, d.airac], [2, '2613']); part = false; now += 6e5; await rwyTick(env); assert.equal(reads, 2); now += 36e5; await rwyTick(env); assert.deepEqual([reads, d.airac], [3, '2701']);
});
test('plans PK-GRD as GIA1 and GIA3791 by their own rules', async t => {
  const { default: w } = await import('./worker.mjs?gov'); t.mock.method(globalThis, 'fetch', async (u, o = {}) => Response.json({ data: { username: 'IJV0300' } }));
  const env = { AIRCRAFT: { get: async () => [{ reg: 'PK-GRD', type: 'A345', dow: 180000, mzfw: 232000, mtow: 380000, mlw: 246000, sf: 5, sc: 26, sy: 25 }, { reg: 'PK-GIA', type: 'B77W', dow: 172000 }] }, ROUTES: { get: async () => ({}) }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const ask = async q => (await w.fetch(new Request('http://efb/api/dispatch?type=A345&reg=PK-GRD&' + q, { headers: { Authorization: 'Bearer govkey-IJV0300' } }), env)).json();
  const a = await ask('from=WIHH&to=EDDF&cs=GIA1'); assert.deepEqual([a.gov, a.route, a.sb.addedfuel, a.sb.addedfuel_units, a.sb.etops], [{ pld: 12000 }, null, 90, 'min', 0]);
  for (let i = 0; i < 20; i++) { const b = await ask('from=WIII&to=WIHH&cs=GIA3791'), lw = 185000 + 10200 + b.sb.addedfuel * 1000; assert.deepEqual([b.gov, b.route.r, b.sb.addedfuel_units], [{ pld: 5000, fl: 70, altn: 'WIII' }, 'RUNOV DCT DKI DCT BIBUM', 'wgt']); assert.ok(lw > 246000 * .95 + 1000 && lw < 246000 * .97 - 1000); }
  const c = await ask('from=WIHH&to=WIII&cs=GIA3791'); assert.deepEqual([c.gov.fl, c.gov.altn, c.route.r], [60, 'WIHH', 'DCT DKI W26 BUNIK BUNIK2M']);
  assert.deepEqual([(await ask('from=WIII&to=WADD&cs=GIA3791')).gov, (await ask('from=WIII&to=WADD&cs=GIA402')).gov], [undefined, undefined]);
});

test('keeps the company NOTAMs and the settings of staff', async t => {
  const { default: w } = await import('./worker.mjs?notams'); let l = [{ id: 1, title: 'A', content: '<p>x</p>', priority: 'high', must_read: true, start_showing: null, stop_showing: null, created_at: '2026-01-01' }, { id: 2, title: 'B', url: 'javascript:x' }], reads = 0, file = null;
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => String(u).endsWith('/pilot/notams') ? (reads++, l ? Response.json({ data: l }) : new Response('', { status: 500 })) : o.headers.Authorization.endsWith('-') ? new Response('', { status: 401 }) : Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }));
  const env = { NOTAMS: { get: async () => file && JSON.parse(file), put: async d => { file = JSON.stringify(d); } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } }, ask = async (id, body) => { const r = await w.fetch(new Request('http://efb/api/notams', { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer notamkey-' + id }, body: body && JSON.stringify(body) }), env); return [r.status, await r.json()]; };
  assert.equal((await ask(''))[0], 403); let [st, d] = await ask('IJV0300'); assert.deepEqual([st, d.l.length, d.l[1].url, reads], [200, 2, '', 1]); await ask('IJV0300'); assert.equal(reads, 1); await ask('IJV0301'); await ask('IJV0301'); assert.equal(reads, 2); // each pilot once, for the own read marks
  const set = { show: true, types: ['B738'], ap: ['WIII'], flt: ['GIA88'] }; assert.deepEqual([(await ask('IJV0300', { id: 1, set }))[0], (await ask('IJV0001', { id: 9, set }))[0], (await ask('IJV0001', { id: 1, set: { ...set, ap: ['<b>'] } }))[0]], [403, 400, 400]);
  [st, d] = await ask('IJV0001', { id: 1, set }); assert.deepEqual([st, d.set[1]], [200, { ...set, by: 'IJV0001' }]);
  file = JSON.stringify({ ...d, at: 1 }); l = [l[0]]; [, d] = await ask('IJV0300'); assert.deepEqual([d.l.length, !!d.l[1].gone, !!d.set[1]], [2, true, true]);
  file = JSON.stringify({ ...d, at: 1 }); l = null; assert.equal((await ask('IJV0300'))[1].l.length, 2); await ask('IJV0001', { id: 1, set: null }); assert.deepEqual(JSON.parse(file).set, {});
});

test('lets staff decide about a 737 that was stable at 500 ft only', async t => {
  const { default: w } = await import('./worker.mjs?gate'); t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 28) });
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => String(u).endsWith('/pilot/profile') ? Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }) : String(u).endsWith('/oauth/token') ? Response.json({ access_token: 'k', expires_in: 86400 }) : Response.json({ data: [] }));
  const rec = (id, x) => ({ id, by: 'IJV0008', in: Date.UTC(2026, 11, 28, id), ty: 'B738', reg: 'PK-GNG', to: 'WADD', st: 'accepted', ap: { s: 'vmc', p: [], c: [{ bad: ['sink'], sink: 1300 }, { bad: [] }] }, fi: [], ev: [], ...x });
  const d = { r: Object.fromEntries([rec(1), rec(2, { ty: 'A333' }), rec(3, { in: Date.UTC(2026, 11, 27, 16) }), rec(4, { reg: 'PK-CLC' }), rec(5, { st: 'rejected' }), rec(6, { ap: { s: 'ok', p: [], c: [] } }), rec(7, { ty: 'B38M' })].map(x => [x.id, x])), w: {} };
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', SAFETY: { get: async () => d, put: async () => { } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } }, ask = async (q, body, id = 'IJV0001') => { const r = await w.fetch(new Request('http://efb/api/safety' + q, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer gatekey-' + id }, body: body && JSON.stringify(body) }), env); return [r.status, r.ok && await r.json()]; };
  const row = async (id, q = '?q=12m', who) => { const x = (await ask(q, null, who))[1].rows.find(r => r.id === id); return [x.ap, x.fi.map(f => f.k), x.w, x.wait]; };
  assert.deepEqual([(await ask('?gate=n'))[1], (await ask('?gate=1'))[1].rows.map(r => [r.id, r.c.sink, r.g]), (await ask('?gate=n', null, 'IJV0008'))[0]], [{ n: 2 }, [[7, 1300, undefined], [1, 1300, undefined]], 403]);
  assert.deepEqual([await row(1), await row(2)], [['vmc', ['gate'], ['gate'], 1], ['vmc', [], [], undefined]]); // waits, does not count
  assert.equal((await ask('', { id: 2, k: 'gate', note: 'x', ok: true }))[0], 404); assert.equal((await ask('', { id: 1, k: 'gate', note: 'x', ok: true }, 'IJV0008'))[0], 403);
  assert.equal((await ask('', { id: 1, k: 'gate', note: 'Late flaps', ok: true }))[0], 200); assert.equal((await ask('', { id: 1, k: 'gate', note: 'y' }))[0], 409); // the first decision stays
  assert.deepEqual([await row(1), (await ask('?gate=n'))[1].n, (await ask('?id=1'))[1].ap.s, d.r[1].ap.s], [['un', ['gate'], [], undefined], 1, 'un', 'vmc']);
  assert.deepEqual((await ask('?id=1&mine=1', null, 'IJV0008'))[1].w, { gate: { at: Date.UTC(2026, 11, 28), ok: 1 } }); // the pilot sees neither the note nor the name
  await ask('', { id: 7, k: 'gate', note: 'Curved visual' }); assert.deepEqual([await row(7), (await ask('?gate=n'))[1].n], [['vmc', ['gate'], ['gate'], undefined], 0]); await ask('', { id: 7, k: 'gate' }); assert.equal((await ask('?gate=n'))[1].n, 1);
});

test('sends messages of FOQA staff to the pilot of a PIREP', async t => {
  const { default: w } = await import('./worker.mjs?foqamsg'); let now = Date.UTC(2026, 11, 28, 9); t.mock.timers.enable({ apis: ['Date'], now });
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => String(u).endsWith('/pilot/profile') ? Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }) : String(u).endsWith('/oauth/token') ? Response.json({ access_token: 'k', expires_in: 86400 }) : Response.json({ data: [] }));
  const rec = (id, by) => ({ id, by, cs: 'GIA' + id, in: now - id * 6e4, ty: 'B738', reg: 'PK-GNG', st: 'rejected', ap: { s: 'na', c: [] }, fi: [], ev: [] }), d = { r: { 1: rec(1, 'IJV0008'), 2: rec(2, 'IJV0009') }, w: {} }; let saved = 0;
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', SAFETY: { get: async () => d, put: async (x, s) => { saved += s; } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } }, ask = async (id, q, body) => { const r = await w.fetch(new Request('http://efb/api/safety' + q, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer msgkey-' + id }, body: body && JSON.stringify(body) }), env); return [r.status, r.ok && await r.json()]; };
  assert.deepEqual([(await ask('IJV0008', '', { id: 1, s: 'inf', text: 'hello' }))[0], (await ask('IJV0008', '?mine=1', { id: 1, s: 'inf', text: 'hello' }))[0], (await ask('IJV0001', '', { id: 1, s: 'x', text: 'hello' }))[0], (await ask('IJV0001', '', { id: 1, s: 'rej', text: ' ' }))[0], (await ask('IJV0001', '', { id: 5, s: 'rej', text: 'hello' }))[0], d.m, saved], [403, 404, 400, 400, 404, undefined, 0]);
  const [, a] = await ask('IJV0001', '', { id: 1, s: 'rej', text: ' Wrong  aircraft.\n\n\n\nPlease fly it again. ' }); assert.deepEqual(a, { m: [{ at: now, s: 'rej', t: 'Wrong aircraft.\n\nPlease fly it again.', by: 'IJV0001' }] });
  await ask('IJV0001', '', { id: 1, s: 'inf', text: 'x'.repeat(2000) }); assert.deepEqual([d.m[1][1].at, d.m[1][1].t.length], [now + 1, 1000]); // never the same time twice
  const [, mine] = await ask('IJV0008', '?msg=1&mine=1'); assert.deepEqual([mine.rows.length, mine.rows[0].id, 'by' in mine.rows[0].m[0], (await ask('IJV0008', '?msg=n&mine=1'))[1], (await ask('IJV0009', '?msg=1&mine=1'))[1], (await ask('IJV0008', '?msg=1'))[0]], [1, 1, false, { n: 2 }, { rows: [] }, 403]); // no name of the staff member, nothing of other pilots
  assert.deepEqual([(await ask('IJV0008', '?id=1&mine=1'))[1].m.map(m => m.by), (await ask('IJV0001', '?id=1'))[1].m.map(m => m.by)], [[undefined, undefined], ['IJV0001', 'IJV0001']]);
  assert.equal((await ask('IJV0009', '?mine=1', { id: 1, read: now }))[0], 404); t.mock.timers.setTime(now += 6e4); assert.equal((await ask('IJV0008', '?mine=1', { id: 1, read: now - 6e4 }))[0], 200); assert.deepEqual([d.m[1][0].rd, (await ask('IJV0008', '?msg=n&mine=1'))[1]], [now, { n: 1 }]);
  assert.equal((await ask('IJV0001', '', { id: 1, undo: now - 6e4 }))[0], 409); assert.equal((await ask('IJV0001', '', { id: 1, undo: now - 6e4 + 1 }))[0], 200); assert.deepEqual([d.m[1].length, (await ask('IJV0001', '?msg=1'))[1].rows[0].m.length], [1, 1]); // a message that was read cannot be withdrawn
  assert.equal((await ask('IJV0001', '', { id: 2, undo: 5 }))[0], 409); assert.equal(d.m[2], undefined);
  // the pilot answers: only an own PIREP that staff have written about, and what was written before counts as read
  const say = (id, x) => ask(id, '?mine=1', x), n = async () => [(await ask('IJV0001', '?msg=n'))[1].n, (await ask('IJV0008', '?msg=n&mine=1'))[1].n]; await ask('IJV0001', '', { id: 1, s: 'fi', text: 'Why so fast?' }); assert.deepEqual(await n(), [0, 1]);
  assert.deepEqual([(await say('IJV0009', { id: 1, text: 'hello' }))[0], (await say('IJV0009', { id: 2, text: 'hello' }))[0], (await say('IJV0008', { id: 1, text: ' ' }))[0], (await say('IJV0008', { id: 1, k: 'gate', note: 'x' }))[0], (await ask('IJV0008', '?msg=n'))[0], d.m[2]], [404, 404, 400, 404, 403, undefined]);
  const at = (now += 6e4); t.mock.timers.setTime(now); const [, r] = await say('IJV0008', { id: 1, text: 'ATC asked for it.' }); assert.deepEqual([r.m.at(-1), r.m.some(m => 'by' in m), await n()], [{ at, p: 1, t: 'ATC asked for it.' }, false, [1, 0]]);
  assert.deepEqual([(await say('IJV0008', { id: 1, read: at }))[0], (await ask('IJV0001', '', { id: 1, undo: at }))[0], (await ask('IJV0001', '?id=1'))[1].m.at(-1).by], [404, 409, 'IJV0008']); // each side only withdraws its own
  assert.deepEqual([(await ask('IJV0001', '', { id: 1, read: at }))[0], await n(), (await say('IJV0008', { id: 1, undo: at }))[0]], [200, [0, 0], 409]);
  now += 6e4; t.mock.timers.setTime(now); await say('IJV0008', { id: 1, text: 'One more' }); assert.equal((await say('IJV0008', { id: 1, undo: now }))[0], 200); assert.equal(d.m[1].at(-1).at, at);
});

test('records when a pilot has acknowledged a company NOTAM', async t => {
  const { default: w } = await import('./worker.mjs?acks'), t0 = Date.UTC(2026, 11, 28, 7, 15); t.mock.timers.enable({ apis: ['Date'], now: t0 }); let text = '<p>One</p>', file = null, acks = null;
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => String(u).endsWith('/pilot/notams') ? Response.json({ data: [{ id: 1, title: 'A', content: text, must_read: true }, { id: 2, title: 'B', content: 'b' }] }) : o.headers.Authorization.endsWith('-') ? new Response('', { status: 401 }) : Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }));
  const rec = (id, by, ty, reg, day) => [id, { id, by, ty, reg, in: t0 - day * 864e5 }], env = { NOTAMS: { get: async () => file && JSON.parse(file), put: async d => { file = JSON.stringify(d); } }, ACKS: { get: async () => { const a = acks && JSON.parse(acks); await new Promise(f => setImmediate(f)); return a; }, put: async d => { await new Promise(f => setImmediate(f)); acks = JSON.stringify(d); } }, SAFETY: { get: async () => ({ r: Object.fromEntries([rec(1, 'IJV0300', 'B738', 'PK-GNG', 2), rec(2, 'IJV0301', 'B77W', 'PK-GIK', 40), rec(3, 'IJV0302', 'A320', 'PK-PWA', 1)]), w: {} }), put: async () => { } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  const ask = async (id, body, q = '') => { const r = await w.fetch(new Request('http://efb/api/notams' + q, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ackkey-' + id }, body: body && JSON.stringify(body) }), env); return [r.status, await r.json()]; };
  let [, d] = await ask('IJV0300'); const [a, b] = d.l; assert.ok(a.v && a.v !== b.v); assert.deepEqual(d.me, {});
  assert.deepEqual([(await ask('', { ack: 1, v: a.v }))[0], (await ask('IJV0300', { ack: 9, v: a.v }))[0], (await ask('IJV0300', { ack: 1, v: 'old' }))[0]], [403, 404, 409]);
  assert.deepEqual(await ask('IJV0300', { ack: 1, v: a.v, at: 5, id: 'IJV0001' }), [200, { at: t0, v: a.v }]); t.mock.timers.setTime(t0 + 6e4); assert.equal((await ask('IJV0300', { ack: 1, v: a.v }))[1].at, t0); // the time of the server, the first one stays
  await Promise.all(['IJV0301', 'IJV0302', 'IJV0303'].map(i => ask(i, { ack: 1, v: a.v }))); assert.equal(Object.keys(JSON.parse(acks)[1]).length, 4); // several pilots at the same moment
  assert.deepEqual([(await ask('IJV0300'))[1].me, (await ask('IJV0304'))[1].me], [{ 1: [a.v, t0] }, {}]);
  text = '<div>One </div>'; t.mock.timers.setTime(t0 + 7e5); d = (await ask('IJV0300'))[1]; assert.equal(d.l[0].v === d.me[1][0], true); // other marks, same words
  text = '<p>Two</p>'; t.mock.timers.setTime(t0 + 14e5); d = (await ask('IJV0300'))[1]; assert.notEqual(d.l[0].v, d.me[1][0]); await ask('IJV0300', { ack: 1, v: d.l[0].v }); assert.deepEqual(JSON.parse(acks)[1].IJV0300.map(x => x[1]), [t0, t0 + 14e5]);
  assert.equal((await ask('IJV0300', null, '?acks=1'))[0], 403); const s = (await ask('IJV0001', null, '?acks=1'))[1]; assert.deepEqual([s.fl, Object.keys(s.a[1]).length], [{ IJV0300: ['B738'] }, 4]);
});

test('sends the company route and cost index of a route to vAMSYS, for staff only', async t => {
  const { default: w } = await import('./worker.mjs?routevals'), puts = [], rt = { 1: { id: 1, callsign: 'GIA410', departure_id: 1, arrival_id: 2, fleet_ids: [7], route: 'OLD', cost_index: null, hidden: false }, 2: { id: 2, callsign: 'GIA88H', departure_id: 1, arrival_id: 2, fleet_ids: [7], hidden: false }, 3: { id: 3, callsign: 'CTV1', departure_id: 1, arrival_id: 2, fleet_ids: [7], hidden: false } };
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => {
    u = String(u); if (u.endsWith('/oauth/token')) return Response.json({ access_token: 'k', expires_in: 3600 }); if (u.includes('/pilot/')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } });
    const one = u.match(/\/routes\/(\d+)$/)?.[1]; if (one && o.method === 'PUT') { const b = JSON.parse(o.body); puts.push([one, b]); if (b.route === 'BAD') return Response.json({ message: 'Unknown waypoint' }, { status: 422 }); Object.assign(rt[one], b); return new Response(null, { status: 204 }); } if (one) return Response.json({ data: rt[one] });
    if (u.includes('/airports')) return Response.json({ data: [{ id: 1, icao: 'WIII' }, { id: 2, icao: 'WADD' }] }); if (u.includes('/routes?')) return Response.json({ data: Object.values(rt) }); return Response.json({ data: [] });
  });
  const env = { VAMSYS_OPS_ID: 'a', VAMSYS_OPS_SECRET: 'b', VAMSYS_WRITE: 'on', ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } }, ask = async (id, body, e = env) => { const r = await w.fetch(new Request('http://efb/api/route-values', { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer rvkey-' + id }, body: body && JSON.stringify(body) }), e); return [r.status, await r.json()]; };
  assert.equal((await ask('IJV0300'))[0], 403); const [s, d] = await ask('IJV0001'); assert.deepEqual([s, d.write, d.r], [200, true, [{ id: 1, cs: 'GIA410', from: 'WIII', to: 'WADD', t: [], route: 'OLD', ci: '' }]]);
  const now = { route: 'OLD', ci: '' }, next = { route: 'AAA W1 BBB', ci: '13' }; assert.equal((await ask('IJV0300', { id: 1, now, next }))[0], 403); assert.equal((await ask('IJV0001', { id: 1, now, next }, { ...env, VAMSYS_WRITE: '' }))[0], 503);
  for (const b of [{ id: 1, now, next: {} }, { id: 1, now, next: { route: 'a<b' } }, { id: 1, now, next: { ci: '9999' } }, { id: 3, now: { route: '', ci: '' }, next }]) assert.equal((await ask('IJV0001', b))[0], 400); assert.equal((await ask('IJV0001', { id: 1, now: { route: 'X', ci: '' }, next }))[0], 409); assert.equal(puts.length, 0);
  assert.deepEqual(await ask('IJV0001', { id: 1, now, next: { route: 'BAD' } }), [200, { now, why: '422, Unknown waypoint' }]); assert.deepEqual(await ask('IJV0001', { id: 1, now, next }), [200, { now: next, why: '' }]); assert.deepEqual(puts.at(-1), ['1', { route: 'AAA W1 BBB', cost_index: '13' }]); assert.equal((await ask('IJV0001'))[1].r[0].route, 'AAA W1 BBB');
});

test('takes over the NOTAMs a pilot has marked as read in vAMSYS', async t => {
  const { default: w } = await import('./worker.mjs?noread'), t0 = Date.UTC(2026, 11, 28, 7); t.mock.timers.enable({ apis: ['Date'], now: t0 }); let text = 'One', file = null, acks = null, read = { IJV0300: [1], IJV0301: [] }, down = false;
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => { const id = o.headers.Authorization.split('-')[1]; return String(u).endsWith('/pilot/notams') ? down ? new Response('', { status: 500 }) : Response.json({ data: [{ id: 1, title: 'A', content: text }, { id: 2, title: 'B' }].map(n => ({ ...n, is_read: read[id].includes(n.id) })) }) : Response.json({ data: { username: id } }); });
  const env = { NOTAMS: { get: async () => file && JSON.parse(file), put: async d => { file = JSON.stringify(d); } }, ACKS: { get: async () => acks && JSON.parse(acks), put: async d => { acks = JSON.stringify(d); } }, ASSETS: { fetch: async () => new Response('const STAFF = [];') } }, ask = async (id, body) => (await w.fetch(new Request('http://efb/api/notams', { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer noreadkey-' + id }, body: body && JSON.stringify(body) }), env)).json();
  let d = await ask('IJV0300'); const v = d.l[0].v; assert.deepEqual(d.me, { 1: [v, t0, 'va'] }); assert.equal('is_read' in d.l[0], false); assert.deepEqual((await ask('IJV0301')).me, {}); // only the own marks
  read.IJV0300 = [1, 2]; assert.equal(2 in (await ask('IJV0300')).me, false); t.mock.timers.setTime(t0 + 13e4); assert.equal((await ask('IJV0300')).me[2][2], 'va');
  text = 'Two'; t.mock.timers.setTime(t0 + 7e5); d = await ask('IJV0300'); assert.notEqual(d.me[1][0], d.l[0].v); // changed text: again in the EFB
  await ask('IJV0300', { ack: 1, v: d.l[0].v }); read.IJV0300 = []; t.mock.timers.setTime(t0 + 9e5); assert.deepEqual((await ask('IJV0300')).me, { 1: [d.l[0].v, t0 + 7e5] }); // taken back in vAMSYS, the own confirmation stays
  down = true; t.mock.timers.setTime(t0 + 2e6); assert.deepEqual(Object.keys((await ask('IJV0300')).me), ['1']);
});
test('keeps the questions of e-Learning in order and away from the public files', async () => {
  const { default: a } = await import('./data/learn/recurrent.mjs'), { default: b } = await import('./data/learn/types.mjs');
  for (const [k, l] of Object.entries({ ...a, ...b })) { assert.ok(l.length >= (b[k] && k !== 'OM' ? 32 : 20), k); for (const q of l) { assert.equal(q.length, 6, q[0]); assert.ok(q.every(x => typeof x === 'string' && x), q[0]); assert.equal(new Set(q.slice(1, 5)).size, 4, q[0]); } assert.equal(new Set(l.map(q => q[0])).size, l.length, k); }
  for (const p of ['/data/learn/recurrent.mjs', '/data/learn/types.mjs', '/learn.mjs', '/../data/learn/types.mjs', '/learn/recurrent.mjs']) assert.equal(await raw(p), 404, p);
  const course = readFileSync(new URL('home/js/roster.js', import.meta.url), 'utf8').match(/const R_COURSE = (\[\[[\s\S]*?\]\]);/)[1], src = readFileSync(new URL('learn.mjs', import.meta.url), 'utf8'); // every course of the roster has an exam, except those without theory
  for (const [n] of Function('return ' + course)()) assert.equal(src.includes(`'${n}'`), !/^(Medical|Simulator)/.test(n), n);
});
test('gives every pilot an own exam, marks it and keeps the result for FOQA', async t => {
  const { default: w } = await import('./worker.mjs?learn'), { default: bank } = await import('./data/learn/recurrent.mjs'), { default: types } = await import('./data/learn/types.mjs');
  const right = new Map([...Object.values(bank), ...Object.values(types)].flat().map(q => [q[0] + '|' + [...q.slice(1, 5)].sort().join('|'), q[1]])), day = (m, d) => Date.UTC(2027, m - 1, d, 3);
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 1, 28, 16) }); let live = true, d = { r: {}, w: {} };
  const item = (name, s, more) => ({ id: name + s, k: 'gnd', name, s, e: s + 1, duties: [{ rep: s, end: s + 1, name }], ...more }), ro = { fleet: '330', plan: [item('Dangerous Goods', day(3, 20)), item('Aircraft Systems and Procedures', day(3, 9)), item('Medical Examination', day(3, 4)), item('Aircraft Performance', day(3, 5), { x: 1 }), item('ETOPS', day(4, 2)), item('Dangerous Goods', day(3, 24)), item('Safety Management System (SMS)', day(3, 25))] }, box = {};
  t.mock.method(globalThis, 'fetch', (u, o) => Promise.resolve(String(u).endsWith('/pilot/profile') ? Response.json({ data: { username: o.headers.Authorization.slice(16) } }) : new Response('', { status: 500 })));
  const env = { PILOTS: { get: async id => ({ k: { r: [1, JSON.stringify(box[id] || ro)] } }) }, SAFETY: { get: async () => d, put: async () => { } }, ASSETS: { fetch: async () => new Response(`const STAFF = ['IJV0008'];\nconst LEARN_ALL = ${live};`) } }; let key = 0;
  const ask = async (id, q = '', body) => { const r = await w.fetch(new Request('http://efb/api/learn' + q, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer k${String(key).padStart(7, '0')}-${id}` }, body: body && JSON.stringify(body) }), env); return [r.status, await r.json()]; };
  const go = async (id, t2, wrong = 0, k) => { const [s, x] = await ask(id, '', { start: t2, k }); assert.equal(s, 200, JSON.stringify(x)); assert.ok(!/"(c|ref)"/.test(JSON.stringify(x))); const a = x.q.map((q, i) => { const c = q.o.indexOf(right.get(q.q + '|' + [...q.o].sort().join('|'))); assert.ok(c >= 0, q.q); return i < wrong ? (c + 1) % 4 : c; }); return [x, (await ask(id, '', { id: x.id, a }))[1]]; };
  let [, l] = await ask('IJV0500'); assert.deepEqual(l.due.map(x => x.t).sort(), ['prof']); // 28 February 23:00 WIB
  t.mock.timers.setTime(Date.UTC(2027, 1, 28, 17)); [, l] = await ask('IJV0500'); assert.deepEqual(l.due.map(x => x.t).sort(), ['dg', 'prof', 'sys']); assert.equal(l.n, 3); // 1 March in Jakarta; only the first two topics of the calendar
  assert.equal((await ask('IJV0500', '', { start: 'sms' }))[0], 409); box.IJV0503 = { fleet: '330', plan: [item('Safety Management System (SMS)', day(3, 25))] }; await go('IJV0503', 'sms'); box.IJV0503 = ro; assert.deepEqual((await ask('IJV0503'))[1].due.map(x => x.t).sort(), ['prof', 'sms', 'sys']); // a begun exam keeps its place
  assert.equal((await ask('IJV0500', '', { start: 'etops' }))[0], 409); assert.equal((await ask('IJV0500', '', { start: 'prof', k: 'constructor' }))[0], 400); assert.equal((await ask('IJV0500', '?all=1'))[0], 403);
  const [, p1] = await ask('IJV0500', '', { start: 'dg' }), [, p2] = await ask('IJV0500', '', { start: 'dg' }); assert.deepEqual(p1, p2); assert.equal(p1.q.length, 5); // begun = the same paper
  assert.equal((await ask('IJV0501', '', { id: p1.id, a: [0, 0, 0, 0, 0] }))[0], 404); assert.equal((await ask('IJV0500', '', { id: p1.id, a: [0, 0, 9, 0, 0] }))[0], 400);
  const [, r1] = await go('IJV0500', 'dg', 3); assert.equal(r1.pass, false); assert.equal(r1.ok, 2); assert.equal(r1.left, 3); const texts = new Set(r1.q.map(q => q.q));
  for (let i = 0; i < 3; i++) { const [x, r] = await go('IJV0500', 'dg', 5); assert.equal(r.left, 2 - i); for (const q of x.q) { assert.ok(!texts.has(q.q)); texts.add(q.q); } } assert.equal(texts.size, 20); // one attempt and 3 repeats, always other questions
  assert.deepEqual(await ask('IJV0500', '', { start: 'dg' }), [409, { error: 'no attempt left' }]);
  const [s1, r2] = await go('IJV0500', 'sys', 2); assert.equal(s1.type, 'Airbus A330'); assert.ok(r2.pass && r2.ok === 3); assert.deepEqual(await ask('IJV0500', '', { start: 'sys' }), [409, { error: 'passed' }]); assert.equal((await ask('IJV0500', '', { id: s1.id, a: [0, 0, 0, 0, 0] }))[1].ok, 3); // the first result stays
  const [pc, r3] = await go('IJV0500', 'prof', 5, 'B777'); assert.equal(pc.q.length, 10); assert.equal(r3.pass, false); assert.equal(r3.q.filter(q => types.B777.some(y => y[0] === q.q && y[1] === q.c)).length, 8); assert.equal(r3.q.filter(q => types.OM.some(y => y[0] === q.q)).length, 2);
  for (let i = 1; i <= 60; i++) await go('IJV1' + String(i).padStart(3, '0'), 'dg'); const sets = Object.values(d.x.a).filter(a => a.t === 'dg').map(a => [...a.q].sort().join()); assert.equal(new Set(sets).size, sets.length); // no two exams are the same
  box.IJV0502 = ro; assert.equal((await ask('IJV0502'))[1].n, 3); box.IJV0502 = { fleet: '330', plan: [] }; assert.equal((await ask('IJV0502', '?n=1'))[1].n, 1); box.IJV0502 = ro; await ask('IJV0502', '?n=1'); // a course that leaves the roster takes its exam with it
  let [, a] = await ask('IJV0008', '?all=1'); const of = (id, k) => a.rows.find(r => r.by === id && r.t === k); assert.equal(of('IJV0500', 'dg').st, 'failed'); assert.equal(of('IJV0500', 'dg').l.length, 4); assert.equal(of('IJV0502', 'dg').st, 'todo'); assert.equal(of('IJV0500', 'sys').best, 3);
  const [, one] = await ask('IJV0008', '?one=' + p1.id); assert.equal(one.by, 'IJV0500'); assert.equal(one.q.length, 5); assert.equal((await ask('IJV0500', '?one=' + p1.id))[0], 403);
  t.mock.timers.setTime(day(4, 5)); [, a] = await ask('IJV0008', '?all=1'); assert.equal(of('IJV0502', 'dg').st, 'missed'); const { learnPoints } = await import('./learn.mjs'); assert.deepEqual(learnPoints(d, 'IJV0502', Date.now()).IJV0502.map(x => x[1]), [0, 0]); assert.deepEqual(learnPoints(d, 'IJV0500', Date.now()).IJV0500.map(x => x[1]).sort(), [0, 60]);
  // preview: only staff, nothing counts
  live = false; key = 1; d = { r: {}, w: {} }; assert.equal((await ask('IJV0500'))[0], 403); assert.equal((await ask('IJV0500', '', { start: 'dg' }))[0], 403);
  const [, v] = await ask('IJV0008'); assert.ok(v.pv && !v.all && v.due.length === 2); assert.deepEqual((await ask('IJV0008', '', { start: 'eng' })), [409, { error: 'not due' }]); for (let i = 0; i < 6; i++) assert.ok((await go('IJV0008', 'etops', i % 2 * 3))[1].pv); assert.deepEqual(learnPoints(d, '', Date.now()), {}); assert.deepEqual(d.x.y, {}); [, a] = await ask('IJV0008', '?all=1'); assert.equal(a.rows.length, 1); assert.ok(a.rows[0].pv); live = true; key = 2; [, a] = await ask('IJV0008'); assert.ok(a.due.every(x => x.n === 0));
});
test('shows one stabiliser trim on the load sheet, the calculator and the data card', () => {
  const src = f => readFileSync(new URL(`gia/js/${f}.js`, import.meta.url), 'utf8').replace(/^'use strict';/m, ''), c = createContext({ localStorage: { getItem: () => null }, setInterval() { }, PAGES: {}, act: {}, num: v => Number(v) || 0, isB738: f => f.type !== 'B77W', crewOf: () => ({ rp: [], fa: [] }), load: () => ({ T: { mzfw: 3e5, mtow: 4e5, mlw: 3e5, cab: [12, 138] }, zfw: 5e4, tow: 27e4, law: 2e5, bag: 0, pw: 80, inc: 0, u: {} }) }); c.window = c;
  runInContext(['data', 'rwydb', 'a330calc', 'b738calc', 'b38m', 'b777calc', 'loadsheet'].map(src).join('\n') + ';this.t=(f)=>trimOf(f)', c);
  const f = { type: 'B77W', ls: { cg: '25' }, tk: { res: { flap: 15, trim: 4.5, in: { r: 0, w: 27e4 } } } }, a = c.t(f); f.ls.cg = '31'; assert.ok(+c.t(f) < +a); f.ls.trim = '4.7'; assert.equal(c.t(f), '4.7'); f.ls = { cg: '' }; f.tk = {}; assert.equal(c.t(f), '');
  for (const n of ['b738', 'b777', 'b738card']) assert.ok(!/R\??\.trim\.toFixed/.test(src(n)), n); // never the value kept from the calculation
});

// a flight along the equator, one waypoint every 15 min at 480 kt, FL350, trip fuel 1000 kg per waypoint
const navFlight = (h, off) => {
  const n = h * 4, mid = 120 / 60, wps = Array.from({ length: n }, (_, i) => ({ id: i === n - 1 ? 'WADD' : i === 0 ? 'TOC' : i === n - 2 ? 'TOD' : 'P' + (i + 1), lat: 0, lon: (i + 1) * mid, ttot: (i + 1) * 900, rem: 3000 + (n - 1 - i) * 1000, fl: 350 }));
  const pos = Array.from({ length: h * 360 + 1 }, (_, i) => { const m = i / 6, e = h * 60; return { created_at: new Date(off + m * 6e4).toISOString(), latitude: 0, longitude: m / 15 * mid, altitude: Math.round(Math.min(35020, m * 2400, (e - m) * 2400)), groundspeed: 480, phase: 6 }; });
  return { pos, d: { departure_time: new Date(off).toISOString(), landing_time: new Date(off + h * 36e5).toISOString(), pirep_data: { takeoffs: [{ fuel: 3000 + n * 1000 + 500, fuel_unit: 'kg' }], landings: [{ fuel: 3500, fuel_unit: 'kg' }] } }, log: { o: { wps, to: { icao: 'WADD' }, f: { tkof: 3000 + n * 1000, trip: n * 1000 } }, f: { fuel: {} } } };
};
test('makes the automatic Nav Log from ACARS in the intervals of the user', async () => {
  const { navAuto } = await import('./worker.mjs'), off = Date.UTC(2026, 11, 29, 1), run = h => { const x = navFlight(h, off); return navAuto(x.pos, x.d, x.log); }, gap = l => l.slice(1).map((x, i) => (x.t - l[i].t) / 6e4), m = l => l.map(x => [x.k || '', x.w || '', Math.round((x.t - off) / 6e4)]);
  assert.deepEqual(run(.75).map(x => x.k), ['Airborne', 'TOC', 'TOD', 'Landed']); assert.ok(Math.max(...gap(run(1.5))) <= 60); assert.ok(Math.max(...gap(run(2.5))) <= 46, String(gap(run(2.5)))); assert.ok(Math.max(...gap(run(5))) <= 31);
  const a = run(5); assert.deepEqual(m(a).filter(x => !x[0]).slice(0, 3), [['', 'P2', 30], ['', 'P4', 60], ['', 'P6', 90]]); assert.ok(a.every((x, i) => !i || x.fob < a[i - 1].fob)); const p4 = a.find(x => x.w === 'P4'); assert.deepEqual([p4.fl, p4.fob, a[0].fob, a.at(-1).fob, a.at(-1).i], [350, 19500, 23500, 3500, 19]);
  const x = navFlight(3.5, off), y = navAuto(x.pos, { ...x.d, pirep_data: {} }, null); assert.ok(y.length > 6 && y.every(r => r.fob === null && r.fl !== null)); // without the EFB and without fuel in ACARS: nothing is made up
  assert.equal(navAuto([], x.d, x.log), undefined);
});
test('gives the bonus only for a Nav Log with an entry at least every hour', async () => {
  const { navMiss, navBonus } = (await import('./gia/js/navlog.js')).default, off = Date.UTC(2026, 11, 29, 1), { wps } = navFlight(3, off).log.o, f = (l, x) => ({ std: off, t: { off, on: off + 108e5 }, log: Object.fromEntries(l.map(i => [i, { ata: off + (i + 1) * 9e5, afob: '9 000', fl: 'FL350' }])), ...x });
  assert.equal(navMiss(f([3, 7]), wps), ''); assert.deepEqual(navBonus(f([3, 7], { aml: { sign: { name: 'x' } } }), wps), [500, 500]); assert.match(navMiss(f([]), wps), /not filled/); assert.match(navMiss(f([3]), wps), /0200 to 0400/); assert.match(navMiss(f([4, 7]), wps), /0100 to 0215/); assert.match(navMiss(f([3, 6]), wps), /0245 to 0400/);
  const g = f([3, 7]); delete g.log[7].fl; assert.match(navMiss(g, wps), /P8 is not complete/); g.log[5] = { ata: off + 54e5 }; assert.match(navMiss(g, wps), /P6 is not complete.*0200 to 0400/); const h = f([3, 7]); h.log[1] = { ata: off + 18e5 }; h.log[9] = { ata: off + 9e6, afob: 5000 }; assert.equal(navMiss(h, wps), ''); /* only some items at other waypoints: no harm */ assert.equal(navMiss(f([3, 7, 11]), wps), ''); assert.deepEqual(navBonus(f([]), wps), [0, 0]); assert.equal(navBonus(f([3, 7], { std: off - 864e5 }), wps), null);
  const far = [wps[3], wps[9], wps[11]], l = { std: off, t: { off, on: off + 108e5 }, log: { 0: { ata: off + 36e5, afob: 9000, fl: 350 }, 1: { ata: off + 9e6, afob: 5000, fl: 350 } } }; assert.equal(navMiss(l, far), ''); // no waypoint in between
});
test('writes the automatic Nav Log to the pilot and to FOQA', async t => {
  const { default: w, amlTick: tick } = await import('./worker.mjs?navlog'), now = Date.UTC(2026, 11, 30, 9), off = now - 4 * 36e5, x = navFlight(3.5, off), iso = m => new Date(m).toISOString(); t.mock.timers.enable({ apis: ['Date'], now });
  const r = { id: 1, pilot_id: 8, aircraft_id: 1, departure_airport_id: 5, arrival_airport_id: 6, callsign: 'GIA415', flight_number: 'GA415', status: 'accepted', off_blocks_time: iso(off - 6e5), on_blocks_time: iso(now - 12e5), created_at: iso(now - 6e4), landing_rate: -150, landing_g: 1.2, fuel_used: 14000, ...x.d };
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => { const p = String(u).replace(/^https:\/\/vamsys\.io(\/api\/v3\/operations)?/, ''); if (p === '/oauth/token') return Response.json({ access_token: 'k', expires_in: 86400 }); if (p.endsWith('/pilot/profile')) return Response.json({ data: { username: 'IJV0001' } });
    return Response.json({ data: p === '/pireps/1/position-reports' ? x.pos : p === '/pireps/1' ? r : p.startsWith('/pireps') ? [r] : p.startsWith('/pilots') ? [{ id: 8, username: 'IJV0008', name: 'A' }] : p === '/airports/5' ? { icao: 'WIII' } : p.startsWith('/airports') ? { icao: 'WADD' } : p.startsWith('/fleet?') ? [{ id: 7, code: 'B738' }] : [{ id: 1, registration: 'PK-GNR' }] }); });
  const fl = { id: 'a', callsign: 'GIA415', no: 'GA415', reg: 'PK-GNR', std: off, t: {}, log: {}, fuel: { out: '', in: '' }, rep: {}, aml: { sign: { name: 'x' } } }, pil = { IJV0008: { e: 'x', k: { 'f:a': [1, JSON.stringify(fl)], 'o:a': [1, JSON.stringify({ from: { icao: 'WIII' }, ...x.log.o })] } } }, lb = new Map(), am = { e: 'x', n: 0, seq: {}, p: {} }; let sf = null;
  const env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', AML: { get: async () => am, put: async () => { }, late() { } }, PILOTS: { get: async i => structuredClone(pil[i] || null), put: async (i, d) => { pil[i] = structuredClone(d); } }, LOGBOOK: { has: async i => lb.has(i), get: async i => structuredClone(lb.get(i) || null), put: async (i, e) => { lb.set(i, structuredClone(e)); }, ids: async () => [...lb.keys()] }, SAFETY: { get: async () => sf, put: async d => { sf = d; } }, ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } };
  for (let i = 0; i < 2; i++) { await tick(env); await new Promise(f => setTimeout(f, 120)); t.mock.timers.setTime(now + (i + 1) * 13e4); }
  const f = JSON.parse(pil.IJV0008.k['f:a'][1]); assert.equal(f.pirep.id, 1); assert.ok(f.auto.length >= 8); assert.deepEqual([f.auto, lb.get(1).f.auto], [sf.r[1].nl, sf.r[1].nl]); assert.deepEqual([sf.r[1].eb, sf.r[1].nv], [[0, 500], undefined]);
  const row = (await (await w.fetch(new Request('http://efb/api/safety', { headers: { Authorization: 'Bearer navlogkey-1' } }), env)).json()).rows[0]; assert.deepEqual([row.eb, row.nl], [[0, 500], undefined]); // the list stays small
});
test('tells Flight Watch which call signs are logged on to Hoppie', async t => {
  const { default: w } = await import('./worker.mjs?hops'); let n = 0, fail = false; t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 28, 9) });
  t.mock.method(globalThis, 'fetch', async (u, o) => { if (String(u).endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } }); const b = Object.fromEntries(o.body); assert.deepEqual([b.type, b.from], ['ping', 'IJVOPS']); n++; if (b.logon === 'v' && fail) return new Response('', { status: 500 }); return new Response(`ok {${(b.logon === 'i' ? ['GIA1', 'GIA2'] : ['GIA2']).filter(c => b.packet.split(' ').includes(c)).join(' ')}}`); });
  const env = { HOPPIE_LOGON: 'i', HOPPIE_LOGON_VATSIM: 'v', INBOX: async () => '[]', ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001'];") } }, ask = async (id, q) => { const r = await w.fetch(new Request('http://efb/api/telex?on=' + q, { headers: { Authorization: 'Bearer hopskey-' + id } }), env); return [r.status, (await r.json()).on]; };
  assert.deepEqual(await ask('IJV0001', 'GIA1,GIA2,GIA3,x y'), [200, { GIA1: ['IVAO'], GIA2: ['IVAO', 'VATSIM'], GIA3: [] }]); await ask('IJV0001', 'GIA1,GIA3'); assert.equal(n, 2); // one ping per network, kept for a minute
  t.mock.timers.setTime(Date.UTC(2026, 11, 28, 9, 2)); fail = true; assert.deepEqual((await ask('IJV0001', 'GIA1,GIA3'))[1], { GIA1: ['IVAO'], GIA3: null }); assert.equal((await ask('IJV0500', 'GIA1'))[0], 403); // no answer is not "off"
});
test('writes the bonus points of the EFB to vAMSYS and keeps all other lines', async t => {
  const { bonStep } = await import('./worker.mjs?bonus'), now = Date.UTC(2026, 11, 30, 9), puts = []; t.mock.timers.enable({ apis: ['Date'], now }); let code = 200;
  const old = [{ name: 'Event', points: 100, type: 'event', id: 7 }, { name: 'TDZ: late', points: -20 }], pir = { 1: { bonus_sum: 80, l: old }, 2: { bonus_sum: 50, l: old }, 3: { bonus_sum: 0, l: [] }, 4: { bonus_sum: null, l: null } };
  t.mock.method(globalThis, 'fetch', async (u, o = {}) => { const p = String(u).replace(/^https:\/\/vamsys\.io(\/api\/v3\/operations)?/, ''); if (p === '/oauth/token') return Response.json({ access_token: 'k', expires_in: 86400 }); const id = p.split('/')[2]; if (o.method === 'PUT') { if (code !== 200) return Response.json({ message: 'insufficient_scope' }, { status: code }); const b = JSON.parse(o.body).points; puts.push([p, b]); pir[id] = { l: b, bonus_sum: b.reduce((s, x) => s + x.points, 0) }; return Response.json({ data: {} }); } return Response.json({ data: { created_at: new Date(now - 36e5).toISOString(), bonus_sum: pir[id].bonus_sum, pirep_data: { bonus_scores: pir[id].l } } }); });
  const r = (id, eb, x) => ({ id, eb, in: now - 4e6, st: 'accepted', bon: 0, ...x }), d = { r: { 1: r(1, [500, 500]), 2: r(2, [500, 0]), 3: r(3, [0, 0]), 4: r(4, [0, 500]), 5: r(5, [500, 500], { st: 'rejected' }), 6: r(6, undefined), 7: r(7, [500, 500], { in: now - 6e5 }) }, w: {} }, env = { VAMSYS_OPS_ID: '1', VAMSYS_OPS_SECRET: 's', VAMSYS_WRITE: 'on', SAFETY: { get: async () => d, put: async () => { } } };
  await bonStep({ ...env, VAMSYS_WRITE: '' }); assert.equal(puts.length, 0); await bonStep(env); const [N, A] = ['EFB: Nav Log every hour (OM-A 13.6.1)', 'EFB: AML signed'];
  assert.deepEqual(puts, [['/pireps/1/bonus-points', [...old, { name: N, points: 500 }, { name: A, points: 500 }]], ['/pireps/4/bonus-points', [{ name: A, points: 500 }]]]); assert.deepEqual([d.r[1].vb, d.r[1].bon, d.r[2].vb, d.r[2].ve], [[500, 500], 1080, undefined, 'the bonus lines in vAMSYS do not add up']);
  await bonStep(env); assert.equal(puts.length, 2); d.r[1].vb = [-1, -1]; await bonStep(env); assert.deepEqual([puts.length, d.r[1].vb], [2, [500, 500]]); // looked at again, nothing twice
  d.r[1].eb = [500, 0]; await bonStep(env); assert.deepEqual(puts[2][1], [...old, { name: N, points: 500 }]); // the signature was withdrawn
  code = 403; d.r[1].eb = [500, 500]; await bonStep(env); assert.match(d.r[1].ve, /403.*insufficient_scope/); assert.deepEqual(d.r[1].vb, [500, 0]);
});

test('named runway intersections: known aerodromes and runway ends, enough runway left, none twice with rwydata.js', async () => {
  const { readFile } = await import('node:fs/promises'), list = async f => (await readFile(new URL('./gia/js/' + f, import.meta.url), 'utf8')).match(/`([\s\S]*)`/)[1].split('\n');
  const db = new Map((await list('rwydb.js')).map(l => l.split('|')).map(q => [q[0], new Map(q.at(-1).split(';').flatMap(r => { const [a, b, len] = r.split(','); return [[a, +len], [b, +len]]; }))])), own = (await list('rwydata.js')).filter(l => /[A-Z]\w*\/\d/.test(l)).map(l => l.slice(0, 4)), l = await list('rwyix.js');
  assert.ok(l.length > 70); for (const q of l) { const [icao, r] = q.split('|'); assert.ok(!own.includes(icao), icao); for (const e of r.split(';')) { const [id, ix] = e.split(','); for (const v of ix.split('+')) { assert.match(v, /^[A-Z]{1,3}\d{0,2}[A-Z]?\/\d+$/); assert.ok(db.get(icao).get(id) - v.split('/')[1] >= 1300, q); } } }
});
test('NOTAMs of the company OFP: year at the start, American numbers, several FIRs', () => {
  const s = readFileSync(new URL('./gia/js/ofppdf.js', import.meta.url), 'utf8'), c = createContext({ act: {}, p2: n => String(n).padStart(2, '0'), iso: d => new Date(d).toISOString().slice(0, 10) });
  runInContext(s.slice(0, s.indexOf('function parseOfp(')) + ';globalThis.run = pdfNav;', c);
  const r = c.run(['-  WIII  A0001/26 01JAN1600 2027-20JAN2330 2027', '    RWY CLSD', '-  WIII  A0002/27 01JAN1014-01JAN1400', '    TWY CLSD', '-  PHNL  A0003/26 (12/007) 14DEC2228-16JUN0300 2027', '    TEST', '-  WIII  A0004/23 07SEP0000-PERM', '    TEST',
    'NO SIGMET REPORTS', '-  WIIF  WAAF WSJC A0005/26 29OCT0000-21JAN2359 2027', '    TEST'], Date.UTC(2026, 11, 31, 20), ['WIIF']);
  assert.equal(r.apt.WIII.map(n => [n.id, n.from, n.to].join()).join(' '), 'A0001/26,2701011600,2701202330 A0002/27,2701011014,2701011400 A0004/23,2309070000,PERM');
  assert.equal(r.apt.PHNL[0].to, '2706160300'); assert.equal(r.firs.WIIF[0].id, 'A0005/26');
});
