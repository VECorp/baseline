import type { ReactNode } from "react"

import { MobileTabBar } from "./mobile-tab-bar"
import { SiteFooter } from "./site-footer"
import { SiteHeader } from "./site-header"

/** The public site's frame: header, footer and, on phones, the tab bar. */
export function SiteShell({ children }: { children: ReactNode }) {
  return (
    // On phones the footer itself makes room for the tab bar (so its green runs to the bottom).
    <div className="flex min-h-svh flex-col">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
      <MobileTabBar />
    </div>
  )
}
