// vGIA reference data. Edit here: fleet and documents.
'use strict';

// Weights in kg. ff = cruise fuel flow (kg/h), hold = holding fuel flow (kg/h), tas in kt.
// Optional: wf = weight at which ff applies (flow then follows the weight), taxi = taxi fuel, trk = route length / great circle, eoff = engine-out flow factor.
window.FLEET = {
  B738: { name: 'Boeing 737-800', eng: 'CFM56-7B', dow: 42500, mzfw: 61688, mtow: 70533, mlw: 65317, maxFuel: 20890, seats: 162, ff: 2400, hold: 2240, tas: 450, climb: 900, fl: 350, xw: { Dry: 33, Wet: 25, Medium: 15, 'Medium/Poor': 10, Poor: 0 }, tw: 10, zfwTol: 1000, etops: 60, regs: ['PK-GFA', 'PK-GFM', 'PK-GMA', 'PK-GNA'] },
  B38M: { name: 'Boeing 737-8', eng: 'LEAP-1B25', dow: 45000, mzfw: 65952, mtow: 82190, mlw: 69308, maxFuel: 20730, seats: 162, ff: 2050, hold: 1800, tas: 450, climb: 800, fl: 370, xw: { Dry: 33, Wet: 25, Medium: 15, 'Medium/Poor': 10, Poor: 0 }, tw: 10, zfwTol: 1000, etops: 60, regs: ['PK-GDC', 'PK-GDD'] },
  A339: { name: 'Airbus A330-900', eng: 'Trent 7000', dow: 128100, mzfw: 177000, mtow: 242000, mlw: 191000, maxFuel: 111000, seats: 301, ff: 5500, hold: 4700, tas: 475, climb: 2200, fl: 370, xw: { Dry: 32, Wet: 27, Medium: 20, 'Medium/Poor': 15, Poor: 0 }, tw: 10, zfwTol: 3000, etops: 180, regs: ['PK-GHE', 'PK-GHH'] },
  B77W: { name: 'Boeing 777-300ER', eng: 'GE90-115BL', dow: 171600, mzfw: 239950, mtow: 351534, mlw: 251290, maxFuel: 145500, seats: 393, ff: 8780, wf: 290000, hold: 8700, tas: 495, climb: 2000, taxi: 990, trk: 1.04, eoff: 1.08, fl: 380, xw: { Dry: 35, Wet: 25, Medium: 15, 'Medium/Poor': 10, Poor: 5 }, tw: 10, twc: { Medium: 5, 'Medium/Poor': 0, Poor: 0 }, zfwTol: 4000, etops: 180, regs: ['PK-GIA', 'PK-GIC', 'PK-GIF', 'PK-GIG', 'PK-GIH', 'PK-GII', 'PK-GIJ', 'PK-GIK'] }
};
// B737-800 weights and performance group by tail (keep in step with OM Part B 10.2). Any other tail uses the lower take-off limit above.
window.B738HI = { mtow: 79015, regs: 'GFC GFD GFE GFF GFG GFH GFI GFJ GFM GFN GFO GFP GFQ GFR GFS GFT GFU GFV GFW GFX GMA GMC GMD GME GMF GMG GMH GMI GMJ GMK GML GMM GMN GMO GMP GMQ GMR GMS GMU GMV GMW GMX GMY GMZ GNA GNC GND GNE GNF GNG GNH GNJ GNK GNM GNN GNO GNP GNQ GNR GNS GNT GNU GNV GUA GUC GUF GUG GUH GUI GUJ GUK GUL GUM'.split(' ') };
window.B738TAIL = { hiLand: ['GUA', 'GUC', 'GUH', 'GUI', 'GUJ', 'GUK', 'GUL', 'GUM'], std: ['GFG', 'GUA', 'GUC', 'GUD', 'GUE', 'GUK', 'GUL', 'GUM'], k27: ['GUH', 'GUI', 'GUJ'], air455: ['GUL', 'GUM'] }; // higher landing weights | without the short field package | 27K engines | longer air distance in their QRH
window.b738Wt = reg => { const r = (reg || '').slice(3), o = {}; if (B738HI.regs.includes(r)) o.mtow = B738HI.mtow; if (r === 'GUD' || r === 'GUE') o.mtow = 78244; if (B738TAIL.hiLand.includes(r)) Object.assign(o, { mlw: 66360, mzfw: 62731 }); return o; };

