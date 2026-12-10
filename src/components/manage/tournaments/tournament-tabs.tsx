"use client"

import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Suspense } from "react"

import { manageTournamentPath } from "@/lib/hosts/paths"
import { cn } from "@/lib/utils"

type Tab = { href: Route; label: string; exact?: boolean }

function Tabs({ tabs, pathname }: { tabs: Tab[]; pathname: string | null }) {
  return (
    <nav aria-label="Tournament sections" className="-mb-px flex gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => {
        const active = pathname !== null && (tab.exact ? pathname === tab.href : pathname.startsWith(tab.href))
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
              active && "border-foreground text-foreground"
            )}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}

function ActiveTabs({ tabs }: { tabs: Tab[] }) {
  return <Tabs tabs={tabs} pathname={usePathname()} />
}

/** A tournament's workspace sections. Scorekeepers only enter results, so they see the overview and bracket. */
export function TournamentTabs({ handle, id, canRun }: { handle: string; id: string; canRun: boolean }) {
  const tabs: Tab[] = [
    { href: manageTournamentPath(handle, id), label: "Overview", exact: true },
    ...(canRun ? [{ href: manageTournamentPath(handle, id, "registrations"), label: "Registrations" }] : []),
    { href: manageTournamentPath(handle, id, "bracket"), label: "Bracket" },
    ...(canRun
      ? [
          { href: manageTournamentPath(handle, id, "prizes"), label: "Prizes" },
          { href: manageTournamentPath(handle, id, "settings"), label: "Settings" },
        ]
      : []),
  ]
  return (
    <Suspense fallback={<Tabs tabs={tabs} pathname={null} />}>
      <ActiveTabs tabs={tabs} />
    </Suspense>
  )
}
