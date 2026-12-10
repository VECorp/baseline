"use client"

import { LuTimer } from "react-icons/lu"

import { useNow } from "@/hooks/use-now"
import { formatTimeLeft } from "@/lib/format"
import { cn } from "@/lib/utils"

/**
 * "Starts in 2d 4h", ticking. It holds its space until the browser knows the
 * time, then disappears once the moment has passed. Always shown next to the
 * date itself, so screen readers skip the ticking.
 */
export function Countdown({
  to,
  label = "Starts in",
  className,
  timeClassName = "text-foreground",
}: {
  to: Date
  label?: string
  className?: string
  /** The ticking part stands out from the label (on dark art, pass a light color). */
  timeClassName?: string
}) {
  const now = useNow(1000)
  const left = now ? formatTimeLeft(to, now) : ""
  if (left === null) return null
  return (
    <span aria-hidden className={cn("inline-flex items-center gap-1.5", className)}>
      <LuTimer className="size-4 shrink-0" />
      <span>
        {label}{" "}
        <span className={cn("inline-block min-w-[5.5ch] font-semibold tabular-nums", timeClassName)}>{left}</span>
      </span>
    </span>
  )
}
