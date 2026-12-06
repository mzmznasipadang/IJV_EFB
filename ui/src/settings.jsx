import { useState } from "react"
import { LogOut, Settings as SettingsIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Section } from "@/components/ui/section"
import { fooNameKey } from "./dispatch"
import { appearanceOptions, useAppearance } from "./appearance"

const callsign = JSON.parse(document.getElementById("efb-config").textContent).pilotCallsign
const dataActions = [
  ["navlog", "Clear navlog entries and NOTAM read marks", `ijv-efb-navlog:${callsign}`],
  ["dispatch", "Clear cached dispatch", `ijv-efb-dispatch:${callsign}`],
]

export function Settings() {
  const [appearance, chooseAppearance] = useAppearance()
  const [confirming, setConfirming] = useState("")
  const [status, setStatus] = useState("")
  const [foo, setFoo] = useState(() => { try { return localStorage.getItem(fooNameKey) || "" } catch { return "" } })

  function saveFoo(event) {
    event.preventDefault()
    try { foo.trim() ? localStorage.setItem(fooNameKey, foo.trim()) : localStorage.removeItem(fooNameKey) } catch {}
    setStatus(foo.trim() ? `Flight Operations Officer set to ${foo.trim()}. Reloading…` : "A generated Indonesian name will be used. Reloading…")
    setTimeout(() => location.reload(), 600)
  }

  function clear(id, key) {
    try { localStorage.removeItem(key) } catch {}
    setConfirming("")
    setStatus(`${id === "navlog" ? "Navlog entries and NOTAM read marks" : "Cached dispatch"} cleared. Reloading…`)
    setTimeout(() => location.reload(), 600) // loaded state lives in memory and would be written back
  }

  return <div className="space-y-4">
    <header className="page-banner"><h1 className="page-title"><SettingsIcon aria-hidden="true" />Settings</h1></header>
    <Section title="Appearance">
      <div role="radiogroup" aria-label="Appearance" className="flex flex-wrap gap-2">
        {appearanceOptions.map(([value, label, Icon]) => <Button key={value} type="button" role="radio" aria-checked={appearance === value}
          variant={appearance === value ? "default" : "outline"} className="min-h-11 min-w-28" onClick={() => chooseAppearance(value)}>
          <Icon aria-hidden="true" />{label}
        </Button>)}
      </div>
    </Section>
    <Section title="Flight Operations Officer">
      <form className="flex flex-wrap items-end gap-3" onSubmit={saveFoo}>
        <div className="min-w-0 grow basis-56">
          <Label className="mb-2" htmlFor="foo-name">FOO name on the OFP and dispatch release</Label>
          <Input id="foo-name" className="min-h-11" maxLength={40} value={foo} placeholder="Leave blank for a generated Indonesian name"
            onChange={event => setFoo(event.target.value)} />
        </div>
        <Button type="submit" className="min-h-11">Save</Button>
      </form>
      <p className="secondary-copy mt-2">Blank gives each dispatch its own Indonesian name, which stays the same for that dispatch.</p>
    </Section>
    <Section title="On-device data">
      <p className="secondary-copy mb-3">Stored only in this browser for {callsign}.</p>
      <div className="space-y-2">
        {dataActions.map(([id, label, key]) => <div key={id} className="flex flex-wrap items-center gap-2">
          {confirming === id ? <>
            <span className="text-sm font-semibold">Are you sure?</span>
            <Button variant="destructive" className="min-h-11" onClick={() => clear(id, key)}>Yes, clear</Button>
            <Button variant="outline" className="min-h-11" onClick={() => setConfirming("")}>Cancel</Button>
          </> : <Button variant="outline" className="min-h-11" onClick={() => setConfirming(id)}>{label}</Button>}
        </div>)}
      </div>
      <p className="secondary-copy mt-3" role="status">{status}</p>
    </Section>
    <Section title="Account">
      <Button variant="outline" className="min-h-11" onClick={() => {
        try { dataActions.forEach(([, , key]) => localStorage.removeItem(key)) } catch {}
        fetch("/ops/index.php?logout=1", { method: "POST" }).finally(() => location.assign("/index.php"))
      }}><LogOut aria-hidden="true" />Sign out</Button>
    </Section>
  </div>
}
