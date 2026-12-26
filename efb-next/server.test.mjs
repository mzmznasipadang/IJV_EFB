import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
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
  const online = { ivao: ['GIA714', 'GIA1'], vatsim: ['GIA1'] }, sent = []; let polls = 0;
  t.mock.method(globalThis, 'fetch', async (u, o) => {
    if (u.endsWith('/pilot/profile')) return Response.json({ data: { username: o.headers.Authorization.split('-')[1] } });
    assert.ok(u.includes('hoppie')); const b = Object.fromEntries(o.body);
    if (b.type === 'ping') return new Response(`ok {${online[b.logon].filter(c => c === b.packet).join(' ')}}`);
    if (b.type === 'poll') { polls++; if (b.from !== 'OCC') return new Response(b.logon === 'ivao' ? `ok {GIA714 telex {FOR ${b.from}}}` : 'ok'); return new Response(b.logon === 'ivao' ? 'ok {GIA714 telex {HELLO OCC}} {GIA714 cpdlc {/data2/1//Y/X}}' : 'ok'); }
    sent.push([b.logon, b.to, b.packet, b.from]); return new Response('ok');
  });
  const env = { HOPPIE_LOGON: 'ivao', HOPPIE_LOGON_VATSIM: 'vatsim', ASSETS: { fetch: async () => new Response("const STAFF = ['IJV0001', 'IJV0002'];") } };
  const ask = (id, q = '', body, e = env) => worker.fetch(new Request('http://efb/api/telex' + q, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer telextest-' + id }, body: body && JSON.stringify(body) }), e);
  assert.equal((await ask('IJV0001', '', undefined, { ...env, HOPPIE_LOGON: '', HOPPIE_LOGON_VATSIM: '' })).status, 503);
  assert.equal((await ask('IJV0009')).status, 403); assert.equal((await ask('IJV0009', '', { to: 'GIA714', text: 'X' })).status, 403);
  const [a, b] = await Promise.all(['IJV0001', 'IJV0002'].map(id => ask(id, '', { to: 'GIA714', text: 'Safe flight\n' + id }))); assert.deepEqual([a.status, b.status], [200, 200]);
  const [x, y] = await Promise.all(['IJV0001', 'IJV0002'].map(async id => (await ask(id)).json())); assert.deepEqual(x.data, y.data); assert.equal(polls, 2); // once for each network
  assert.deepEqual(x.data.map(m => [m.out, m.text, m.net, m.by]).sort(), [[false, 'HELLO OCC', 'IVAO', undefined], [true, 'SAFE FLIGHT IJV0001', 'IVAO', 'IJV0001'], [true, 'SAFE FLIGHT IJV0002', 'IVAO', 'IJV0002']]);
  assert.equal((await ask('IJV0001', '', { to: 'GIA9', text: 'X' })).status, 409); // not online
  assert.equal((await ask('IJV0001', '', { to: 'GIA1', text: 'X' })).status, 409); // on both networks
  assert.equal((await ask('IJV0001', '', { to: 'GIA1', text: 'X', net: 'VATSIM' })).status, 200); assert.deepEqual(sent.at(-1), ['vatsim', 'GIA1', 'X', 'OCC']); assert.equal(sent.length, 3);
  assert.equal((await ask('IJV0001', '', { to: 'gia 1', text: 'X' })).status, 400);
  assert.equal((await ask('IJV0002', '', { to: 'GIA714', text: 'X', st: 'JKTMOGA' })).status, 200); assert.equal(sent.at(-1)[3], 'JKTMOGA'); // own sender name
  for (const st of ['IJVOPS', 'GIA714', 'A B', 'X']) assert.equal((await ask('IJV0002', '', { to: 'GIA714', text: 'X', st })).status, 400, st);
  const now = Date.now(); t.mock.method(Date, 'now', () => now + 80000); const z = await (await ask('IJV0001')).json(); // the answer to that name reaches all staff
  assert.ok(z.data.some(m => !m.out && m.st === 'JKTMOGA' && m.text === 'FOR JKTMOGA'));
});
