import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { server } from './server.mjs';
import worker from './worker.mjs';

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
test('lets its own pages show the manuals in a frame', async () => {
  assert.equal((await fetch(at + '/gia/docs/OM-A.pdf')).headers.get('x-frame-options'), 'SAMEORIGIN');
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
