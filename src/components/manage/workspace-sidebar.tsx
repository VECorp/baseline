"use client"

import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type { IconType } from "react-icons"
import {
  LuArrowLeft,
  LuArrowLeftRight,
  LuLayoutDashboard,
  LuSettings,
  LuShieldCheck,
  LuTrophy,
  LuUsers,
} from "react-icons/lu"

import { HostAvatar } from "@/components/hosts/host-avatar"
import { PlayerAvatar } from "@/components/player/player-avatar"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { manageHostPath } from "@/lib/hosts/paths"

export type WorkspaceHost = {
  handle: string
  name: string
  avatarUrl: string | null
  official: boolean
}

/** The host workspace's side navigation: the host's pages, then ways out. */
export function WorkspaceSidebar({
  host,
  canOwn,
  otherHosts,
  isAdmin,
  user,
}: {
  host: WorkspaceHost
  /** Owners (and admins) see the host's settings. */
  canOwn: boolean
  /** How many other hosts the user is on the team of (for switching). */
  otherHosts: number
  isAdmin: boolean
  user: { name: string; email: string; photoUrl: string | null }
}) {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  const nav: { href: Route; label: string; icon: IconType; exact?: boolean }[] = [
    { href: manageHostPath(host.handle), label: "Dashboard", icon: LuLayoutDashboard, exact: true },
    { href: manageHostPath(host.handle, "tournaments"), label: "Tournaments", icon: LuTrophy },
    // Admins run Baseline's own host through their role; it has no team.
    ...(host.official ? [] : [{ href: manageHostPath(host.handle, "members"), label: "Team", icon: LuUsers }]),
    ...(canOwn ? [{ href: manageHostPath(host.handle, "settings"), label: "Host page", icon: LuSettings }] : []),
  ]

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href={manageHostPath(host.handle)} />} tooltip={host.name}>
              <HostAvatar host={host} />
              <span className="grid min-w-0 leading-tight">
                <span className="truncate font-semibold">{host.name}</span>
                <span className="truncate text-xs text-muted-foreground">Host workspace</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Manage</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {nav.map((item) => {
                const active = item.exact ? pathname === item.href : pathname.startsWith(item.href)
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      render={<Link href={item.href} onClick={() => setOpenMobile(false)} />}
                      isActive={active}
                      tooltip={item.label}
                    >
                      <item.icon aria-hidden />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          {otherHosts > 0 ? (
            <SidebarMenuItem>
              <SidebarMenuButton render={<Link href="/manage" />} tooltip="Switch host">
                <LuArrowLeftRight aria-hidden />
                <span>Switch host</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : null}
          {isAdmin ? (
            <SidebarMenuItem>
              <SidebarMenuButton render={<Link href="/admin" />} tooltip="Admin portal">
                <LuShieldCheck aria-hidden />
                <span>Admin portal</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : null}
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link href="/" />} tooltip="Back to site">
              <LuArrowLeft aria-hidden />
              <span>Back to site</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <div className="flex items-center gap-2 rounded-md p-2 group-data-[collapsible=icon]:p-0">
              <PlayerAvatar name={user.name} photoUrl={user.photoUrl} className="size-8" />
              <span className="grid min-w-0 leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate text-sm font-medium">{user.name}</span>
                <span className="truncate text-xs text-muted-foreground">{user.email}</span>
              </span>
            </div>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
