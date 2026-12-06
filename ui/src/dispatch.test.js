import assert from "node:assert/strict"
import { test } from "node:test"
import { flightNotams, rankNotams } from "./dispatch.js"

test("rankNotams puts urgent first, drops duplicates, accepts a single object", () => {
  const ranked = rankNotams([
    { notam_id: "A1", notam_text: "BIRD ACTIVITY" },
    { notam_id: "A2", notam_text: "RWY 07L CLSD" },
    { notam_id: "A2", notam_text: "RWY 07L CLSD" },
  ])
  assert.deepEqual(ranked.map(n => [n.notam_id, n.score]), [["A2", 2], ["A1", 0]])
  assert.equal(rankNotams({ notam_id: "B1", notam_raw: "ILS U/S" })[0].score, 2)
  assert.deepEqual(rankNotams(undefined), [])
})

test("flightNotams groups by airport role", () => {
  const groups = flightNotams({
    origin: { icao_code: "WIII", notam: [{ notam_id: "X", notam_text: "TWY CLSD" }] },
    destination: { icao_code: "WIKK", notam: { notam_id: "Y", notam_text: "OBST" } },
    alternate: { icao_code: "WIPP" },
  })
  assert.deepEqual(groups.map(g => [g.code, g.role, g.notams.length]), [["WIII", "Departure", 1], ["WIKK", "Destination", 1], ["WIPP", "Alternate", 0]])
})

test("phaseNotamCounts sums every alternate and leaves missing phases null", async () => {
  const { phaseNotamCounts } = await import("./dispatch.js")
  assert.deepEqual(phaseNotamCounts({
    origin: { icao_code: "WIII", notam: [{ notam_id: "A", notam_text: "RWY CLSD" }, { notam_id: "A", notam_text: "dup" }] },
    destination: { icao_code: "WADD" },
    alternate: [{ icao_code: "WARR", notam: { notam_id: "B" } }, { icao_code: "WAHI", notam: [{ notam_id: "C" }, { notam_id: "D" }] }],
  }), { departure: 1, alternates: 3, arrival: 0 })
  assert.deepEqual(phaseNotamCounts({ origin: { icao_code: "WIII" } }), { departure: 0, alternates: null, arrival: null })
  assert.deepEqual(phaseNotamCounts(null), { departure: null, alternates: null, arrival: null })
})

test("briefingSummary reads SimBrief fields and keeps missing values null", async () => {
  const { briefingSummary } = await import("./dispatch.js")
  const summary = briefingSummary({
    origin: { icao_code: "WIII", iata_code: "CGK", name: "Soekarno-Hatta Intl" },
    destination: { icao_code: "WADD" },
    alternate: [{ icao_code: "WARR", iata_code: "SUB", ete: "1800" }, { icao_code: "WAHI", ete: "00:40:00" }, { iata_code: "XXX" }],
    times: { est_block: "6300", est_time_enroute: 5400 },
    params: { request_id: "1a2b3c4d5e6f7", time_generated: "1790000000" },
    crew: { cpt: "Jane Doe", dx: "Lee" },
    aircraft: { icaocode: "A20N", reg: "PK-IJV", name: "A320-271N", engines: "PW1127G" },
  })
  assert.deepEqual(summary.origin, { icao: "WIII", iata: "CGK", name: "Soekarno-Hatta Intl" })
  assert.deepEqual(summary.destination, { icao: "WADD", iata: null, name: null })
  assert.deepEqual(summary.alternates.map(({ icao, ete }) => [icao, ete]), [["WARR", 1800], ["WAHI", 2400]])
  assert.equal(summary.alternateTime, 1800)
  assert.equal(summary.blockTime, 6300)
  assert.equal(summary.flightTime, 5400)
  assert.equal(summary.plan, "5e6f7")
  assert.equal(summary.computed, 1790000000)
  assert.equal(summary.dispatcher, "Lee")
  assert.deepEqual(summary.crew, [{ role: "Captain", name: "Jane Doe" }, { role: "First officer", name: null }])
  assert.deepEqual(summary.aircraft, { reg: "PK-IJV", type: "A20N", name: "A320-271N", engines: "PW1127G" })

  const empty = briefingSummary({ alternate: { icao_code: "WARR" }, times: { est_block: "" }, crew: {} })
  assert.deepEqual([empty.blockTime, empty.flightTime, empty.alternateTime, empty.plan, empty.computed, empty.dispatcher],
    [null, null, null, null, null, null])
  assert.deepEqual(empty.aircraft, { reg: null, type: null, name: null, engines: null })
})

