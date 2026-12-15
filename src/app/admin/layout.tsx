import { Suspense, type ReactNode } from "react"

import { AdminSidebar } from "@/components/admin/admin-sidebar"
import { ThemeToggle } from "@/components/site/theme-toggle"
import { SidebarShellSkeleton } from "@/components/skeletons"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { adminMetadata } from "@/server/admin-metadata"
import { countHostsToReview } from "@/server/queries/admin-hosts"
import { countPaymentTasks } from "@/server/queries/manual-payments"
import { countRewardRequests } from "@/server/queries/prediction-club"
import { getProfileSummary } from "@/server/queries/profile"
import { countOpenReports } from "@/server/queries/reports"
import { requireAdminPage, type SessionUser } from "@/server/session"

export function generateMetadata() {
  return adminMetadata()
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<SidebarShellSkeleton />}>
      <AdminGate>{children}</AdminGate>
    </Suspense>
  )
}

/**
 * Shows the admin shell to admins and a 404 to everyone else. It only guards the
 * shell: a layout's check doesn't stop its pages from rendering, so every admin
 * query checks the role itself (requireAdmin in src/server/session.ts).
 */
async function AdminGate({ children }: { children: ReactNode }) {
  const user = await requireAdminPage()
  return <AdminShell user={user}>{children}</AdminShell>
}

async function AdminShell({ user, children }: { user: SessionUser; children: ReactNode }) {
  const [profile, payments, reports, hosts, rewards] = await Promise.all([
    getProfileSummary(user.id),
    countPaymentTasks(),
    countOpenReports(),
    countHostsToReview(),
    countRewardRequests(),
  ])
  return (
    <SidebarProvider>
      <AdminSidebar
        user={{
          name: profile?.fullName ?? user.name,
          email: user.email,
          photoUrl: profile?.photoUrl ?? null,
        }}
        badges={{ payments, reports, hosts, rewards }}
      />
      <SidebarInset>
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur-md">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 h-4 data-vertical:self-center" />
          <span className="text-sm font-medium text-muted-foreground">Admin portal</span>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-6 md:py-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  )
}
