import * as React from "react"
import { cn } from "cn"

function Section({ title, action, className, children, ...props }) {
  const id = React.useId()
  return (
    <section data-slot="section" aria-labelledby={id} className={cn("panel", className)} {...props}>
      <header className="section-bar">
        <h2 id={id} className="section-title">{title}</h2>
        {action && <div className="ml-auto flex items-center gap-2">{action}</div>}
      </header>
      <div className="p-4">{children}</div>
    </section>
  )
}

export { Section }
