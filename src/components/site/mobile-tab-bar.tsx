"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Suspense } from "react"

import { cn } from "@/lib/utils"
import { isActive, MOBILE_TABS } from "./nav-items"

/** App-style bottom navigation for phones. The active tab resolves behind Suspense. */
export function MobileTabBar() {
  return (
    <Suspense fallback={<TabBar pathname={null} />}>
      <ActiveTabBar />
    </Suspense>
  )
}

function ActiveTabBar() {
  return <TabBar pathname={usePathname()} />
}

function TabBar({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
        {MOBILE_TABS.map((item) => {
          const active = pathname !== null && isActive(pathname, item.href)
          const Icon = item.icon
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-full flex-col items-center justify-center gap-1 text-[0.68rem] font-medium text-muted-foreground transition-colors outline-none focus-visible:text-foreground",
                  active && "text-foreground"
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                    active && "bg-brand/15 text-brand-ink"
                  )}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
                {item.shortLabel ?? item.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
