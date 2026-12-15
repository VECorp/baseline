"use client"

import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type { IconType } from "react-icons"
import {
  LuArrowLeft,
  LuChartNoAxesColumn,
  LuCreditCard,
  LuFlag,
  LuGamepad2,
  LuLayoutDashboard,
  LuMegaphone,
  LuNewspaper,
  LuSettings,
  LuTrophy,
  LuUsers,
} from "react-icons/lu"

import { PlayerAvatar } from "@/components/player/player-avatar"
import { LogoMark, Wordmark } from "@/components/site/logo"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"

type NavItem = { href: Route; label: string; icon: IconType; exact?: boolean; badge?: keyof AdminBadges }

const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Manage",
    items: [
      { href: "/admin", label: "Dashboard", icon: LuLayoutDashboard, exact: true },
      { href: "/admin/tournaments", label: "Tournaments", icon: LuTrophy },
      { href: "/admin/news", label: "News", icon: LuNewspaper },
      { href: "/admin/hosts", label: "Hosts", icon: LuMegaphone, badge: "hosts" },
      { href: "/admin/reports", label: "Reports", icon: LuFlag, badge: "reports" },
      { href: "/admin/users", label: "Players", icon: LuUsers },
      { href: "/admin/payments", label: "Payments", icon: LuCreditCard, badge: "payments" },
      { href: "/admin/predictions", label: "Predictions", icon: LuChartNoAxesColumn, badge: "rewards" },
    ],
  },
  {
    label: "Platform",
    items: [
      { href: "/admin/game", label: "Game", icon: LuGamepad2 },
      { href: "/admin/settings", label: "Settings", icon: LuSettings },
    ],
  },
]

/** What's waiting for an admin, counted beside each item. */
export type AdminBadges = {
  /** Paused hosts to review. */
  hosts: number
  /** Players' reports nobody answered yet. */
  reports: number
  /** Zelle and PayPal payments to confirm plus refunds to send back. */
  payments: number
  /** Rewards members traded points for, waiting to be handed over. */
  rewards: number
}

export function AdminSidebar({
  user,
  badges,
}: {
  user: { name: string; email: string; photoUrl: string | null }
  badges: AdminBadges
}) {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/admin" />} tooltip="Baseline Tour admin">
              <LogoMark className="size-8" />
              <span className="grid leading-tight">
                <Wordmark className="text-lg" />
                <span className="text-xs text-muted-foreground">Admin portal</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {GROUPS.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active = item.exact ? pathname === item.href : pathname.startsWith(item.href)
                  const badge = item.badge ? badges[item.badge] : 0
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        render={
                          <Link
                            href={item.href}
                            onClick={() => setOpenMobile(false)}
                            aria-label={badge ? `${item.label}, ${badge} to do` : undefined}
                          />
                        }
                        isActive={active}
                        tooltip={item.label}
                      >
                        <item.icon aria-hidden />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                      {badge ? (
                        <SidebarMenuBadge
                          aria-hidden
                          className="bg-primary text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-active/menu-button:text-primary-foreground"
                        >
                          {badge}
                        </SidebarMenuBadge>
                      ) : null}
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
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
