// Docker runtime of the new EFB: serves home/ and gia/ from memory and gives every request to worker.mjs, the same code as on Cloudflare Pages.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { access, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { runInNewContext } from 'node:vm';
import worker, { amlTick, rwyTick } from './worker.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const files = new Map(); // only what is in this map can be served, so a path can never leave the two folders
for (const [dir, base] of [['home', '/'], ['gia', '/gia/']]) {
  const root = join(import.meta.dirname, dir);
  for (const e of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!e.isFile() || /\.pdf$/i.test(e.name)) continue; // no PDF is ever given out
    const file = join(e.parentPath, e.name), body = readFileSync(file), type = TYPES[extname(file)] || 'application/octet-stream';
    files.set(base + file.slice(root.length + 1).replaceAll('\\', '/'), { body, zip: /text|svg/.test(type) ? gzipSync(body) : null, type, etag: `W/"${createHash('sha256').update(body).digest('hex').slice(0, 20)}"` });
  }
}

function asset(req) { // the worker also asks with a plain URL
  const path = new URL(req.url ?? req).pathname, h = req.headers ?? new Headers();
  if (path === '/gia') return new Response(null, { status: 301, headers: { Location: '/gia/' } });
  const hit = files.get(path.endsWith('/') ? path + 'index.html' : path) || files.get(path + '.html'), f = hit || files.get('/404.html');
  const headers = { 'Content-Type': f.type, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding', ...(hit ? { ETag: f.etag } : {}) };
  if (hit && h.get('If-None-Match') === f.etag) return new Response(null, { status: 304, headers });
  const zip = f.zip && /\bgzip\b/.test(h.get('Accept-Encoding') || '');
  return new Response(zip ? f.zip : f.body, { status: hit ? 200 : 404, headers: zip ? { ...headers, 'Content-Encoding': 'gzip' } : headers });
}

// parking stands and their log on the volume. A file that cannot be written only costs the log: pilots still get their stand
const stFile = () => join(process.env.DATA_DIR || '/var/lib/ijv-efb-next', 'stands.json'); let stands = null, stJob = Promise.resolve();
const STANDS = {
  get: async k => JSON.parse((stands ??= JSON.parse(await readFile(stFile(), 'utf8').catch(e => { if (e.code === 'ENOENT') return '{}'; throw e; })))[k] ?? 'null'),
  put: (k, v) => stJob = stJob.then(async () => { (stands ??= {})[k] = v; await writeFile(stFile() + '.tmp', JSON.stringify(stands)); await rename(stFile() + '.tmp', stFile()); }).catch(e => console.error('stands', e))
};
// staff inbox of the current EFB (its volume, read only). No file: no telex yet
const INBOX = () => readFile('/var/lib/ijv-acars/.inbox.json', 'utf8').catch(e => { if (e.code === 'ENOENT') return '[]'; throw new Error('The telex inbox cannot be read'); });
// aircraft database of OCC on its own volume. data/ijv-aircraft.json is only the start: it is read as long as OCC has never saved a change
const acFile = () => join(process.env.DATA_DIR || '/var/lib/ijv-efb-next', 'aircraft.json');
const AIRCRAFT = {
  get: async () => { // an airline that the saved file does not have yet is taken from the start file (Pelita Air, 2027-01-02)
    const seed = JSON.parse(await readFile(join(import.meta.dirname, 'data/ijv-aircraft.json'), 'utf8')).ac, l = JSON.parse(await readFile(acFile(), 'utf8').catch(e => { if (e.code === 'ENOENT') return 'null'; throw e; }))?.ac; if (!l) return seed;
    return [...l, ...seed.filter(a => a.airline !== 'GIA' && !l.some(x => x.airline === a.airline || x.reg === a.reg))];
  },
  put: async ac => { const f = acFile(); await writeFile(f + '.tmp', JSON.stringify({ v: 2, ac })); await rename(f + '.tmp', f); } // never half a file
};
// data of each pilot (flights, AML, settings), one file per IJV ID on the volume
const piFile = id => join(process.env.DATA_DIR || '/var/lib/ijv-efb-next', 'pilots', id + '.json');
const PILOTS = {
  get: async id => JSON.parse(await readFile(piFile(id), 'utf8').catch(e => { if (e.code === 'ENOENT') return 'null'; throw e; })),
  put: async (id, d) => { const f = piFile(id); await mkdir(join(f, '..'), { recursive: true }); await writeFile(f + '.tmp', JSON.stringify(d), { mode: 0o600 }); await rename(f + '.tmp', f); }
};
// AML of all aircraft in one file, kept in memory. get hands it over and put gives it back, so after an error the file is read again
// shortcut: the whole file is written after each change; split it by aircraft when it grows beyond some 10 MB
const amFile = () => join(process.env.DATA_DIR || '/var/lib/ijv-efb-next', 'aml.json'), { amlLate, amlHard } = runInNewContext(readFileSync(join(import.meta.dirname, 'gia/js/amldb.js'), 'utf8') + ';({ amlLate, amlHard })'); let aml = null;
const AML = {
  get: async () => { const d = aml ?? JSON.parse(await readFile(amFile(), 'utf8').catch(e => { if (e.code === 'ENOENT') return 'null'; throw e; })); aml = null; return d; },
  put: async (d, save) => { if (save) { await writeFile(amFile() + '.tmp', JSON.stringify(d), { mode: 0o600 }); await rename(amFile() + '.tmp', amFile()); } aml = d; },
  late: p => amlLate({ pages: [p] }), hard: p => amlHard(p)
};
// logbook: one packed file per PIREP, kept for good (some 30 to 100 kB each)
const loFile = i => join(process.env.DATA_DIR || '/var/lib/ijv-efb-next', 'logbook', Number(i) + '.json.gz');
const LOGBOOK = {
  ids: async () => (await readdir(join(loFile(0), '..')).catch(e => { if (e.code === 'ENOENT') return []; throw e; })).map(f => parseInt(f)).filter(Boolean),
  has: i => access(loFile(i)).then(() => true, () => false),
  get: async i => { const b = await readFile(loFile(i)).catch(e => { if (e.code === 'ENOENT') return null; throw e; }); return b && JSON.parse(gunzipSync(b)); },
  put: async (i, d) => { const f = loFile(i); await mkdir(join(f, '..'), { recursive: true }); await writeFile(f + '.tmp', gzipSync(JSON.stringify(d)), { mode: 0o600 }); await rename(f + '.tmp', f); }
};
// FOQA: all records in one file, kept in memory like the AML
const saFile = () => join(process.env.DATA_DIR || '/var/lib/ijv-efb-next', 'safety.json'); let saf = null;
const SAFETY = {
  get: async () => { const d = saf ?? JSON.parse(await readFile(saFile(), 'utf8').catch(e => { if (e.code === 'ENOENT') return 'null'; throw e; })); saf = null; return d; },
  put: async (d, save) => { if (save) { await writeFile(saFile() + '.tmp', JSON.stringify(d), { mode: 0o600 }); await rename(saFile() + '.tmp', saFile()); } saf = d; }
};
// company routes of OCC: one file that staff bring in
const roFile = () => join(process.env.DATA_DIR || '/var/lib/ijv-efb-next', 'routes.json');
const ROUTES = {
  get: async () => JSON.parse(await readFile(roFile(), 'utf8').catch(e => { if (e.code === 'ENOENT') return 'null'; throw e; })),
  put: async d => { await writeFile(roFile() + '.tmp', JSON.stringify(d), { mode: 0o600 }); await rename(roFile() + '.tmp', roFile()); }
};
// company NOTAMs of vAMSYS and the settings of staff for them
const noFile = () => join(process.env.DATA_DIR || '/var/lib/ijv-efb-next', 'notams.json');
const NOTAMS = {
  get: async () => JSON.parse(await readFile(noFile(), 'utf8').catch(e => { if (e.code === 'ENOENT') return 'null'; throw e; })),
  put: async d => { await writeFile(noFile() + '.tmp', JSON.stringify(d), { mode: 0o600 }); await rename(noFile() + '.tmp', noFile()); }
};
// which pilot has confirmed which company NOTAM, and when
const ackFile = () => join(process.env.DATA_DIR || '/var/lib/ijv-efb-next', 'notam-acks.json');
const ACKS = {
  get: async () => JSON.parse(await readFile(ackFile(), 'utf8').catch(e => { if (e.code === 'ENOENT') return 'null'; throw e; })),
  put: async d => { await writeFile(ackFile() + '.tmp', JSON.stringify(d), { mode: 0o600 }); await rename(ackFile() + '.tmp', ackFile()); }
};
// runway ends of OurAirports, renewed by rwyTick
const rwFile = () => join(process.env.DATA_DIR || '/var/lib/ijv-efb-next', 'runways.json'); let rwys;
const RUNWAYS = {
  get: async () => rwys ??= JSON.parse(await readFile(rwFile(), 'utf8').catch(e => { if (e.code === 'ENOENT') return 'null'; throw e; })),
  put: async d => { await writeFile(rwFile() + '.tmp', JSON.stringify(d)); await rename(rwFile() + '.tmp', rwFile()); rwys = d; }
};
const env = { ...process.env, ...(process.env.SIMBRIEF_API_KEY ? { SIMBRIEF_SIGN: t => createHash('md5').update(process.env.SIMBRIEF_API_KEY + t).digest('hex') } : {}), ROUTES, NOTAMS, ACKS, RUNWAYS, SAFETY, LOGBOOK, INBOX, AIRCRAFT, PILOTS, AML, ASSETS: { fetch: async r => asset(r) }, STANDS };

const wx = new Map(); // Node ignores the Cloudflare cache options of worker.mjs, so the weather answers are kept here
async function weather(req) {
  const q = new URL(req.url), key = [q.pathname, ...['k', 'id', 'd', 'r', 'f', 'lv'].map(k => q.searchParams.get(k) || '')].join('|');
  let e = wx.get(key);
  if (!e || e.until < Date.now()) {
    e = { until: Infinity, res: worker.fetch(req, env).then(async r => ({ status: r.status, headers: [...r.headers], body: await r.arrayBuffer() })) };
    wx.set(key, e); if (wx.size > 200) wx.delete(wx.keys().next().value);
    try { const r = await e.res; if (r.status === 400) wx.delete(key); e.until = Date.now() + (+r.headers.find(([k]) => k === 'cache-control')?.[1].match(/max-age=(\d+)/)?.[1] || 30) * 1000; } catch (x) { wx.delete(key); throw x; } // no data: not again for 30 s
  }
  const r = await e.res; return new Response(r.body, r);
}

export const server = createServer(async (req, res) => {
  try {
    const read = req.method === 'GET' || req.method === 'HEAD', most = /^\/api\/(state|aml|routes)$/.test(req.url) ? 4e6 : 65536, chunks = []; let size = 0;
    if (!read && req.method !== 'POST') { res.writeHead(405).end(); return; }
    for await (const c of req) { if ((size += c.length) > most) { res.writeHead(413, { Connection: 'close' }).end(); return; } chunks.push(c); }
    const url = 'http://efb/' + req.url.replace(/^\/+/, ''), headers = Object.entries(req.headers).filter(([, v]) => typeof v === 'string');
    const q = new Request(url, { method: req.method, headers, body: read ? undefined : Buffer.concat(chunks) });
    const r = await (req.method === 'GET' && /^\/gia\/(wxdata|wx\.php)$/.test(new URL(url).pathname) ? weather(q) : worker.fetch(q, env));
    res.writeHead(r.status, { ...Object.fromEntries(r.headers), 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN' });
    res.end(req.method === 'HEAD' ? undefined : Buffer.from(await r.arrayBuffer()));
  } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  server.listen(process.env.PORT || 8080); setInterval(amlTick, 60000, env); // AOG to vAMSYS
  rwyTick(env); setInterval(rwyTick, 6e5, env); // runway data at every AIRAC cycle
  process.on('SIGTERM', () => process.exit());
}
