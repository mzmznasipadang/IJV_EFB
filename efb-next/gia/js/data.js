// vGIA reference data. Edit here: aircraft types and documents.
'use strict';

// ---- aircraft database: the one of OCC is the only source for OCC, MCC and vGIA (user, 2026-12-26) ----
// It is kept on the server (api/aircraft). This browser holds a copy, so that the EFB also works without a connection.
const ACKEY = 'ijv-occ-1', ACC = { s: null, l: [], m: new Map(), err: '' }, acNorm = r => String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const acDb = () => { const s = localStorage.getItem(ACKEY); if (s !== ACC.s) { ACC.s = s; try { ACC.l = (JSON.parse(s)?.ac || []).map(a => ({ ...a, id: a.reg })); } catch (e) { ACC.l = []; } ACC.m = new Map(ACC.l.map(a => [acNorm(a.reg), a])); } return ACC.l; };
const acFind = reg => { acDb(); return ACC.m.get(acNorm(reg)) || null; };
async function acFetch(body) { // reads the database, or changes it (staff only); true when the copy in this browser is new
  ACC.err = 'no connection'; const key = typeof VA !== 'undefined' && VA.linked() ? await VA.key() : '';
  const r = await fetch((/\/gia\//.test(location.pathname) ? '../' : '') + 'api/aircraft', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: key ? { Authorization: 'Bearer ' + key } : {}, body: body ? JSON.stringify(body) : undefined }), j = await r.json().catch(() => null);
  if (!r.ok || !Array.isArray(j?.ac)) throw new Error(ACC.err = j?.error || 'no answer from the server');
  ACC.err = ''; const old = localStorage.getItem(ACKEY), s = JSON.stringify({ v: 2, ac: j.ac }); if (s === old) return false;
  if (old && !/^{"v":2/.test(old)) localStorage.setItem('ijv-occ-old', old); // up to home page v71 changes were kept in the browser only
  localStorage.setItem(ACKEY, s); return true;
}
// Data of one aircraft in the form of FLEET below. Empty fields of the database keep the value of the type.
const AC_USE = ['reg', 'type', 'eng', 'sf', 'sc', 'sw', 'sy', 'dow', 'mzfw', 'mtow', 'mlw', 'fuel', 'etops'];
function acSpec(a) {
  const o = {}, n = k => +a[k] || 0, c = n('sf') + n('sc'), y = n('sw') + n('sy'); for (const k of ['eng', 'dow', 'mzfw', 'mtow', 'mlw']) if (a[k]) o[k] = a[k]; if (n('fuel')) o.maxFuel = n('fuel');
  if (c + y) Object.assign(o, { seats: c + y, cab: [c, y], ver: [[n('sf'), 'F'], [n('sc'), 'C'], [n('sw'), 'W'], [n('sy'), 'Y']].filter(x => x[0]).map(x => x.join('')).join('') });
  if (n('etops') && !/^(B73|B38|A34)/.test(a.type)) o.etops = n('etops'); return o; // the 737 never flies under ETOPS here, the A340 has four engines
}

// PK-GRD, the A340-500 of the government (user, 2026-12-27): '1' for GIA1 and '3791' for GIA3791, otherwise ''. Their rules at the booking are in dispatch of worker.js
const govOf = (reg, cs) => acNorm(reg) === 'PKGRD' && /^GIA0*(1|3791)$/.exec(String(cs || '').toUpperCase())?.[1] || '';

// Values of the type, for planning and for an aircraft that is not in the database. Weights in kg. ff = cruise fuel flow (kg/h), hold = holding fuel flow (kg/h), tas in kt.
// Optional: wf = weight at which ff applies (flow then follows the weight), taxi = taxi fuel, trk = route length / great circle, eoff = engine-out flow factor.
window.FLEET = {
  B738: { name: 'Boeing 737-800', eng: 'CFM56-7B', dow: 42500, mzfw: 61688, mtow: 70533, mlw: 65317, maxFuel: 20890, seats: 162, ff: 2400, hold: 2240, tas: 450, climb: 900, fl: 350, xw: { Dry: 33, Wet: 25, Medium: 15, 'Medium/Poor': 10, Poor: 0 }, tw: 10, zfwTol: 1000, etops: 60 },
  // A320 of Pelita Air (2027-01-02): weights, fuel and crosswind limits after the manuals and the company OFPs of 1 Jan 2027, DOW = average
  A320: { name: 'Airbus A320-200', eng: 'CFM56-5B4/P', dow: 42730, mzfw: 62500, mtow: 77000, mlw: 66000, maxFuel: 18728, seats: 180, ff: 2350, hold: 2200, tas: 455, climb: 850, taxi: 216, fl: 360, xw: { Dry: 38, Wet: 35, Medium: 25, 'Medium/Poor': 20, Poor: 0 }, tw: 10, zfwTol: 1000, etops: 60 },
  B38M: { name: 'Boeing 737-8', eng: 'LEAP-1B25', dow: 45000, mzfw: 65952, mtow: 82190, mlw: 69308, maxFuel: 20730, seats: 162, ff: 2050, hold: 1800, tas: 450, climb: 800, fl: 370, xw: { Dry: 33, Wet: 25, Medium: 15, 'Medium/Poor': 10, Poor: 0 }, tw: 10, zfwTol: 1000, etops: 60 },
  A339: { name: 'Airbus A330-900', eng: 'Trent 7000', dow: 128100, mzfw: 177000, mtow: 242000, mlw: 191000, maxFuel: 111000, seats: 301, ff: 5500, hold: 4700, tas: 475, climb: 2200, fl: 370, xw: { Dry: 32, Wet: 27, Medium: 20, 'Medium/Poor': 15, Poor: 0 }, tw: 10, zfwTol: 3000, etops: 180 },
  // A340-500: weights, fuel and wind limits of EASA TCDS A.015 issue 28, fuel flow and taxi fuel from the company OFPs of PK-GRD; crosswind on a wet or slippery runway taken from the A330
  A345: { name: 'Airbus A340-500', eng: 'Trent 556A2-61', dow: 180000, mzfw: 232000, mtow: 380000, mlw: 246000, maxFuel: 172576, seats: 56, ff: 8570, wf: 280000, hold: 7600, tas: 480, climb: 2500, taxi: 875, fl: 370, xw: { Dry: 35, Wet: 27, Medium: 20, 'Medium/Poor': 15, Poor: 0 }, tw: 10, zfwTol: 3000, etops: 60 },
  B77W: { name: 'Boeing 777-300ER', eng: 'GE90-115BL', dow: 171600, mzfw: 239950, mtow: 351534, mlw: 251290, maxFuel: 145500, seats: 393, ff: 8780, wf: 290000, hold: 8700, tas: 495, climb: 2000, taxi: 990, trk: 1.04, eoff: 1.08, fl: 380, xw: { Dry: 35, Wet: 25, Medium: 15, 'Medium/Poor': 10, Poor: 5 }, tw: 10, twc: { Medium: 5, 'Medium/Poor': 0, Poor: 0 }, zfwTol: 4000, etops: 180 }
};
window.B738AIR = ['PK-GUL', 'PK-GUM']; // B737-800 with the longer air distance in their QRH; no field of the aircraft database

// Boeing 737-800 guide speeds, OM Part B 13.3: weight (t) -> [flaps 15, 30, 40]
window.VREF = { B738: [[50, 137, 129, 122], [55, 144, 136, 129], [60, 150, 142, 135], [65, 156, 148, 141]] };

window.FOLDERS = [
  ['AOC', 'AOC, OpsSpecs and ACL'],
  ['AM', 'Aircraft Manuals'],
  ['OM', 'Operations Manual'],
  ['OM-A', 'Part A – General', 'OM'],
  ['OM-B', 'Part B – Aircraft', 'OM'],
  ['OM-C', 'Part C – Aerodromes and Routes', 'OM'],
  ['OM-D', 'Part D – Training', 'OM'],
  ['UG', 'EFB User Guides'],
  ['SI', 'Supplementary Information']
];

window.DOCS = [
  { id: 'OM-A', title: 'OM Part A – General', folder: 'OM-A', cat: 'Operations Manual', crit: true, must: true },
  { id: 'OM-B', title: 'OM Part B – Aircraft', folder: 'OM-B', cat: 'Operations Manual', crit: true, must: true },
  { id: 'OM-C', title: 'OM Part C – Aerodromes and Routes', folder: 'OM-C', cat: 'Operations Manual', crit: true, must: true },
  { id: 'OM-D', title: 'OM Part D – Training', folder: 'OM-D', cat: 'Operations Manual', crit: false, must: false },
  { id: 'AOC', title: 'Air Operator Certificate', folder: 'AOC', cat: 'AOC', crit: false, must: false }, // these three are made by vGIA/build/certs.js
  { id: 'OPSPEC', title: 'Operations Specifications', folder: 'AOC', cat: 'AOC', crit: false, must: false },
  { id: 'ACL', title: 'Authorizations, Conditions and Limitations', folder: 'AOC', cat: 'AOC', crit: false, must: false },
  { id: 'CL-737', title: '737-800 Normal Checklist', folder: 'AM', cat: 'Checklist', crit: false, must: false }, // made by vGIA/source/CL-737/make.mjs
  { id: 'FCOM-737', title: '737-800 FCOM', folder: 'AM', cat: 'FCOM', crit: false, must: false },
  { id: 'FCTM-737', title: '737-800 FCTM', folder: 'AM', cat: 'FCTM', crit: false, must: false },
  { id: 'FCOM-38M', title: '737-8 FCOM', folder: 'AM', cat: 'FCOM', crit: false, must: false },
  { id: 'FCTM-38M', title: '737-8 FCTM', folder: 'AM', cat: 'FCTM', crit: false, must: false },
  { id: 'FCOM-777', title: '777-300ER FCOM', folder: 'AM', cat: 'FCOM', crit: false, must: false },
  { id: 'FCTM-777', title: '777-300ER FCTM', folder: 'AM', cat: 'FCTM', crit: false, must: false },
  { id: 'FCOM-330', title: 'A330 FCOM', folder: 'AM', cat: 'FCOM', crit: false, must: false },
  { id: 'FCTM-330', title: 'A330 FCTM', folder: 'AM', cat: 'FCTM', crit: false, must: false },
  { id: 'FCOM-345', staff: true, /* listed only when the server gives it: staff */ title: 'A340-500 General Description', folder: 'AM', cat: 'FCOM', crit: false, must: false },
  { id: 'G-OFP', title: 'How to Read the OFP', folder: 'UG', cat: 'EFB User Guide', crit: false, must: false },
  { id: 'G-LS', title: 'How to Read the Load Sheet', folder: 'UG', cat: 'EFB User Guide', crit: false, must: false },
  { id: 'G-CARD', title: 'How to Read the Data Cards', folder: 'UG', cat: 'EFB User Guide', crit: false, must: false },
  { id: 'G-AML', title: 'How to Read and Fill In the AML', folder: 'UG', cat: 'EFB User Guide', crit: false, must: false },
  { id: 'G-PERF', title: 'Take-off and Landing Calculator', folder: 'UG', cat: 'EFB User Guide', crit: false, must: false },
  { id: 'PAS-OM-A', al: 'PAS', title: 'OM Part A – General', folder: 'OM-A', cat: 'Operations Manual', crit: true, must: true }, // al = shown in vPAS only
  { id: 'PAS-OM-B', al: 'PAS', title: 'OM Part B – Aircraft', folder: 'OM-B', cat: 'Operations Manual', crit: true, must: true },
  { id: 'PAS-OM-C', al: 'PAS', title: 'OM Part C – Aerodromes and Routes', folder: 'OM-C', cat: 'Operations Manual', crit: true, must: true },
  { id: 'PAS-OM-D', al: 'PAS', title: 'OM Part D – Training', folder: 'OM-D', cat: 'Operations Manual', crit: false, must: false },
  { id: 'PAS-FCOM-320', al: 'PAS', title: 'A320 FCOM', folder: 'AM', cat: 'FCOM', crit: false, must: false }
];

// Aerodrome categories, OM Part C 1.2 / 1.3 (everything else that is listed there as A: 'A').
window.APCAT = { WIII: 'A', WIDD: 'A', WIMM: 'A', WIPP: 'A', WAHS: 'A', WARR: 'A', WALL: 'A', WAOO: 'A', WABB: 'A', WSSS: 'A', VTBS: 'A', WAPP: 'B', WITT: 'B', WICC: 'B', WADD: 'B', WAMG: 'B', WIJJ: 'B', WAWW: 'B', WATT: 'B', WATO: 'B', WADL: 'B', WAAA: 'B', WIEE: 'B', WAGG: 'B', WAFF: 'B', WIKK: 'B', WIBB: 'B', WAHQ: 'B', WASS: 'B', WATK: 'B', WILL: 'B', WIKT: 'B', WAQQ: 'B', WAEE: 'B', WAHH: 'B', WAUU: 'B', WMKK: 'B', VHHH: 'B', YSSY: 'B', YMML: 'B', YPPH: 'B', ZSPD: 'B', OEMA: 'B', WAJJ: 'C', WAMM: 'C', WARA: 'C', WAYY: 'C', WALS: 'C' };

// MEL lists: mel_a320.js, mel_a330.js, mel_a345.js, mel_b738.js, mel_b38m.js and mel_b777.js.
window.MELDAYS = { A: 1, B: 3, C: 10, D: 120 };
window.CHAPTERS = { 21: 'Air conditioning', 22: 'Autoflight', 23: 'Communications', 24: 'Electrical', 25: 'Equipment', 26: 'Fire protection', 27: 'Flight controls', 28: 'Fuel', 29: 'Hydraulics', 30: 'Ice protection', 31: 'Instruments', 32: 'Landing gear', 33: 'Lights', 34: 'Navigation', 35: 'Oxygen', 36: 'Pneumatic', 38: 'Water, waste', 45: 'Maintenance system', 46: 'Information systems', 47: 'Inert gas', 49: 'APU', 52: 'Doors', 56: 'Windows', 73: 'Engine fuel and control', 74: 'Ignition', 75: 'Engine air', 77: 'Engine indication', 78: 'Exhaust', 79: 'Oil', 80: 'Starting' };
