"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Suspense } from "react"

import { cn } from "@/lib/utils"
import { isActive, MAIN_NAV } from "./nav-items"

/** Header links: muted until hovered; the current page gets a glowing brand-color bar along the header's edge. */
function navItemClass(active: boolean) {
  return cn(
    "relative flex h-full items-center px-3 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:text-foreground focus-visible:underline focus-visible:underline-offset-4",
    "after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-brand after:opacity-0 after:shadow-[0_0_10px_1px_var(--brand)] after:transition-opacity",
    active && "text-foreground after:opacity-100"
  )
}

function NavLinks({ pathname, className }: { pathname: string | null; className?: string }) {
  return (
    <nav aria-label="Main" className={cn("h-full", className)}>
      <ul className="flex h-full items-stretch gap-1">
        {MAIN_NAV.map((item) => {
          const active = pathname !== null && isActive(pathname, item.href)
          return (
            <li key={item.href} className="flex">
              <Link href={item.href} aria-current={active ? "page" : undefined} className={navItemClass(active)}>
                {item.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

function ActiveNavLinks({ className }: { className?: string }) {
  return <NavLinks pathname={usePathname()} className={className} />
}

/** The active link depends on the URL, so it resolves behind Suspense (links render immediately). */
export function MainNav({ className }: { className?: string }) {
  return (
    <Suspense fallback={<NavLinks pathname={null} className={className} />}>
      <ActiveNavLinks className={className} />
    </Suspense>
  )
}
