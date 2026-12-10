import type { Metadata } from "next"

import { SiteShell } from "@/components/site/site-shell"

export const metadata: Metadata = { robots: { index: false } }

/** The workspace's front door (your hosts, new host pages) sits in the site's own frame. */
export default function HubLayout({ children }: LayoutProps<"/manage">) {
  return <SiteShell>{children}</SiteShell>
}
