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
      <div className="inline-flex gap-1.5 py-0.5">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            scroll={false}
            aria-current={tab.active ? "page" : undefined}
            className={cn(
              "flex h-8 shrink-0 items-center gap-1.5 rounded-full border bg-background px-3.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
              tab.active && "border-foreground bg-foreground text-background hover:text-background"
            )}
          >
            {tab.label}
          </Link>
        ))}
      </div>
    </nav>
  )
}