test("navlog legs keep fix order and distinguish zero from missing data", async () => {
  const { navlogLegs } = await import("./dispatch.js")
  const log = { fix: [
    { ident: "WIII", time_total: "0" },
    { ident: { value: "TOC" }, via_airway: "DCT", altitude_feet: "31000", track_mag: "005",
      distance: "20.5", time_total: "600", fuel_plan_onboard: "5000" },
    { ident: "TOD", distance: "10" },
    { ident: "WIPP", distance: "", fuel_plan_onboard: "0" },
    { ident: "NEXT", distance: "2" },
  ] }
  const legs = navlogLegs(log, "WIII")
  assert.deepEqual(legs.map(leg => leg.ident), ["WIII", "TOC", "TOD", "WIPP", "NEXT"])
  assert.deepEqual(legs.map(leg => leg.totalDistance), [0, 20.5, 30.5, null, null])
  const { fix, ...leg } = legs[1]
  assert.equal(fix.via_airway, "DCT")
  assert.deepEqual(leg, {
    ident: "TOC", airway: "DCT", altitude: 31000, track: 5,
    distance: 20.5, totalDistance: 20.5, elapsed: 600, fuel: 5000, position: null,
  })
  assert.equal(legs[0].elapsed, 0)
  assert.equal(legs[0].track, null)
  assert.equal(legs[3].fuel, 0)
  assert.equal(navlogLegs({ fix: { ident: "WIPP", distance: "15" } })[0].totalDistance, 15)
  assert.equal(navlogLegs({ fix: { ident: "WIPP" } }, "WIII")[0].totalDistance, null)
  assert.deepEqual(navlogLegs({ fix: [null, {}, { ident: "" }] }), [])
  assert.deepEqual(navlogLegs(null), [])
})

test("navlog handles SimBrief v2 fix arrays and alternate routes", async () => {
  const { navlogLegs, alternateNavlogLegs } = await import("./dispatch.js")
  const main = [{ ident: "WIII", distance: "0" }, { ident: "WIPP", distance: "110" }]
  const firstAlternate = [{ ident: "WIPP", distance: "0" }, { ident: "WIKK", distance: "96" }]
  const secondAlternate = [{ ident: "WIPT", distance: "220" }]
  assert.deepEqual(navlogLegs(main, "WIII").map(leg => leg.ident), ["WIII", "WIPP"])
  for (const data of [[firstAlternate, secondAlternate], [{ fix: firstAlternate }, { fix: secondAlternate }]]) {
    assert.deepEqual(alternateNavlogLegs(data, "WIPP").map(legs => legs.map(leg => leg.ident)), [["WIPP", "WIKK"], ["WIPT"]])
  }
  assert.deepEqual(alternateNavlogLegs(firstAlternate, "WIPP"), alternateNavlogLegs({ fix: firstAlternate }, "WIPP"))
  assert.equal(alternateNavlogLegs([firstAlternate], "WIPP")[0].at(-1).totalDistance, 96)
})

test("navlog map preserves coordinate gaps and wraps routes at the date line", async () => {
  const { navlogLegs, navlogMapRoutes } = await import("./dispatch.js")
  const primary = navlogLegs([
    { ident: "WEST", pos_lat: "0", pos_long: { value: "179" } },
    { ident: "EAST", pos_lat: "1", pos_long: "-179" },
    { ident: "MISSING", pos_lat: "  ", pos_long: "0" },
    { ident: "INVALID", pos_lat: "91", pos_long: "-177" },
    { ident: "ARR", pos_lat: "3", pos_long: "-178" },
  ])
  const alternate = navlogLegs([{ ident: "ALT", pos_lat: 2, pos_long: -176 }])
  assert.deepEqual(primary.map(leg => leg.position), [[0, 179], [1, -179], null, null, [3, -178]])
  assert.deepEqual(navlogMapRoutes(primary, [alternate]).map(({ alternate, segments }) => ({ alternate, segments })), [
    { alternate: false, segments: [[[0, 179], [1, 181]], [[3, 182]]] },
    { alternate: true, segments: [[[2, 184]]] },
  ])
  assert.deepEqual(navlogMapRoutes([], [primary.slice(2, 4)]), [])
})

