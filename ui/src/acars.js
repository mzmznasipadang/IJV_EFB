export const validCallsign = callsign => /^[A-Z0-9]{3,8}$/.test(callsign)

export const inboxUrl = "/ops/index.php?acars_inbox=1"

export const networks = [["ivao", "IVAO"], ["vatsim", "VATSIM"]]

const networkKey = id => `ijv-efb-network:${id}`
export function flightNetwork(id) {
  try { const value = localStorage.getItem(networkKey(id)); return networks.some(([key]) => key === value) ? value : null } catch { return null }
}
export function saveFlightNetwork(id, network) {
  try { localStorage.setItem(networkKey(id), network) } catch {}
}

export function sendTelex(to, text, { signal, network = "ivao" } = {}) {
  return postTelex("/ops/index.php?hoppie=1", to, text, 20000, signal, network)
}

export function replyTelex(to, text, network = "ivao") {
  // The staff check can take two 7-second requests before the 15-second Hoppie send.
  return postTelex(inboxUrl, to, text, 35000, undefined, network)
}

async function postTelex(url, to, text, timeoutMs, signal, network) {
  const timeout = AbortSignal.timeout(timeoutMs)
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // Server rejects anything outside [\x20-\x7A\x7C\x7E]{1,1500} after uppercasing
    body: JSON.stringify({ to, network, text: String(text).toUpperCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x21-\x7A\x7C\x7E]+/g, " ").trim().slice(0, 1500) }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.ok !== true) throw new Error(result?.error || "Hoppie ACARS is unavailable.")
}
