// Flights, roster and settings of the pilot on the server (/api/state), so that every device shows the same after the sign-in with vAMSYS.
// Used by the home page and by vGIA. The browser keeps its copy and works offline. The AML is shared by all: gia/js/amlsync.js. Each part (settings, one flight ...) has a number on the
// server that grows with every change: only changed parts travel, and when two devices have changed the same part, the first one that was saved stays. A flight is joined field by field, so that PC and tablet can be used side by side.
'use strict';
const SYNC = (() => {
  const META = 'ijv-sync-1', HK = 'ijv-home-1', GK = 'vgia-efb-1', AK = 'ijv-aml-1', RK = 'ijv-roster-1', PREF = ['src', 'sb', 'theme', 'occTheme', 'mccTheme'], url = /\/gia\//.test(location.pathname) ? '../api/state' : 'api/state';
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, write = (k, v) => localStorage.setItem(k, JSON.stringify(v)), str = JSON.stringify;
  const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36); };
  const obj = x => x && typeof x === 'object' && !Array.isArray(x);
  // b = last common state, l = this device, s = server. Changes of both are kept; the same field changed twice: the server. The load sheet is taken as a whole, because its signature belongs to its numbers
  function join(b, l, s, top) {
    if (str(l) === str(b)) return s; if (str(s) === str(b)) return l; if (!obj(l) || !obj(s)) return s; b = obj(b) ? b : {}; const o = { ...s };
    for (const k of new Set([...Object.keys(b), ...Object.keys(l)])) { const v = top && k === 'ls' ? (str(s[k]) === str(b[k]) ? l[k] : s[k]) : join(b[k], l[k], s[k]); if (v === undefined) delete o[k]; else o[k] = v; }
    return o;
  }
  const me = () => { const h = read(HK); return h?.how === 'va' && VA.linked() ? String(h.code || '').toUpperCase().replace(/\s/g, '') : ''; };
  // h preferences, g vGIA without flights, f:id flight, o:id its flight plan, r roster
  function parts(id) {
    const p = {}, h = read(HK), g = read(GK), r = read(RK)?.[id];
    if (h?.src) p.h = str(Object.fromEntries(PREF.filter(k => h[k] != null).map(k => [k, h[k]])));
    if (g?.flights) { const { flights, view, ...rest } = g; p.g = str(rest); for (const [i, f] of Object.entries(flights)) { const { o, ...x } = f; p['f:' + i] = str(x); p['o:' + i] = str(o); } }
    if (r) p.r = str(r); return [p, { f: !!g?.flights, o: !!g?.flights }];
  }
  function apply(id, get, known) {
    const has = k => Object.keys(get).some(x => k.includes(x[0])), val = k => get[k]?.[1] ? JSON.parse(get[k][1]) : null;
    if (val('h')) { const h = read(HK) || {}, n = val('h'); if (n.src !== h.src || n.sb !== h.sb) h.ofp = h.va = null; write(HK, { ...h, ...n }); }
    if (has('gfo')) {
      let g = read(GK) || { v: 1, flights: {} }; const n = val('g');
      if (n) { if (!known.g) { n.set = { ...n.set }; for (const [k, v] of Object.entries(g.set || {})) n.set[k] ||= v; if (g.lib && n.lib) n.lib.read = { ...g.lib.read, ...n.lib.read }; } g = { ...n, view: g.view ?? null, flights: g.flights || {} }; }
      for (const k in get) if (/^[fo]:/.test(k)) { const i = k.slice(2), v = val(k); if (!v) { if (k[0] === 'f') delete g.flights[i]; } else if (k[0] === 'f') g.flights[i] = { ...v, o: g.flights[i]?.o }; else if (g.flights[i] || val('f:' + i)) g.flights[i] = { ...g.flights[i], o: v }; }
      for (const i in g.flights) if (!g.flights[i].o || !g.flights[i].id) delete g.flights[i]; write(GK, g);
    }
    if (val('r')) write(RK, { ...read(RK), [id]: val('r') });
  }
  async function step(force, ask) {
    const id = me(); if (!id) return; let m = read(META), news = false;
    if (m && m.id !== id) { localStorage.removeItem(GK); localStorage.removeItem(AK); write(HK, { ...read(HK), src: '', sb: '', ofp: null, va: null }); m = null; news = true; } // another pilot used this browser; those data are in their account
    m ||= { id, e: '', k: {} }; m.b ||= {}; const busy = () => !force && !news && api.busy();
    for (let i = 0; i < 60; i++) {
      const [p, there] = parts(id), put = {}, sum = {}; let size = 0, more = false;
      for (const k in m.k) if (!(k in p) && m.k[k][1] && k !== 'h') if (there[k[0]] && k[1] === ':') put[k] = null; else delete m.k[k]; // removed by the pilot, or this browser has lost its copy
      for (const k in p) { sum[k] = hash(p[k]); if (m.k[k]?.[1] === sum[k]) { if (k[0] === 'f') m.b[k] ??= p[k]; continue; } if (size > 4e5) { more = true; break; } put[k] = p[k]; size += p[k].length; }
      if (!ask && !Object.keys(put).length) break; ask = false;
      const body = str({ e: m.e, k: Object.fromEntries(Object.entries(m.k).map(([k, v]) => [k, v[0]])), put: m.e ? put : {} });
      const r = await fetch(url, { method: 'POST', cache: 'no-store', headers: { Authorization: 'Bearer ' + await VA.key(), 'Content-Type': 'application/json' }, body, keepalive: document.hidden && body.length < 6e4, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('state ' + r.status); const j = await r.json(); if (j.id !== id || me() !== id) return;
      const first = j.e !== m.e, get = Object.keys(j.get).length; if (first) { if (get && busy()) return; m = { id, e: j.e, k: {}, b: {} }; }
      for (const k in j.k) { m.k[k] = [j.k[k], put[k] === null ? 0 : sum[k]]; if (k[0] === 'f') m.b[k] = put[k] ?? undefined; }
      if (get && !busy()) {
        const cur = parts(id)[0], use = { ...j.get };
        for (const k in j.get) { const s = j.get[k][1], b = m.b[k]; m.k[k] = [j.get[k][0], s === null ? 0 : hash(s)]; if (k[0] !== 'f') continue; if (s && b && cur[k] && cur[k] !== b) { const x = str(join(JSON.parse(b), JSON.parse(cur[k]), JSON.parse(s), true)); if (x !== s) { use[k] = [j.get[k][0], x]; more = true; } } m.b[k] = s ?? undefined; }
        apply(id, use, m.k); news = true;
      }
      for (const k in m.b) if (!(k in m.k) || !m.k[k][1]) delete m.b[k];
      write(META, m); api.ok = Date.now(); if (!more && !first) break;
    }
    if (news) api.load();
  }
  // v166 kept the printed text and the names of an OFP PDF for a short time: they are removed before anything goes to the server
  function clean() {
    const g = read(GK), l = Object.values(g?.flights || {}).filter(f => f.o?.raw); if (!l.length) return false;
    for (const f of l) { const n = String(f.o.cap0 || '').toUpperCase(), is = x => !!x && String(x).toUpperCase() === n; if (is(f.cpt)) delete f.cpt; for (const x of [f.sign, f.ls?.sign, f.rep?.sign]) if (is(x?.name)) x.name = g.set?.name || ''; if (f.ls && is(f.ls.chk)) delete f.ls.chk; if (f.crew) delete f.crew.dx; delete f.o.raw; delete f.o.cap0; f.o.dx = f.o.cpt = ''; }
    write(GK, g); return true;
  }
  const cleaned = clean(); let job = null, timer = 0, next = false;
  function run(force, ask) { // one at a time, also between the windows of this browser
    if (!me() || !navigator.onLine) return Promise.resolve(); if (job) { next = true; return job; }
    return job = navigator.locks.request(META, () => step(force, ask)).catch(e => { console.warn('sync', e.message); }).finally(() => { job = null; if (next) { next = false; api.touch(); } });
  }
  const api = {
    cleaned, me, ok: 0, busy: () => false, load() { }, // set by the page: is the pilot typing, and new data has come
    touch() { clearTimeout(timer); timer = setTimeout(() => run(false, false), 800); }, // after every change
    first: () => Promise.race([run(true, true), new Promise(r => setTimeout(r, 10000))]), // before the page asks the pilot for anything
    again() { const m = read(META); if (m?.k) { delete m.k.h; write(META, m); } } // new sign-in: the last preferences are read again
  };
  setInterval(() => { if (!document.hidden) run(false, true); }, 20000); window.addEventListener('online', () => run(false, true));
  document.addEventListener('visibilitychange', () => { clearTimeout(timer); run(false, !document.hidden); });
  return api;
})();