test("windMatrix groups by stage, skips TOC/TOD, picks levels and nearest column", async () => {
  const { windMatrix } = await import("./dispatch.js")
  const level = (altitude, wind_dir, wind_spd, oat) => ({ altitude: String(altitude), wind_dir, wind_spd, oat })
  const groups = windMatrix({ navlog: { fix: [
    { ident: "AAA", stage: "CLB", altitude_feet: "17000", wind_data: { level: [level(10000, "62", "7", "10"), level(18000, "318", "4", "-4")] } },
    { ident: "TOC", stage: "CLB", altitude_feet: "35000" },
    { ident: "BBB", stage: "CRZ", altitude_feet: "35000", wind_data: { level: level(34000, "240", "35", "-48") } },
    { ident: "TOD", stage: "CRZ" },
  ] } })
  assert.deepEqual(groups.map(g => [g.label, g.rows.map(r => r.ident)]), [["Climb", ["AAA"]], ["Cruise", ["BBB"]]])
  assert.deepEqual(groups[0].rows[0].cells.slice(0, 3), [{ dir: 62, spd: 7, oat: 10 }, { dir: 318, spd: 4, oat: -4 }, null])
  assert.equal(groups[0].rows[0].nearest, 1)
  assert.deepEqual(groups[1].rows[0].cells[4], { dir: 240, spd: 35, oat: -48 })
  assert.deepEqual(windMatrix(null), [])
})

test("dispatch cache restores within 48 h of generation and drops older or corrupt entries", async () => {
  const { saveDispatch, loadDispatch } = await import("./dispatch.js")
  const store = new Map()
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) }
  const generated = 1_794_410_139
  const flight = { params: { time_generated: String(generated) } }
  saveDispatch(storage, "k", flight, [{ id: 1 }])
  assert.deepEqual(loadDispatch(storage, "k", generated * 1000 + 47 * 3600e3).manifest, [{ id: 1 }])
  assert.equal(loadDispatch(storage, "k", generated * 1000 + 49 * 3600e3), null)
  assert.equal(store.has("k"), false)
  store.set("k", "{not json")
  assert.equal(loadDispatch(storage, "k"), null)
  saveDispatch({ setItem() { throw new Error("QuotaExceeded") } }, "k", flight, [])
})

test("routeSigmets keeps valid SIGMETs that contain a fix at a level inside base/top", async () => {
  const { routeSigmets, sigmetTelex } = await import("./dispatch.js")
  const box = [{ lat: -9, lon: 112 }, { lat: -9, lon: 114 }, { lat: -7, lon: 114 }, { lat: -7, lon: 112 }, { lat: -9, lon: 112 }]
  const flight = { navlog: { fix: [{ pos_lat: "-8", pos_long: "113", altitude_feet: "35000" }, { pos_lat: "-2", pos_long: "106", altitude_feet: "35000" }] } }
  const sigmet = { firId: "WAAF", seriesId: "03", hazard: "TS", coords: box, base: 0, top: 45000, validTimeFrom: 100, validTimeTo: 1000 }
  assert.equal(routeSigmets(flight, [sigmet], 500).length, 1)
  assert.equal(routeSigmets(flight, [{ ...sigmet, top: 15000 }], 500).length, 0, "below cruise level")
  assert.equal(routeSigmets(flight, [{ ...sigmet, coords: box.map(p => ({ ...p, lon: p.lon + 20 })) }], 500).length, 0, "off route")
  assert.equal(routeSigmets(flight, [sigmet], 2000).length, 0, "expired")
  assert.match(sigmetTelex(sigmet), /^IJV OPS SIGWX ALERT ON ROUTE: WAAF SIGMET 03 TS SFC\/FL450 VALID 0001-0016Z$/)
})

test("routeSigmets matches AREAS SIGMETs on any ring", async () => {
  const { routeSigmets } = await import("./dispatch.js")
  const box = [{ lat: -9, lon: 112 }, { lat: -9, lon: 114 }, { lat: -7, lon: 114 }, { lat: -7, lon: 112 }, { lat: -9, lon: 112 }]
  const far = box.map(p => ({ ...p, lon: p.lon + 20 }))
  const flight = { navlog: { fix: [{ pos_lat: "-8", pos_long: "113", altitude_feet: "35000" }] } }
  const sigmet = { geom: "AREAS", coords: [far, box], base: 0, top: 45000, validTimeTo: 1000 }
  assert.equal(routeSigmets(flight, [sigmet], 500).length, 1)
  assert.equal(routeSigmets(flight, [{ ...sigmet, coords: [far, far] }], 500).length, 0, "no ring on route")
})