// Boeing 737-800 guide speeds, OM Part B 13.3: weight (t) -> [flaps 15, 30, 40]
window.VREF = { B738: [[50, 137, 129, 122], [55, 144, 136, 129], [60, 150, 142, 135], [65, 156, 148, 141]] };

window.FOLDERS = [
  ['AOC', 'AOC'],
  ['AM', 'Aircraft Manuals'],
  ['OM', 'Operations Manual'],
  ['OM-A', 'Part A – General', 'OM'],
  ['OM-B', 'Part B – Aircraft', 'OM'],
  ['OM-C', 'Part C – Aerodromes and Routes', 'OM'],
  ['OM-D', 'Part D – Training', 'OM'],
  ['SI', 'Supplementary Information']
];

window.DOCS = [
  { id: 'OM-A', title: 'OM Part A – General', folder: 'OM-A', cat: 'Operations Manual', crit: true, must: true },
  { id: 'OM-B', title: 'OM Part B – Aircraft', folder: 'OM-B', cat: 'Operations Manual', crit: true, must: true },
  { id: 'OM-C', title: 'OM Part C – Aerodromes and Routes', folder: 'OM-C', cat: 'Operations Manual', crit: true, must: true },
  { id: 'OM-D', title: 'OM Part D – Training', folder: 'OM-D', cat: 'Operations Manual', crit: false, must: false }
];

// Aerodrome categories, OM Part C 1.2 / 1.3 (everything else that is listed there as A: 'A').
window.APCAT = { WIII: 'A', WIDD: 'A', WIMM: 'A', WIPP: 'A', WAHS: 'A', WARR: 'A', WALL: 'A', WAOO: 'A', WABB: 'A', WSSS: 'A', VTBS: 'A', WAPP: 'B', WITT: 'B', WICC: 'B', WADD: 'B', WAMG: 'B', WIJJ: 'B', WAWW: 'B', WATT: 'B', WATO: 'B', WADL: 'B', WAAA: 'B', WIEE: 'B', WAGG: 'B', WAFF: 'B', WIKK: 'B', WIBB: 'B', WAHQ: 'B', WASS: 'B', WATK: 'B', WILL: 'B', WIKT: 'B', WAQQ: 'B', WAEE: 'B', WAHH: 'B', WAUU: 'B', WMKK: 'B', VHHH: 'B', YSSY: 'B', YMML: 'B', YPPH: 'B', ZSPD: 'B', OEMA: 'B', WAJJ: 'C', WAMM: 'C', WARA: 'C', WAYY: 'C', WALS: 'C' };

// MEL lists: mel_a330.js, mel_b738.js, mel_b38m.js and mel_b777.js.
window.MELDAYS = { A: 1, B: 3, C: 10, D: 120 };
window.CHAPTERS = { 21: 'Air conditioning', 22: 'Autoflight', 23: 'Communications', 24: 'Electrical', 25: 'Equipment', 26: 'Fire protection', 27: 'Flight controls', 28: 'Fuel', 29: 'Hydraulics', 30: 'Ice protection', 31: 'Instruments', 32: 'Landing gear', 33: 'Lights', 34: 'Navigation', 35: 'Oxygen', 36: 'Pneumatic', 38: 'Water, waste', 45: 'Maintenance system', 46: 'Information systems', 47: 'Inert gas', 49: 'APU', 52: 'Doors', 56: 'Windows', 73: 'Engine fuel and control', 74: 'Ignition', 75: 'Engine air', 77: 'Engine indication', 78: 'Exhaust', 79: 'Oil', 80: 'Starting' };
