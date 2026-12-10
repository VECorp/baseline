import { Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { Logo } from "./logo"
import { MainNav } from "./main-nav"
import { ThemeToggle } from "./theme-toggle"
import { UserMenu } from "./user-menu"

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md supports-backdrop-filter:bg-background/65">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Logo />
        <MainNav className="hidden md:flex" />
        {/* The account area streams in and grows leftward; the theme toggle stays pinned to the edge. */}
        <div className="ml-auto flex items-center gap-1.5">
          <Suspense fallback={<Skeleton className="size-8 rounded-full" />}>
            <UserMenu />
          </Suspense>
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
