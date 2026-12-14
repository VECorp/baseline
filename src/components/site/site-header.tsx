import { Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import { Logo } from "./logo"
import { MainNav } from "./main-nav"
import { ThemeToggle } from "./theme-toggle"
import { UserMenu } from "./user-menu"

export function SiteHeader() {
  return (
    // A solid court-green bar in both themes; `dark` flips the buttons inside to their on-dark look.
    <header className="dark masthead sticky top-0 z-40">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Logo inverse />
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
