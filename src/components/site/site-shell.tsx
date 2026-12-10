import type { ReactNode } from "react"

import { MobileTabBar } from "./mobile-tab-bar"
import { SiteFooter } from "./site-footer"
import { SiteHeader } from "./site-header"

/** The public site's frame: header, footer and, on phones, the tab bar. */
export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
      <MobileTabBar />
    </div>
  )
}
