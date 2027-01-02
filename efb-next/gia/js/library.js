// Library: Dashboard, Unread, Op. Critical, Documents, Recent, with open documents in tabs.
'use strict';
// The manuals are given to signed-in members only (/api/doc) and shown as pages in the EFB, never as a file (user, 2026-12-27). On localhost in test mode they come from the folder docs
let IDX = {}; const DOCH = {};
async function docGet(id) {
  const r = SYNC.me() ? await fetch('../api/doc?id=' + id, { headers: { Authorization: 'Bearer ' + await VA.key() } }) : LOCALHOST ? await fetch(id === 'index' ? 'docs/index.js' : `docs/${id}.html`) : null;
  if (!r?.ok) throw new Error(!r || r.status === 403 ? 'Sign in with vAMSYS to read the manuals.' : 'The manual cannot be loaded at the moment. Open it again later.'); return r.text();
}
async function docIndex() { // contents and search text of all manuals
  if (docIndex.on || docIndex.ok) return; docIndex.on = true;
  try { const t = await docGet('index'); IDX = Object.fromEntries(JSON.parse(t.slice(t.indexOf('=') + 1).trim().replace(/;$/, '')).map(d => [d.id, d])); docIndex.ok = true; docIndex.err = ''; } catch (e) { docIndex.err = /^(Sign|The man)/.test(e.message) ? e.message : 'No connection.'; }
  docIndex.on = false; if (page === 'library') render(); else header();
}
const docs = () => DOCS.filter(d => airl() !== 'PAS' /* the manuals of vPAS are not written yet, those of vGIA do not apply */ && (!d.staff || IDX[d.id])).map(d => ({ ...d, rev: IDX[d.id]?.ed ? `${IDX[d.id].ed}.${IDX[d.id].rev}` : IDX[d.id]?.rev ?? '–', rl: IDX[d.id]?.ed ? `Ed ${IDX[d.id].ed} Rev ${IDX[d.id].rev}` : `Rev ${IDX[d.id]?.rev ?? '–'}`, // manuals with editions: read is kept as edition.revision
  date: IDX[d.id]?.date ?? '', ok: !!IDX[d.id] }));
