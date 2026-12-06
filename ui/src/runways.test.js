import assert from "node:assert/strict"
import { test } from "node:test"
import { estimateActive, metarWind, runwayWinds } from "./runways.js"

const single = [{ le: "09", he: "27", le_heading: 90, he_heading: 270, length_m: 3000 }]
const byEnd = (list, end) => list.find(e => e.end === end)

test("headwind, crosswind side and tailwind", () => {
  // Wind from 090 at 10 kt: dead ahead on 09, dead behind on 27.
  const ends = runwayWinds(single, { direction: 90, speed: 10 })
  assert.equal(byEnd(ends, "09").headwind, 10)
  assert.equal(byEnd(ends, "09").crosswind, 0)
  assert.equal(byEnd(ends, "27").tailwind, true)
  assert.equal(byEnd(ends, "27").headwind, -10)
  // Wind from 180 (south) on heading 090: from the right on 09, from the left on 27.
  const cross = runwayWinds(single, { direction: 180, speed: 10 })
  assert.deepEqual([byEnd(cross, "09").crosswind, byEnd(cross, "09").crossSide], [10, "R"])
  assert.equal(byEnd(cross, "27").crossSide, "L")
  assert.equal(byEnd(cross, "09").tailwind, false)
})

test("gust components use the gust speed", () => {
  const e = byEnd(runwayWinds(single, { direction: 60, speed: 10, gust: 20 }), "09")
  assert.equal(e.headwind, 8.7)
  assert.equal(e.gustHeadwind, 17.3)
  assert.equal(e.gustCrosswind, 10)
  assert.equal(e.crossSide, "L")
})

test("calm wind prefers the longest runway, both directions active", () => {
  const rw = [...single, { le: "02", he: "20", le_heading: 20, he_heading: 200, length_m: 4000 }]
  const list = estimateActive(rw, { direction: 90, speed: 2 })
  assert.deepEqual(list.filter(e => e.active).map(e => e.end).sort(), ["02", "20"])
  assert.equal(list[0].length, 4000)
})

test("variable wind has no components and falls back to longest runway", () => {
  const wind = metarWind({ wdir: "VRB", wspd: 8 })
  assert.equal(wind.variable, true)
  const list = estimateActive(single, wind)
  assert.equal(list[0].headwind, null)
  assert.equal(list.every(e => e.active), true)
})

test("metarWind parses numeric fields", () => {
  assert.deepEqual(metarWind({ wdir: 270, wspd: 12, wgst: 22 }), { direction: 270, variable: false, speed: 12, gust: 22 })
  assert.deepEqual(metarWind({}), { direction: null, variable: false, speed: 0, gust: null })
})

test("parallel runways are all marked on the best end", () => {
  const rw = [
    { le: "02L", he: "20R", le_heading: 23, he_heading: 203, length_m: 4000 },
    { le: "02R", he: "20L", le_heading: 23, he_heading: 203, length_m: 3600 },
    { le: "07", he: "25", le_heading: 70, he_heading: 250, length_m: 2000 },
  ]
  const list = estimateActive(rw, { direction: 20, speed: 12 })
  const active = list.filter(e => e.active).map(e => e.end).sort()
  assert.deepEqual(active, ["02L", "02R", "07"])
})

test("missing heading falls back to the ident number", () => {
  const e = byEnd(runwayWinds([{ le: "09", he: "27" }], { direction: 90, speed: 10 }), "09")
  assert.equal(e.heading, 90)
  assert.equal(e.headwind, 10)
  const none = runwayWinds([{ le: "H1", he: "H2" }], { direction: 90, speed: 10 })
  assert.equal(none[0].headwind, null)
})
