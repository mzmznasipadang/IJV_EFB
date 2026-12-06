import assert from "node:assert/strict"
import { test } from "node:test"
import { flightNotams, notamKey } from "./dispatch.js"
import { notificationCount, unreadNotams, uplinkTelex } from "./notifications.js"

test("uplinkTelex keeps uplinks since generation and flags unread by seenAt", () => {
  const items = uplinkTelex([
    { time: 50, dir: "up", text: "OLD" },
    { time: 150, dir: "down", text: "PILOT" },
    { time: 200, dir: "up", text: "NEW" },
    { time: 300, dir: "up", text: "NEWER" },
  ], 100, 250)
  assert.deepEqual(items.map(i => [i.title, i.unread]), [["NEW", false], ["NEWER", true]])
})

test("unreadNotams skips read NOTAMs and counts the rest per airport", () => {
  const flight = { origin: { icao_code: "WIII", notam: [{ notam_id: "A1", notam_text: "RWY CLSD" }, { notam_id: "A2", notam_text: "BIRD" }] } }
  const [first] = unreadNotams(flight)
  assert.equal(first.title, "WIII · 2 unread NOTAMs")
  assert.equal(first.detail, "1 priority")
  const [, bird] = flightNotams(flight)[0].notams
  const read = { [notamKey("WIII", bird)]: true }
  assert.equal(unreadNotams(flight, read)[0].title, "WIII · 1 unread NOTAM")
})

test("unreadNotams counts an airport once when it has several roles", () => {
  const apt = { icao_code: "LKPR", notam: [{ notam_id: "A1", notam_text: "RWY CLSD" }, { notam_id: "A2", notam_text: "BIRD" }] }
  const items = unreadNotams({ origin: apt, alternate: apt })
  assert.equal(items.filter(i => i.id === "notam-LKPR").length, 1)
  assert.equal(notificationCount(items), 2)
})

test("notificationCount sums NOTAM counts, unread telex and sigwx", () => {
  assert.equal(notificationCount([
    { kind: "notam", count: 3, unread: true }, { kind: "telex", unread: true },
    { kind: "telex", unread: false }, { kind: "sigwx", unread: true },
  ]), 5)
})
