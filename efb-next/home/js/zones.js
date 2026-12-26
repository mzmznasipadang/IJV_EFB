// Time zone of an aerodrome from its ICAO code. Used when the SimBrief plan does not give the difference to UTC.
'use strict';
const ZONES = [
  // Indonesia: west, east, and the rest of WA is central
  [/^WI|^WAH|^WAR|^WAG|^WAOP/, 'Asia/Jakarta'], [/^WA[BEJKPSUVY]/, 'Asia/Jayapura'], [/^WA/, 'Asia/Makassar'],
  [/^WS/, 'Asia/Singapore'], [/^W[BM]/, 'Asia/Kuala_Lumpur'], [/^WP/, 'Asia/Dili'], [/^VT/, 'Asia/Bangkok'], [/^VV/, 'Asia/Ho_Chi_Minh'], [/^VD/, 'Asia/Phnom_Penh'], [/^VL/, 'Asia/Vientiane'], [/^VY/, 'Asia/Yangon'], [/^RP/, 'Asia/Manila'],
  [/^R[JO]/, 'Asia/Tokyo'], [/^RK/, 'Asia/Seoul'], [/^RC/, 'Asia/Taipei'], [/^VH/, 'Asia/Hong_Kong'], [/^VM/, 'Asia/Macau'], [/^ZK/, 'Asia/Pyongyang'], [/^ZM/, 'Asia/Ulaanbaatar'], [/^Z/, 'Asia/Shanghai'],
  [/^V[AEIO]/, 'Asia/Kolkata'], [/^VC/, 'Asia/Colombo'], [/^VG/, 'Asia/Dhaka'], [/^VN/, 'Asia/Kathmandu'], [/^VQ/, 'Asia/Thimphu'], [/^VR/, 'Indian/Maldives'], [/^OP/, 'Asia/Karachi'],
  [/^OE/, 'Asia/Riyadh'], [/^OM/, 'Asia/Dubai'], [/^OT/, 'Asia/Qatar'], [/^OO/, 'Asia/Muscat'], [/^OK/, 'Asia/Kuwait'], [/^OB/, 'Asia/Bahrain'], [/^OI/, 'Asia/Tehran'], [/^OJ/, 'Asia/Amman'], [/^OL/, 'Asia/Beirut'], [/^LL/, 'Asia/Jerusalem'], [/^LT/, 'Europe/Istanbul'],
  [/^EH/, 'Europe/Amsterdam'], [/^EG/, 'Europe/London'], [/^EI/, 'Europe/Dublin'], [/^EB/, 'Europe/Brussels'], [/^LF/, 'Europe/Paris'], [/^E[DT]/, 'Europe/Berlin'], [/^LI/, 'Europe/Rome'], [/^LE/, 'Europe/Madrid'], [/^LS/, 'Europe/Zurich'], [/^LO/, 'Europe/Vienna'], [/^LG/, 'Europe/Athens'],
  [/^HE/, 'Africa/Cairo'], [/^HK/, 'Africa/Nairobi'], [/^FA/, 'Africa/Johannesburg'], [/^NZ/, 'Pacific/Auckland'], [/^YPAD/, 'Australia/Adelaide'], [/^YPDN/, 'Australia/Darwin'], [/^YP/, 'Australia/Perth'], [/^YB/, 'Australia/Brisbane'], [/^Y[SM]/, 'Australia/Sydney']
];
const zoneOf = icao => (ZONES.find(z => z[0].test(icao)) || [])[1] || null;
function zoneMin(zone, ms) { // minutes ahead of UTC at that moment
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(ms).map(x => [x.type, +x.value]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 6e4) * 6e4) / 6e4);
}
