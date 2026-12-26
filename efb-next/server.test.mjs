import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { server } from './server.mjs';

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
