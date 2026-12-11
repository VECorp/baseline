import { Suspense, type ReactNode } from "react"
import { LuBan, LuCirclePause } from "react-icons/lu"

import { WorkspaceSidebar } from "@/components/manage/workspace-sidebar"
import { ThemeToggle } from "@/components/site/theme-toggle"
import { SidebarShellSkeleton } from "@/components/skeletons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { requireManagedHost } from "@/server/authz"
import { manageMetadata } from "@/server/manage-metadata"
import { getHostProfile, listMyHosts } from "@/server/queries/hosts"
import { getProfileSummary } from "@/server/queries/profile"
import { getCurrentUser } from "@/server/session"

export async function generateMetadata({ params }: LayoutProps<"/manage/[host]">) {
  const { host } = await params
  return manageMetadata(host)
}

export default function HostWorkspaceLayout({ children, params }: LayoutProps<"/manage/[host]">) {
  return (
    <Suspense fallback={<SidebarShellSkeleton />}>
      <WorkspaceGate params={params}>{children}</WorkspaceGate>
    </Suspense>
  )
}

/**
 * The workspace shell for the host's team (and admins), a 404 for everyone
 * else. It only guards the shell: a layout's check doesn't stop its pages from
 * rendering, so every page checks access itself (requireManagedHost and
 * requireManagedTournament in src/server/authz.ts).
 */
async function WorkspaceGate({
  params,
  children,
}: {
  params: LayoutProps<"/manage/[host]">["params"]
  children: ReactNode
}) {
  const { host: handle } = await params
  const managed = await requireManagedHost(handle, "view")
  const user = (await getCurrentUser())!
  const [host, profile, mine] = await Promise.all([
    getHostProfile(managed),
    getProfileSummary(user.id),
    listMyHosts(user.id),
  ])
  if (!host) return null
  // Admins can also reach Baseline's own host from the hub.
  const otherHosts = mine.filter((h) => h.id !== host.id).length + (user.role === "admin" && !host.official ? 1 : 0)
  const canOwn = managed.access === "admin" || managed.access === "owner"

  return (
    <SidebarProvider>
      <WorkspaceSidebar
        host={{ handle: host.handle, name: host.name, avatarUrl: host.avatarUrl, official: host.official }}
        canOwn={canOwn}
        otherHosts={otherHosts}
        isAdmin={user.role === "admin"}
        user={{ name: profile?.fullName ?? user.name, email: user.email, photoUrl: profile?.photoUrl ?? null }}
      />
      <SidebarInset>
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur-md">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 h-4 data-vertical:self-center" />
          <span className="truncate text-sm font-medium text-muted-foreground">{host.name}</span>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-6 md:py-8">
          {host.status === "paused" ? (
            <Alert className="mb-6 border-amber-500/40 bg-amber-500/5">
              <LuCirclePause className="text-amber-600 dark:text-amber-500" aria-hidden />
              <AlertTitle>{host.name} is paused</AlertTitle>
              <AlertDescription>
                {host.statusReason ?? "Baseline is reviewing its strikes."} Its tournaments keep running, but it
                can&apos;t create or publish new ones until Baseline reinstates it.
              </AlertDescription>
            </Alert>
          ) : host.status === "suspended" ? (
            // Only admins get this far: a suspended host's team can't open its workspace.
            <Alert variant="destructive" className="mb-6">
              <LuBan aria-hidden />
              <AlertTitle>{host.name} is suspended</AlertTitle>
              <AlertDescription>{host.statusReason ?? "Baseline is running its tournaments for now."}</AlertDescription>
            </Alert>
          ) : null}
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
