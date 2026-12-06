import { useEffect, useLayoutEffect, useState } from "react"
import { Monitor, Moon, Sun } from "lucide-react"

export const appearanceOptions = [
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
  ["system", "System", Monitor],
]

const changed = "ijv-efb-appearance-change"

export function useAppearance() {
  const [appearance, setAppearance] = useState(() => document.documentElement.dataset.appearance || "system")
  useLayoutEffect(() => {
    const device = matchMedia("(prefers-color-scheme: dark)")
    const sync = () => {
      const dark = appearance === "dark" || (appearance === "system" && device.matches)
      document.documentElement.classList.toggle("dark", dark)
      document.documentElement.dataset.appearance = appearance
      document.querySelector('meta[name="theme-color"]').content = dark ? "#111824" : "#eef0f4"
    }
    sync()
    if (appearance !== "system") return
    device.addEventListener("change", sync)
    return () => device.removeEventListener("change", sync)
  }, [appearance])
  // The toolbar menu and the Settings page each hold this hook; keep them in step.
  useEffect(() => {
    const listen = event => setAppearance(event.detail)
    window.addEventListener(changed, listen)
    return () => window.removeEventListener(changed, listen)
  }, [])

  function chooseAppearance(value) {
    setAppearance(value)
    try {
      localStorage.setItem("ijv-efb-appearance", value)
    } catch {}
    window.dispatchEvent(new CustomEvent(changed, { detail: value }))
  }
  return [appearance, chooseAppearance]
}