test("oooiTimes reads OOOI from downlinks only, latest wins", async () => {
  const { oooiTimes } = await import("./dispatch.js")
  assert.deepEqual(oooiTimes([
    { dir: "down", text: "WIII/WSSS OUT/0512" },
    { dir: "up", text: "IN 9999" },
    { dir: "down", text: "OFF/0520 ETA/0710" },
    { dir: "down", text: "OUT 0515" },
  ]), { OUT: "0515", OFF: "0520" })
})

test("telex builders produce uppercase summaries", async () => {
  const { ofpTelex, notamTelex } = await import("./dispatch.js")
  const flight = { general: { icao_airline: "IJV", flight_number: "807", initial_altitude: "35000", route: "dct" },
    origin: { icao_code: "WIII", notam: [{ notam_id: "1", notam_text: "rwy 07L clsd" }] }, destination: { icao_code: "WIKK" },
    times: { sched_out: "0" }, fuel: { plan_ramp: "5200" }, weights: { est_zfw: "52000" }, params: { units: "kgs" } }
  assert.match(ofpTelex(flight), /^IJV OPS OFP IJV807 WIII-WIKK ETD ---- .*CRZ FL350 BLOCK FUEL 5200 ZFW 52000 .* KGS .*RTE DCT$/)
  assert.equal(notamTelex(flight), "IJV OPS NOTAM DIGEST WIII: RWY 07L CLSD WIKK: NIL URGENT")
})

test("navlog entries belong to one dispatch and survive reloads", async () => {
  const { dispatchId, loadNavlogEntries, saveNavlogEntries } = await import("./dispatch.js")
  const store = new Map()
  const storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
  const a = dispatchId({ params: { request_id: "111", time_generated: "9" } })
  assert.equal(a, "111")
  assert.equal(dispatchId({ params: { time_generated: "9" } }), "9")
  saveNavlogEntries(storage, "k", a, { "p:0": { fuel: 5000 }, "a0:0": { note: "alt" } })
  assert.deepEqual(loadNavlogEntries(storage, "k", a), { "p:0": { fuel: 5000 }, "a0:0": { note: "alt" } })
  assert.deepEqual(loadNavlogEntries(storage, "k", "222"), {})
  assert.deepEqual(loadNavlogEntries(storage, "k", ""), {})
  store.set("k", "{bad")
  assert.deepEqual(loadNavlogEntries(storage, "k", a), {})
})

test("navlog entry validation", async () => {
  const { validUtcTime, parseFuel, dispatchFuelUnit } = await import("./dispatch.js")
  assert.deepEqual(["2359", "0000", "", "2400", "0960", "123", "12:30"].map(validUtcTime), [true, true, true, false, false, false, false])
  const flight = { fuel: { plan_ramp: "10000" } }
  assert.deepEqual(["4500", " 4500.5 ", "", "-1", "abc", "15000", "15001"].map(v => parseFuel(v, flight)), [4500, 4500.5, "", null, null, 15000, null])
  assert.equal(parseFuel("99999", {}), 99999)
  assert.deepEqual(["kgs", "LBS", "kg", ""].map(units => dispatchFuelUnit({ params: { units } })), ["kg", "lb", "kg", null])
})

