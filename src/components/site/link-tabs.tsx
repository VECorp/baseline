"use client"

import type { Route } from "next"
import Link from "next/link"
import type { ReactNode } from "react"

import { cn } from "@/lib/utils"
import { keepCurrentInView } from "./scroll-row"

export type LinkTab = { key: string; href: Route; label: ReactNode; active: boolean }

/** A segmented row of links that looks like Tabs (for filters kept in the URL). */
export function LinkTabs({ label, tabs, className }: { label: string; tabs: LinkTab[]; className?: string }) {
  return (
    <nav
      aria-label={label}
      className={cn("relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}
      ref={keepCurrentInView}
    >
      <div className="inline-flex gap-1">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            scroll={false}
            aria-current={tab.active ? "page" : undefined}
            className={cn(
              // Segments with cut corners, like the site's tags; a clip path hides rings, so keyboard focus underlines the label.
              "flex h-8 shrink-0 items-center gap-1.5 bg-muted tag-chamfer text-sm font-medium whitespace-nowrap text-foreground/70 transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:text-foreground focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4 dark:text-muted-foreground dark:hover:text-foreground",
              tab.active &&
                "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground dark:text-primary-foreground dark:hover:text-primary-foreground"
            )}
          >
            {tab.label}
          </Link>
        ))}
      </div>
    </nav>
  )
}
