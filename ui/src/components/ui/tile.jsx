import { cn } from "cn"

// Utilities sit above the components layer, so a tone overrides the default `.briefing-tile` surface and ink.
const tones = {
  default: "",
  success: "border-status-success/40 bg-status-success-bg text-status-success",
  warning: "border-status-warning/40 bg-status-warning-bg text-status-warning",
  danger: "border-status-danger/40 bg-status-danger-bg text-status-danger",
  info: "border-status-info/40 bg-status-info-bg text-status-info",
}

function Tile({ icon: Icon, title, meta, value, tone = "default", onClick, disabled, className, children, ...props }) {
  const ink = tone !== "default" && "text-inherit"
  const body = <>
    <span className={cn("briefing-tile-head", ink)}>
      {Icon && <Icon aria-hidden="true" />}{title}
    </span>
    {value != null && <span className={cn("briefing-count", ink)}>{value}</span>}
    {meta && <span className={cn("briefing-meta", ink)}>{meta}</span>}
    {children}
  </>
  const classes = cn("briefing-tile", tones[tone], onClick && ink && "hover:brightness-95 dark:hover:brightness-110", className)
  return onClick
    ? <button type="button" data-slot="tile" data-tone={tone} className={cn(classes, "min-h-11")} onClick={onClick} disabled={disabled} {...props}>{body}</button>
    : <div data-slot="tile" data-tone={tone} className={classes} {...props}>{body}</div>
}

export { Tile }