test("fuel status, destination estimate and fuel-check reminder", async () => {
  const { fuelStatus, fuelCheckDue, takeoffTime, actualTakeoffFuel } = await import("./dispatch.js")
  const legs = [{ fuel: 9000, elapsed: 0 }, { fuel: 8000, elapsed: 600 }, { fuel: 6000, elapsed: 1800 }, { fuel: 3000, elapsed: 3600 }]
  assert.equal(fuelStatus(legs, {}).destinationEstimate, null)
  const status = fuelStatus(legs, { "p:1": { fuel: 7900 }, "p:2": { fuel: 5800 }, "a0:2": { fuel: 1 } })
  assert.deepEqual(status.rows.map(row => row.deviation), [null, -100, -200, null])
  assert.equal(status.latest.index, 2)
  assert.equal(status.destinationEstimate, 2800)
  const takeoffOnly = fuelStatus(legs, {}, { planned: 9000, actual: 9300 })
  assert.equal(takeoffOnly.latest.leg.ident, "Takeoff")
  assert.equal(takeoffOnly.destinationEstimate, 3300)
  assert.equal(fuelStatus(legs, { "p:1": { fuel: 7900 } }, { planned: 9000, actual: 9300 }).destinationEstimate, 2900)
  assert.equal(actualTakeoffFuel({ fuel: { taxi: "300" } }, { release: { ramp: 9600 } }), 9300)
  assert.equal(actualTakeoffFuel({ fuel: { taxi: "300" } }, {}), null)
  const etos = legs.map(leg => 1000 + leg.elapsed)
  assert.equal(fuelCheckDue(legs, {}, etos, 1000 + 700), 1)
  assert.equal(fuelCheckDue(legs, { "p:1": { fuel: 7900 } }, etos, 1000 + 700), -1)
  assert.equal(fuelCheckDue(legs, { "p:1": { fuel: 7900 } }, etos, 1000 + 2000), 2)
  assert.equal(fuelCheckDue(legs, {}, legs.map(() => null), 99999), -1)
  assert.equal(takeoffTime({ times: { est_out: "3600", taxi_out: "600" } }), 4200)
  assert.equal(takeoffTime({ times: { est_off: "4000", est_out: "3600" } }), 4000)
})

test("revised ETOs follow airborne time and the latest ATO, across midnight", async () => {
  const { revisedEtos, utcTimeNear } = await import("./dispatch.js")
  const day = 20000 * 86400
  assert.equal(utcTimeNear("0005", day - 600), day + 300)
  assert.equal(utcTimeNear("2355", day + 600), day - 300)
  assert.equal(utcTimeNear("12:00", day), null)
  const legs = [{ elapsed: 600 }, { elapsed: 1200 }, { elapsed: null }, { elapsed: 2400 }]
  const takeoff = day + 3600 // 0100Z
  assert.deepEqual(revisedEtos(legs, {}, takeoff), [takeoff + 600, takeoff + 1200, null, takeoff + 2400])
  assert.deepEqual(revisedEtos(legs, { dep: { off: "0105" } }, takeoff), [day + 3900 + 600, day + 3900 + 1200, null, day + 3900 + 2400])
  // ATO 4 min late at leg 0 pushes later estimates by 4 min
  assert.deepEqual(revisedEtos(legs, { "p:0": { ato: "0114" } }, takeoff), [takeoff + 600, takeoff + 1440, null, takeoff + 2640])
  assert.deepEqual(revisedEtos(legs, {}, null), [null, null, null, null])
})

test("alternate ETOs start at the primary arrival, as SimBrief alternate time_total counts from the destination", async () => {
  const { revisedEtos, diversionStart } = await import("./dispatch.js")
  const day = 20000 * 86400
  const takeoff = day + 3600 // 0100Z
  const primary = [{ elapsed: 600 }, { elapsed: 3600 }]
  const alternate = [{ elapsed: 300 }, { elapsed: 1500 }]
  const start = diversionStart(primary, {}, takeoff)
  assert.equal(start, takeoff + 3600)
  assert.deepEqual(revisedEtos(alternate, { dep: { off: "0110" } }, start, "a0"), [start + 300, start + 1500])
  // Destination ATO 0205 (5 min late) moves the diversion start
  assert.equal(diversionStart(primary, { "p:1": { ato: "0205" } }, takeoff), day + 7500)
  assert.equal(diversionStart([], {}, takeoff), null)
})

