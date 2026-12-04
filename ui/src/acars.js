export const validCallsign = callsign => /^[A-Z0-9]{3,8}$/.test(callsign)

export const inboxUrl = "/ops/index.php?acars_inbox=1"

export function sendTelex(to, text, { signal } = {}) {
  return postTelex("/ops/index.php?hoppie=1", to, text, 20000, signal)
}

export function replyTelex(to, text) {
  // The staff check can take two 7-second requests before the 15-second Hoppie send.
  return postTelex(inboxUrl, to, text, 35000)
}

async function postTelex(url, to, text, timeoutMs, signal) {
  const timeout = AbortSignal.timeout(timeoutMs)
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ to, text }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.ok !== true) throw new Error(result?.error || "Hoppie ACARS is unavailable.")
}