const unread = () => docs().filter(d => d.ok && d.must && S.lib.read[d.id] !== String(d.rev));
async function docShow(id) { // the manual builds its own pages; here it is fitted to the width and opened at the page
  const o = $('#pdf'); if (!o) return; let h; try { h = DOCH[id] ??= await docGet(id); } catch (e) { if (o.isConnected) o.outerHTML = `<p class="bad" style="padding:16px">${esc(/^(Sign|The man)/.test(e.message) ? e.message : 'No connection.')}</p>`; return; }
  if (!o.isConnected) return;
  o.onload = () => {
    const d = o.contentDocument; if (!d?.querySelector('.page')) return; const s = d.createElement('style'); s.textContent = '@media screen{body{background:#5c6670}.page{margin:0 auto 10px;background:#fff}}@media print{body{zoom:1!important}}'; d.head.append(s); noPrint(d);
    d.addEventListener('click', ev => { const a = ev.target.closest('a[href^="#"]'); if (a) { ev.preventDefault(); d.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)))?.scrollIntoView(); } });
    const w = d.querySelector('.page').offsetWidth, fit = () => { if (o.clientWidth) d.body.style.zoom = Math.min(1.5, (o.clientWidth - 18) / w); }; fit(); new ResizeObserver(fit).observe(o); docGo();
  };
  o.srcdoc = h.replace('<meta charset="utf-8">', '$&<meta name="format-detection" content="telephone=no,date=no,address=no,email=no"><meta name="chrome" content="nointentdetection">'); // Safari and Chrome on the iPad take rows of figures for telephone numbers
}
const docGo = () => $('#pdf')?.contentDocument?.querySelectorAll('.page')[(U.pdfPage || 1) - 1]?.scrollIntoView();
const LV = [['Dashboard', 'Dashboard'], ['Unread', 'Unread'], ['Critical', 'Op. Critical'], ['NOTAM', 'Company NOTAM'], ['Documents', 'Documents'], ['Recent', 'Recent']];
function docTile(d) { const un = unread().some(x => x.id === d.id); return `<button class="doc" data-a="docOpen" data-id="${esc(d.id)}"><div class="row sb"><b>${esc(d.title)}</b><span>${d.crit ? '<span class="pill warn">Critical</span> ' : ''}${un ? '<span class="bdg">New</span>' : ''}</span></div><div class="sm mu">${esc(d.rl)} · ${esc(d.date)} · ${esc(d.cat)}</div></button>`; }
const docList = (l, e) => l.length ? `<div style="display:grid;gap:8px">${l.map(docTile).join('')}</div>` : `<p class="mu">${e}</p>`;
// ---- Company NOTAM (user, 2026-12-28): all NOTAMs of the staff, each one to be confirmed. The button works when the end of the text has been on the screen ----
const ntDay = ms => ms ? dmy(ms) : 'further notice', ntSeen = {};
async function ntLoad(force) { try { const o = NT.d; await cnData(force); if (o === NT.d) return; } catch { } if (page === 'library' && U.lib === 'NOTAM') render(); else header(); }
function ntList() {
  const d = NT.d; if (!d) return `<div class="wrap"><p class="mu" role="status">${NT.err || (typeof VA !== 'undefined' && VA.linked() ? 'Loading the NOTAMs…' : 'Sign in with vAMSYS to read the company NOTAMs.')}</p></div>`;
  const all = d.l.filter(n => cnMine(n, d.set)).sort((a, b) => b.id - a.id), valid = all.filter(n => !cnOver(n)), old = all.filter(n => cnOver(n)), open = new Set(cnOpen(d).map(n => n.id));
  const row = n => { const at = cnAck(n, d), r = cnRule(n, d.set); return `<button class="doc" data-a="ntGo" data-id="${n.id}"><div class="row sb"><b>${n.id} · ${esc(n.title)}</b><span>${n.must_read ? '<span class="pill warn">Must read</span> ' : ''}${open.has(n.id) ? `<span class="bdg">${d.me[n.id] ? 'Changed' : 'New'}</span>` : ''}</span></div><div class="sm mu">${r.show ? esc(cnFor(r)) : 'General information'} · From ${ntDay(cnTime(n.start_showing) || cnTime(n.created_at))} · Until ${ntDay(cnTime(n.stop_showing))}${at ? ` · <span class="ok">${cnVa(n, d) ? 'Read in vAMSYS' : `Acknowledged ${dmy(at)} ${hm(at)}Z`}</span>` : ''}</div></button>`; }, grid = l => `<div style="display:grid;gap:8px">${l.map(row).join('')}</div>`;
  const a = valid.filter(n => open.has(n.id)), b = valid.filter(n => !open.has(n.id));
  return `<div class="wrap"><h2>Company NOTAM</h2><p class="mu">Written by the staff in vAMSYS. Open each NOTAM, read it to the end and acknowledge it. A NOTAM that you have marked as read in vAMSYS counts too. The ones that fit your flight also stand as Company Bulletin at the end of the Briefing Package.</p>${a.length ? `<h3>To acknowledge <span class="bdg">${a.length}</span></h3>${grid(a)}` : '<p class="ok">All valid company NOTAMs are acknowledged.</p>'}${b.length ? `<h3 style="margin-top:18px">Valid</h3>${grid(b)}` : ''}${old.length ? `<details style="margin-top:18px"><summary class="b" style="cursor:pointer">Expired <span class="mu">${old.length}</span></summary><div style="padding-top:10px">${grid(old)}</div></details>` : ''}</div>`;
}
function ntOne(n) {
  const d = NT.d, x = cnText(n.content), at = cnAck(n, d), was = d.me?.[n.id], r = cnRule(n, d.set), k = n.id + n.v, top = ntOne.id === n.id ? $('.lc')?.scrollTop || 0 : 0; ntOne.id = n.id; setTimeout(() => { const e = $('.lc'); if (e && top) e.scrollTop = top; ntWatch(k); }); // the place stays when the page is drawn again
  return `<div class="wrap"><button class="btn s" data-a="ntBack">← All company NOTAMs</button><div class="card" style="margin-top:10px"><h2>${esc(n.title)}</h2><p class="sm mu">NOTAM ${n.id} · ${r.show ? esc(cnFor(r)) : 'General information'} · From ${ntDay(cnTime(n.start_showing) || cnTime(n.created_at))} · Until ${ntDay(cnTime(n.stop_showing))}${n.must_read ? ' · <span class="pill warn">Must read</span>' : ''}</p><div class="ntx">${esc(x.text)}</div>${x.pics.map(u => `<img class="ntp" src="${esc(u)}" alt="Picture of this NOTAM" referrerpolicy="no-referrer">`).join('')}${n.url ? `<p><a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(n.url)}</a></p>` : ''}<div id="ntend"></div></div>
<div class="card">${cnVa(n, d) ? '<p class="ok">You have marked this NOTAM as read in vAMSYS. Nothing more to do.</p>' : at ? `<p class="ok">Acknowledged on ${dmy(at)} at ${hm(at)} UTC.</p>` : cnOver(n) ? '<p class="mu">No longer valid.</p>' : `<p>${was ? `This NOTAM has changed since you ${was[2] ? 'read it in vAMSYS' : `acknowledged it on ${dmy(was[1])} at ${hm(was[1])} UTC`}. ` : ''}By pressing Acknowledge you confirm that you have read and understood this NOTAM. The date and time are kept with your IJV ID.</p><button class="btn p" id="ntok" data-a="ntAck" data-id="${n.id}"${ntSeen[k] ? '' : ' disabled'}>Acknowledge</button> <span class="sm mu" id="nthint">${ntSeen[k] ? '' : 'Read to the end first.'}</span>`}</div></div>`;
}
async function ntWatch(k) { // pictures first, otherwise the end is on the screen before they are drawn
  const e = $('#ntend'); if (!e || ntSeen[k] || !$('#ntok')) return; await Promise.race([Promise.all([...document.querySelectorAll('.ntp')].map(i => i.complete || new Promise(f => { i.onload = i.onerror = f; }))), new Promise(f => setTimeout(f, 6000))]); if (!e.isConnected) return;
  const o = new IntersectionObserver(l => { if (!l.some(x => x.isIntersecting)) return; o.disconnect(); ntSeen[k] = 1; const b = $('#ntok'); if (b && e.isConnected) { b.disabled = false; $('#nthint').textContent = ''; } }); o.observe(e);
}
act.ntGo = e => { ntOne.id = 0; U.nt = +e.dataset.id; render(); $('.lc').scrollTop = 0; }; act.ntBack = () => { U.nt = 0; render(); };
act.ntAck = async e => {
  const n = NT.d.l.find(x => x.id === +e.dataset.id); e.disabled = true; let r, j;
  try { r = await fetch(NT.path, { method: 'POST', headers: { Authorization: 'Bearer ' + await VA.key(), 'Content-Type': 'application/json' }, body: JSON.stringify({ ack: n.id, v: n.v }) }); j = await r.json(); } catch { }
  if (r?.status === 409) { await ntLoad(true); toast('The staff have just changed this NOTAM. Read it again.'); return render(); } if (!r?.ok || !j?.at) { e.disabled = false; return toast('Not saved. Check the connection and try again.'); }
  NT.d.me[n.id] = [j.v, j.at]; for (const f of Object.values(S.flights)) if (!f.closed && !f.t?.out) for (const b of f.cb || []) if (b.id === n.id && b.v === j.v) b.ok = j.at; save();
  U.nt = 0; toast('NOTAM ' + n.id + ' acknowledged'); render();
};
const ntMust = f => (f.cb || []).filter(n => !n.ok && !cnAck(n, NT.d || {})); // also when it was done on another device
function ntRow(f) { // check before the acceptance: a NOTAM marked must read stops it, others are a warning
  if (typeof VA === 'undefined' || !VA.linked()) return []; const l = ntMust(f), m = l.filter(n => n.m); return [[!f.cb ? 'warn' : m.length ? 'bad' : l.length ? 'warn' : 'ok', 'Company NOTAM', !f.cb ? 'Not loaded yet. Read them in the Library.' : m.length ? `${m.length} must read, not acknowledged: ${m.map(n => n.id).join(', ')}` : l.length ? `${l.length} not acknowledged: ${l.map(n => n.id).join(', ')}` : f.cb.length ? 'All acknowledged' : 'None for this flight', 'library', 'NOTAM']];
}
PAGES.library = () => {
  U.lib ||= 'Dashboard'; const all = docs(), un = unread(), crit = all.filter(d => d.crit), tabs = S.lib.tabs.map(i => all.find(d => d.id === i)).filter(Boolean), cur = U.libTab && tabs.find(d => d.id === U.libTab); let b = '', cls = ''; docIndex();
  if (cur) {
    const ix = IDX[cur.id]; cls = ix ? ' v' : ' v no';
    b = (ix ? `<div class="ol">${un.some(d => d.id === cur.id) ? `<button class="btn p s" style="text-align:center;margin-bottom:8px" data-a="docRead" data-id="${esc(cur.id)}">Mark as read</button>` : '<div class="sm ok" style="padding:4px 8px 8px">Read, ' + esc(cur.rl) + '</div>'}${pdfMine() ? '<button data-a="docPdf">PDF</button>' : ''}<button data-a="docPin" data-id="${esc(cur.id)}">${S.lib.pin.includes(cur.id) ? '★ Pinned' : '☆ Pin to dashboard'}</button><hr style="border:0;border-top:1px solid var(--line)">${ix.toc.filter(t => t[0] < 2).map(t => `<button class="l${t[0]}" data-a="docPage" data-n="${t[3]}">${esc(t[1])} ${esc(t[2])}</button>`).join('')}</div>` : '') + `<iframe id="pdf" title="${esc(cur.title)}"></iframe>`; setTimeout(docShow, 0, cur.id);
  } else if (U.lib === 'NOTAM' && !U.libQ) { const n = U.nt && NT.d?.l.find(x => x.id === U.nt); b = n ? ntOne(n) : ntList(); if (!n) ntLoad(Date.now() - NT.at > 6e4);
  } else if (U.libQ) {
    const q = U.libQ.toLowerCase(), hits = []; Object.values(IDX).forEach(d => d.text.forEach((t, i) => { const p = t.toLowerCase().indexOf(q); if (p >= 0) hits.push([d, i + 1, t, p]); }));
    const tt = all.filter(d => d.title.toLowerCase().includes(q));
    b = `<div class="wrap"><div class="row sb"><h2>Results for “${esc(U.libQ)}”</h2><button class="btn s" data-a="libClear">Clear</button></div>${tt.length ? docList(tt, '') + '<br>' : ''}${hits.slice(0, 60).map(([d, n, t, p]) => { const sec = [...d.toc].reverse().find(x => x[3] <= n && x[0] < 2); return `<button class="doc" style="margin-bottom:7px" data-a="docOpen" data-id="${d.id}" data-n="${n}"><b>${esc(d.part)}</b> <span class="mu">${sec ? esc(sec[1] + ' ' + sec[2]) + ' · ' : ''}page ${n}</span><div class="sm">…${esc(t.slice(Math.max(0, p - 60), p))}<mark>${esc(t.slice(p, p + q.length))}</mark>${esc(t.slice(p + q.length, p + 110))}…</div></button>`; }).join('')}${hits.length > 60 ? `<p class="mu">${hits.length - 60} more pages. Use a longer search word.</p>` : ''}${hits.length || tt.length ? '' : '<p class="mu">Nothing found.</p>'}</div>`;
  } else if (U.lib === 'Dashboard') {
    const av = crit.filter(d => d.ok).length, pin = S.lib.pin.map(i => all.find(d => d.id === i)).filter(Boolean), m = all.filter(d => Date.now() - Date.parse(d.date) < 2592e6).length;
    b = `<div class="wrap">${pin.length ? `<div class="grid">${pin.map(docTile).join('')}</div>` : ''}<div class="grid"><div class="card"><div class="row sb"><h2>Operationally Critical Documents</h2><button class="btn s" data-a="lib" data-v="Critical">View All</button></div><p class="${av === crit.length ? 'ok' : 'bad'}">${av} of ${crit.length} available on this device</p>${docList(crit.slice(0, 3), '')}</div><div class="card"><div class="row sb"><h2>Unread${un.length ? ` <span class="bdg">${un.length}</span>` : ""}</h2><div class="row"><button class="btn s" data-a="readAll" ${un.length ? '' : 'disabled'}>Mark All Read</button><button class="btn s" data-a="lib" data-v="Unread">View All</button></div></div>${docList(un.slice(0, 4), 'Everything is read.')}</div><div class="card"><h2>Document Summary</h2><div class="tiles">${tile('Documents', all.length)}${tile('Categories', new Set(all.map(d => d.cat)).size)}${tile('Updated in 30 days', m)}</div></div></div></div>`;
  } else if (U.lib === 'Unread') b = `<div class="wrap"><h2>Unread</h2>${docList(un, 'Everything is read.')}</div>`;
  else if (U.lib === 'Critical') b = `<div class="wrap"><h2>Operationally Critical Documents</h2>${docList(crit, 'None')}</div>`;
  else if (U.lib === 'Recent') b = `<div class="wrap"><h2>Recent</h2>${docList(S.lib.recent.map(i => all.find(d => d.id === i)).filter(Boolean), 'No document opened yet.')}</div>`;
  else b = `<div class="wrap">${airl() === 'PAS' ? '<div class="card empty"><h2>No manuals yet</h2><p>The manuals of vPAS are being written. The company NOTAMs stand under Company NOTAM.</p></div>' : ''}${FOLDERS.filter(f => !f[2] && airl() !== 'PAS').map(f => { const ch = FOLDERS.filter(x => x[2] === f[0]), own = all.filter(d => d.folder === f[0]), n = own.length + ch.reduce((a, c) => a + all.filter(d => d.folder === c[0]).length, 0); return `<details class="card" ${n ? 'open' : ''}><summary class="b" style="cursor:pointer">${esc(f[1])} <span class="mu">${n}</span></summary><div style="padding:12px 0 0 14px">${own.length ? docList(own, '') : ''}${ch.map(c => `<h3 style="margin-top:12px">${esc(c[1])}</h3>${docList(all.filter(d => d.folder === c[0]), 'Empty')}`).join('')}${n ? '' : '<p class="mu">Empty</p>'}</div></details>`; }).join('')}</div>`;
  if (!cur && !docIndex.ok && (U.lib !== 'NOTAM' || U.libQ)) b = `<div class="wrap"><p class="mu" role="status">${docIndex.err ? esc(docIndex.err) : 'Loading the manuals…'}</p></div>`;
  return `<div class="lib"><nav class="rail" aria-label="Library">${LV.map(([k, t]) => `<button class="${!cur && !U.libQ && U.lib === k ? 'on' : ''}" data-a="lib" data-v="${k}">${t}${k === 'Unread' && un.length ? `<span class="bdg">${un.length}</span>` : k === 'NOTAM' && cnOpen(NT.d).length ? `<span class="bdg">${cnOpen(NT.d).length}</span>` : ''}</button>`).join('')}</nav><div class="lb"><div class="lt"><div class="${cur ? '' : 'on'}"><button data-a="lib" data-v="${U.lib}">Library</button></div>${tabs.map(d => `<div class="${cur?.id === d.id ? 'on' : ''}"><button data-a="docOpen" data-id="${esc(d.id)}">${esc(IDX[d.id]?.part || d.title)}</button><button data-a="docClose" data-id="${esc(d.id)}" aria-label="Close ${esc(d.title)}">✕</button></div>`).join('')}<span class="sp"></span><input data-c="libSearch" value="${esc(U.libQ || '')}" placeholder="Search manuals" aria-label="Search manuals" style="width:190px;margin-bottom:6px;flex:none"></div><div class="lc${cls}">${b}</div></div></div>`;
};
act.lib = e => { U.nt = 0; U.lib = e.dataset.v; U.libTab = null; U.libQ = ''; render(); };
act.libSearch = e => { U.libQ = e.value.trim(); U.libTab = null; setTimeout(render); };
act.libClear = () => { U.libQ = ''; render(); };
function openDoc(id, n) { const l = S.lib; if (!l.tabs.includes(id)) l.tabs = [...l.tabs, id].slice(-6); l.recent = [id, ...l.recent.filter(x => x !== id)].slice(0, 10); U.libTab = id; U.pdfPage = n || 1; save(); go('library'); }
act.docOpen = e => openDoc(e.dataset.id, +e.dataset.n || 1);
act.docPdf = () => $('#pdf')?.contentWindow?.print(); // the manual alone, not the EFB around it
act.docPage = e => { U.pdfPage = +e.dataset.n; docGo(); };
act.docClose = e => { S.lib.tabs = S.lib.tabs.filter(x => x !== e.dataset.id); if (U.libTab === e.dataset.id) U.libTab = null; save(); render(); };
act.docRead = e => { const d = docs().find(x => x.id === e.dataset.id); S.lib.read[d.id] = String(d.rev); save(); e.replaceWith(Object.assign(document.createElement('div'), { className: 'sm ok', textContent: 'Read, ' + d.rl })); header(); };
act.docPin = e => { const p = S.lib.pin, i = p.indexOf(e.dataset.id); i < 0 ? p.push(e.dataset.id) : p.splice(i, 1); e.textContent = i < 0 ? '★ Pinned' : '☆ Pin to dashboard'; save(); };
act.readAll = () => dialog('Mark all as read?', '<p>You confirm that you have read the current revision of every document in the list.</p>', [['Cancel'], ['Mark all read', 'p', () => unread().forEach(d => S.lib.read[d.id] = String(d.rev))]]);
act.docFind = e => { U.libQ = e.dataset.q; U.libTab = null; go('library'); };
act.search = () => dialog('Search', field('Search the manuals', 'q', U.libQ || ''), [['Cancel'], ['Search', 'p', v => { if (!v.q) return false; U.libQ = v.q; U.libTab = null; setTimeout(() => go('library')); }]]);