test("flightProgress uses the latest ATO, then time since airborne", async () => {
  const { flightProgress } = await import("./dispatch.js")
  const day = 20000 * 86400
  const flight = { times: { est_out: day + 3000, est_off: day + 3600 } }
  const legs = [{ ident: "A", elapsed: 600, totalDistance: 100 }, { ident: "B", elapsed: 1800, totalDistance: 300 }, { ident: "C", elapsed: 3600, totalDistance: 400 }]
  const planned = flightProgress(flight, legs, {}, day + 4000)
  assert.deepEqual([planned.phase, planned.fraction, planned.etd, planned.eta], ["Scheduled", 0, day + 3000, day + 7200])
  assert.equal(flightProgress(flight, legs, { dep: { out: "0052" } }, day).phase, "Taxi out")
  const airborne = flightProgress(flight, legs, { dep: { off: "0100" } }, day + 3600 + 1800)
  assert.deepEqual([airborne.phase, airborne.fraction, airborne.basis], ["En route", 0.5, "time since airborne"])
  const ato = flightProgress(flight, legs, { "p:1": { ato: "0130" } }, day)
  assert.deepEqual([ato.fraction, ato.flownNm, ato.basis], [0.75, 300, "ATO at B"])
  assert.deepEqual([flightProgress(flight, legs, { "p:2": { ato: "0200" } }).phase, flightProgress(flight, legs, { "p:2": { ato: "0200" } }).fraction], ["Arrived", 1])
})

test("release entry validation", async () => {
  const { parseReleaseNumber } = await import("./dispatch.js")
  assert.deepEqual(["", "142", "79", "201", "1.5e3", "-1"].map(v => parseReleaseNumber(v, { min: 80, max: 200 })), ["", 142, null, null, null, null])
  assert.equal(parseReleaseNumber("61000.5"), 61000.5)
})

test("vAMSYS booking without an OFP supplies the route and times, not NOTAMs", async t => {
  const { importVamsysDispatch, dispatchId, flightProgress, phaseNotamCounts } = await import("./dispatch.js")
  t.mock.method(globalThis, "fetch", async () => Response.json({
    booking: { id: 19, callsign: "GIA404", flight_number: "404", departure_time: "2026-12-05T10:00:00Z",
      arrival_time: "2026-12-05T11:00:00Z", estimated_arrival_time: "2026-12-05T11:30:00Z" },
    origin: { icao_code: "WIII" }, destination: { icao_code: "WADD" },
  }))
  const flight = await importVamsysDispatch()
  assert.equal(dispatchId(flight), "vamsys-booking-19")
  assert.equal(flight.atc.callsign, "GIA404")
  assert.equal(flightProgress(flight, [], {}).eta, Date.parse("2026-12-05T11:30:00Z") / 1000)
  assert.deepEqual(phaseNotamCounts(flight), { departure: null, alternates: null, arrival: null })
})

test("linked vAMSYS OFP preserves the flight plan and uses its flight number", async t => {
  const { importVamsysDispatch, flightNumber } = await import("./dispatch.js")
  t.mock.method(globalThis, "fetch", async () => Response.json({
    booking: { id: 19, flight_number: "403" },
    ofp: { origin: { icao_code: "WIII", notam: { notam_id: "A1", notam_text: "RWY CLSD" } },
      destination: { icao_code: "WADD" }, general: { icao_airline: "IJV", flight_no: "404" } },
  }))
  const flight = await importVamsysDispatch()
  assert.equal(flightNumber(flight), "IJV404")
  assert.equal(flightNotams(flight)[0].notams[0].text, "RWY CLSD")
  assert.ok(!flight.bookingOnly)
})

test("FOO name is the pilot's custom name, else a stable Indonesian name per dispatch", async () => {
  const { withFooName, briefingSummary } = await import("./dispatch.js")
  const flight = { params: { request_id: "123456" }, crew: { cpt: "Jane Doe", dx: "IRENE RAY" } }
  const generated = withFooName(flight).crew.dx
  assert.notEqual(generated, "IRENE RAY")
  assert.match(generated, /^\S+ \S+$/)
  assert.equal(withFooName(flight).crew.dx, generated)
  assert.notEqual(withFooName({ params: { request_id: "654321" } }).crew.dx, undefined)
  assert.equal(withFooName(flight, "  Budi Santoso ").crew.dx, "Budi Santoso")
  assert.equal(withFooName(flight).crew.cpt, "Jane Doe")
  assert.equal(flight.crew.dx, "IRENE RAY")
  assert.equal(briefingSummary(withFooName(flight, "Budi Santoso")).dispatcher, "Budi Santoso")
})

