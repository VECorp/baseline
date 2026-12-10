import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/** A section's title (led by a brand-color hex marker), a line about it, and an action on the right. */
export function SectionHeading({
  id,
  title,
  description,
  action,
  level: Heading = "h2",
  className,
}: {
  /** The heading's id, for aria-labelledby. */
  id?: string
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  level?: "h2" | "h3"
  className?: string
}) {
  return (
    <div className={cn("flex items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        <Heading id={id} className="section-title text-[1.6rem] sm:text-[2rem]">
          {title}
        </Heading>
        {description ? <p className="mt-1.5 text-pretty text-muted-foreground">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}
