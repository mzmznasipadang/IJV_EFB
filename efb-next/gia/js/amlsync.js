// The AML database (amldb.js) is shared: the server keeps the pages of all aircraft (/api/aml), pilots and MCC see the same. Used by vGIA and the home page, after amldb.js and sync.js.
// The copy in this browser works offline. In the copy: rev = number of each page on the server, q = groups of pages that were changed here and wait to be sent, n = last change that is known,
// full = aircraft whose closed pages are here too (staff have all), e = mark of the server database, id = pilot, fleet = aircraft of vAMSYS (all for staff, only those out of service for pilots). Pages of one decision are sent together. When somebody else was faster, the server keeps that one.
'use strict';
const AMLNET = (() => {
  const url = (/\/gia\//.test(location.pathname) ? '../' : '') + 'api/aml', open = p => p.st === 'hil' || p.st === 'review' || p.st === 'shop', read = () => amlParse(localStorage.getItem(AMLKEY)), write = d => localStorage.setItem(AMLKEY, JSON.stringify(d));
  const note = (d, ids) => { d.q ??= []; const hit = d.q.filter(g => g.some(i => ids.includes(i))); d.q = [...d.q.filter(g => !hit.includes(g)), [...new Set([...hit.flat(), ...ids])]]; };
  function start(id) { // first contact: pages that were written before the server had an AML are sent too, the oldest first
    let d = read(); if (d.id && d.id !== id) d = amlNew(); if (d.id && d.q) return d;
    Object.assign(d, { id, e: '', n: 0, all: false, rev: {}, full: [], q: [] }); for (const p of [...d.pages].sort((a, b) => a.at - b.at)) note(d, p.cl?.id ? [p.id, p.cl.id] : [p.id]); write(d); return d;
  }
  async function step() {
    const id = SYNC.me(); if (!id || !api.on()) return; let news = false, lost = false;
    for (let i = 0; i < 60; i++) {
      const d = start(id), by = new Map(d.pages.map(p => [p.id, p])), put = [], sent = new Map(); let size = 0;
      if (d.e) for (const g of d.q) { const l = g.filter(x => by.has(x)).map(x => [d.rev[x] || 0, by.get(x)]), n = JSON.stringify(l).length; if (put.length && size + n > 3e5) break; put.push(l); size += n; for (const [, p] of l) sent.set(p.id, JSON.stringify(p)); }
      const groups = d.q.slice(0, put.length), regs = d.all || !d.e ? [] : [...new Set(api.regs().filter(Boolean))].filter(r => !d.full.includes(r)).slice(0, 10);
      const r = await fetch(url, { method: 'POST', cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key(), 'Content-Type': 'application/json' }, body: JSON.stringify({ e: d.e, n: d.n, all: d.all, regs, put, f: d.fleet?.v || '' }), signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('aml ' + r.status); const j = await r.json(), c = read(); if (j.id !== id || SYNC.me() !== id || c.id !== id) return; // c: the copy may have changed in the meantime
      if (j.redo) { sent.clear(); c.rev = {}; }
      const no = new Set(j.no.flatMap(k => groups[k])), m = new Map(c.pages.map(p => [p.id, p])), same = x => sent.has(x) && !no.has(x) && m.has(x) && JSON.stringify(m.get(x)) === sent.get(x);
      c.q = c.q.map(g => g.filter(x => m.has(x) && !no.has(x) && !same(x))).filter(g => g.length); const wait = new Set(c.q.flat()); if ([...no].some(x => d.rev[x])) lost = true;
      for (const x of no) if (!wait.has(x)) { m.delete(x); delete c.rev[x]; }
      if (j.fresh) { for (const x of m.keys()) if (!wait.has(x) && !sent.has(x)) m.delete(x); c.full = []; }
      for (const [n, p] of j.pages) { if (!wait.has(p.id)) m.set(p.id, p); else if (!sent.has(p.id)) continue; c.rev[p.id] = n; } // changed here again while it was sent: only the number is taken over
      if (!j.fresh) c.full = [...c.full, ...regs].slice(-10); Object.assign(c, { e: j.e, n: j.n, all: j.all, seq: j.seq });
      const done = [...m.values()].filter(p => !open(p) && !wait.has(p.id)).sort((a, b) => b.at - a.at), drop = new Set((c.all ? done.slice(1500) : done.filter(p => !c.full.includes(p.reg))).map(p => p.id));
      c.pages = [...m.values()].filter(p => !drop.has(p.id)).sort((a, b) => a.at - b.at); for (const x in c.rev) if (!m.has(x) || drop.has(x)) delete c.rev[x];
      if (j.fleet) c.fleet = j.fleet; write(c); api.ok = Date.now(); if (j.pages.length || no.size || j.fleet) news = true;
      if (!(j.fresh && (c.q.length || !c.all && api.regs().some(Boolean))) && !(put.length && c.q.length)) break;
    }
    if (lost) toast('Somebody else changed this AML page first. Check it again.'); if (news) api.load();
  }
  let job = null, timer = 0, next = false;
  function run() { // one at a time, also between the windows of this browser
    if (!SYNC.me() || !navigator.onLine) return Promise.resolve(); if (job) { next = true; return job; }
    return job = navigator.locks.request('ijv-aml-sync', step).catch(e => { console.warn('aml', e.message); }).finally(() => { job = null; if (next) { next = false; api.touch(); } });
  }
  const api = {
    ok: 0, on: () => true, regs: () => [], load() { }, note, run, me: () => SYNC.me(), // on, regs and load are set by the page
    wait: ids => !!SYNC.me() && (amlDb().q || []).some(g => g.some(i => ids.includes(i))), // not sent yet
    touch() { clearTimeout(timer); timer = setTimeout(run, 300); }
  };
  setInterval(() => { if (!document.hidden) run(); }, 30000); window.addEventListener('online', run); document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
  return api;
})();
