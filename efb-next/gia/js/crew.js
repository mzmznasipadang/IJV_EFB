// Crew and dispatcher. The Captain comes from SimBrief, the other names are generated from Indonesian name lists.
'use strict';
// Minimum number of flight attendants, FA-1 included (OM Part A 5.4). All A330 variants are the same.
const MINFA = { B738: 4, A332: 8, A333: 8, A339: 8, B77W: 12, B38M: 4 };
const NAMES = {
  m: 'Aditya Agus Ahmad Andi Arief Bagus Bambang Bayu Budi Cahyo Dedi Dimas Dwi Eko Fajar Farhan Galih Gilang Hendra Ilham Indra Irfan Joko Krisna Lukman Made Nanda Panji Rangga Reza Rizky Satria Surya Teguh Wahyu Wayan Yoga Yusuf'.split(' '),
  f: 'Aisyah Amelia Anisa Ayu Bunga Citra Desi Dewi Dian Dinda Eka Farah Fitri Gita Indah Intan Kartika Kirana Lestari Maya Mega Melati Nabila Nadia Ningsih Novita Putri Rahma Ratna Rina Sari Sekar Sinta Siska Tiara Wulan Yuni Zahra'.split(' '),
  l: 'Anggraini Ardiansyah Firmansyah Gunawan Handoko Harahap Hidayat Kurniawan Kusuma Lubis Mahendra Maulana Nasution Nugraha Nugroho Pamungkas Pangestu Permana Pradana Pranata Prasetyo Pratama Purnama Ramadhan Saputra Santoso Setiawan Siregar Suryadi Susanto Sutrisno Syahputra Utama Wibowo Wicaksono Wijaya Wirawan Yudhistira'.split(' '),
  lf: 'Anggraini Astuti Damayanti Handayani Harahap Hapsari Kusuma Larasati Lubis Maharani Nasution Nirmala Oktaviani Paramitha Permata Pertiwi Prameswari Puspita Rahayu Rahmawati Safitri Salsabila Siregar Susanti Utami Wahyuni Wijaya Wulandari'.split(' ')
};
function rng(seed) { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const minFA = f => MINFA[f.type] || Math.max(1, Math.ceil((typeOf(f).seats || num(f.o.pax)) / 50));
function genCrew(f, seed) {
  const r = rng(seed), used = new Set(), ids = new Set(), of = a => a[Math.floor(r() * a.length)], int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const name = women => { for (;;) { const w = r() < women, a = of(w ? NAMES.f : NAMES.m), b = of(w ? NAMES.lf : NAMES.l), n = a + ' ' + b; if (!used.has(a) && !used.has(n)) { used.add(a); used.add(n); return n; } } };
  // Employee number: six digits, the first is a 5
  const id = () => { for (;;) { const n = int(500000, 599999); if (!ids.has(n)) { ids.add(n); return String(n); } } };
  // The dispatcher is drawn first, so the name does not depend on the size of the crew. FOO ID 2000 to 4500.
  return { dx: { name: name(0.4), id: String(int(2000, 4500)) }, cp: { id: id() }, fo: { name: name(0.12), id: id() }, fa: Array.from({ length: minFA(f) }, () => ({ name: name(0.7), id: id() })), type: f.type };
}
// The crew is drawn once per flight and stays with it. A new aircraft type changes the number of flight attendants.
function crewOf(f) {
  if (!f.crew) { f.crew = genCrew(f, f.id); if (f.fo) f.crew.fo.name = f.fo; if (f.fa) f.crew.fa[0].name = f.fa; delete f.fo; delete f.fa; }
  if (f.o.dx?.name) f.crew.dx = f.o.dx; // the dispatcher of an imported OFP PDF
  if (f.crew.type !== f.type) { const old = f.crew.fa; f.crew.fa = genCrew(f, f.id).fa.map((x, i) => old[i] || x); f.crew.type = f.type; }
  const c = f.crew, own = [c.cp, c.fo, ...c.fa], ok = x => /^5\d{5}$/.test(x.id); // flights saved with five-digit numbers get new ones, names stay
  if (!own.every(ok)) { const g = genCrew(f, f.id), n = [g.cp, g.fo, ...g.fa]; own.forEach((x, i) => { if (!ok(x) && n[i]) x.id = n[i].id; }); }
  return f.crew;
}
// Deadhead crew (DHC): on 35 % of the flights to or from these bases one to three colleagues travel in passenger seats.
// They are part of the passengers, so weights and persons on board do not change. The flight decides if there are any; new names only change the names.
const DHBASE = ['WARR', 'WADD', 'WAAA', 'WIMM'];
function dhOf(f) {
  const c = crewOf(f), k = [f.o.from.icao, f.o.to.icao, c.fo.id].join('-'); if (f.closed && !c.dhk) return []; if (c.dhk === k) return c.dh;
  const p = rng(f.id + 'DHC' + f.o.from.icao + f.o.to.icao), n = [f.o.from.icao, f.o.to.icao].some(x => DHBASE.includes(x)) && p() < 0.35 ? [1, 1, 1, 2, 2, 2, 3][Math.floor(p() * 7)] : 0, l = [];
  if (n && n <= num(f.o.pax)) {
    const g = genCrew({ ...f, type: 'B738' }, f.id + c.fo.id), own = [cptOf(f), c.fo.name, ...c.fa.map(x => x.name)].map(x => String(x).toLowerCase()), ids = [c.cp.id, c.fo.id, ...c.fa.map(x => x.id)];
    const men = [g.fo, ...genCrew({ ...f, type: 'B738' }, 'P' + f.id + c.fo.id).fa.slice(0, 1)], ok = x => !own.includes(x.name.toLowerCase()) && !ids.includes(x.id) && !l.some(y => y.name === x.name || y.id === x.id);
    for (let i = 0; i < n; i++) { const pilot = p() < 0.4 && l.filter(x => x.rank !== 'FA').length < 2, rank = !pilot ? 'FA' : p() < 0.5 && !l.some(x => x.rank === 'CPT') ? 'CPT' : 'FO', x = (pilot ? men : g.fa).find(ok); if (x) l.push({ ...x, rank }); }
  }
  l.sort((a, b) => ['CPT', 'FO', 'FA'].indexOf(a.rank) - ['CPT', 'FO', 'FA'].indexOf(b.rank)); c.dhk = k; return c.dh = l;
}
const cptOf = f => [f.cpt, f.o.cpt, S.set.name].find(n => /\p{L}/u.test(n || '')) || ''; // a SimBrief profile without a name can send dots only
act.newCrew = () => { const f = F(); f.crew = genCrew(f, uid()); save(); render(); toast('New names generated'); };
