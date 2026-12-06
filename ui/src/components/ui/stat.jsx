import { cn } from "cn"

function Stat({ label, value, hint, className, ...props }) {
  return (
    <div data-slot="stat" className={cn("min-w-0 space-y-0.5", className)} {...props}>
      <dt className="text-xs font-semibold tracking-[0.03em] text-muted-foreground uppercase">{label}</dt>
      <dd className="font-mono text-base font-semibold tabular-nums break-words">{value}</dd>
      {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
    </div>
  )
}

function StatGrid({ className, ...props }) {
  return <dl data-slot="stat-grid" className={cn("grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3", className)} {...props} />
}

export { Stat, StatGrid }
