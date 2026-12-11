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
        // Corners cut like the site's tags; a clip path hides rings, so keyboard focus underlines the label.
        "flex h-8 shrink-0 items-center gap-1.5 tag-chamfer bg-muted text-sm font-medium whitespace-nowrap text-foreground/70 transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:text-foreground focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4 dark:text-muted-foreground dark:hover:text-foreground",
        active &&
          "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground dark:text-primary-foreground dark:hover:text-primary-foreground"
      )}
    >
      {children}
    </Link>
  )
}