test("crew: the signed-in pilot is captain, the first officer an Indonesian name apart from the FOO", async () => {
  const { withCrew, withFooName, briefingSummary } = await import("./dispatch.js")
  const flight = withFooName({ params: { request_id: "123456" }, crew: { cpt: "...... ......", fo: "LEO SUAREZ" } })
  const crewed = withCrew(flight, "Capt. Andi Pratama")
  assert.equal(briefingSummary(crewed).crew[0].name, "ANDI PRATAMA")
  assert.notEqual(crewed.crew.fo, "LEO SUAREZ")
  assert.match(crewed.crew.fo, /^[A-Z]+( [A-Z]+)+$/)
  assert.equal(withCrew(flight, "Capt. Andi Pratama").crew.fo, crewed.crew.fo)
  assert.notEqual(crewed.crew.fo, crewed.crew.dx.toUpperCase())
  assert.equal(withCrew(flight, "").crew.cpt, "...... ......")
  assert.equal(flight.crew.fo, "LEO SUAREZ")
})

test("generated crew names include the tribute names", async () => {
  const { indonesianName } = await import("./manifest.js")
  const names = new Set(Array.from({ length: 2000 }, (_, i) => indonesianName(`seed-${i}`)))
  for (const tribute of ["Zulfachri Harahap", "Tristan Kenneth Liu", "Muhammad Rafif Fauzan"]) assert.ok(names.has(tribute), tribute)
})

test("weights and fuel strip derives MDF and its margin, keeping missing figures null", async () => {
  const { weightsAndFuel } = await import("./dispatch.js")
  const strip = weightsAndFuel({
    params: { units: "kgs" }, weights: { est_tow: "218919", est_ldw: "177562" },
    fuel: { plan_ramp: "61000", plan_takeoff: "60400", min_takeoff: "58674", plan_landing: "9517", alternate_burn: "4440", reserve: "3000" },
    navlog: { fix: [{ ident: "WIII" }, { ident: "TOC", fuel_plan_onboard: "45400" }] },
  })
  assert.deepEqual(strip, { unit: "kg", takeoffWeight: 218919, landingWeight: 177562, block: 61000, takeoff: 60400, minTakeoff: 58674,
    toc: 45400, landing: 9517, mdf: 7440, mdfMargin: 2077 })
  const derived = weightsAndFuel({ fuel: { plan_takeoff: "8000", enroute_burn: "5000", extra: "500", alternate_burn: "1500", reserve: "1100" } })
  assert.deepEqual([derived.landing, derived.minTakeoff, derived.mdf, derived.mdfMargin], [3000, 7500, 2600, 400])
  const empty = weightsAndFuel({ bookingOnly: true })
  assert.deepEqual([empty.block, empty.toc, empty.mdf, empty.mdfMargin, empty.unit], [null, null, null, null, null])
})

test("fuel at TOC reads SimBrief v2 navlog arrays", async () => {
  const { weightsAndFuel } = await import("./dispatch.js")
  assert.equal(weightsAndFuel({ navlog: [{ ident: "WIII" }, { ident: "TOC", fuel_plan_onboard: "3900" }] }).toc, 3900)
})

test("wind matrix and SIGWX read SimBrief v2 (LIDO) navlog arrays", async () => {
  const { windMatrix, routeSigmets } = await import("./dispatch.js")
  const flight = { params: { ofp_layout: "LIDO" }, navlog: [
    { ident: "TOC", stage: "CLB", altitude_feet: "34000", pos_lat: "-6.5", pos_long: "107", wind_data: [{ altitude: "34000", wind_dir: "23", wind_spd: "11", oat: "-39" }] },
    { ident: "POROX", stage: "CRZ", altitude_feet: "34000", pos_lat: "-7", pos_long: "108", wind_data: [{ altitude: "30000", wind_dir: "57", wind_spd: "6", oat: "-28" }, { altitude: "34000", wind_dir: "23", wind_spd: "11", oat: "-39" }] },
  ] }
  const cruise = windMatrix(flight).find(group => group.label === "Cruise")
  assert.deepEqual(cruise.rows.map(row => [row.ident, row.cells[4]]), [["POROX", { dir: 23, spd: 11, oat: -39 }]])
  const sigmet = { geom: "AREA", coords: [{ lat: -6, lon: 107.5 }, { lat: -8, lon: 107.5 }, { lat: -8, lon: 108.5 }, { lat: -6, lon: 108.5 }], base: 20000, top: 40000, validTimeTo: 2e9 }
  assert.equal(routeSigmets(flight, [sigmet], 1e9).length, 1)
})
