import type { Route } from "next"
import Link from "next/link"
import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/** A pill-shaped filter link; the active one is filled. Filters live in the URL. */
export function FilterChip({
  href,
  active,
  scroll,
  children,
}: {
  href: Route
  active: boolean
  /** Pass false to keep the scroll position (for filters below the fold). */
  scroll?: boolean
  children: ReactNode
}) {
  return (
    <Link
      href={href}
      scroll={scroll}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-8 shrink-0 items-center gap-1.5 rounded-full border bg-background px-3.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
        active && "border-foreground bg-foreground text-background hover:text-background"
      )}
    >
      {children}
    </Link>
  )
}
