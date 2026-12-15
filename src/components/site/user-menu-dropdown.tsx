"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  LuBell,
  LuChartNoAxesColumn,
  LuClipboardPen,
  LuHandshake,
  LuIdCard,
  LuLayoutDashboard,
  LuLogOut,
  LuShieldCheck,
  LuTrophy,
  LuUserRound,
} from "react-icons/lu"

import { PlayerAvatar } from "@/components/player/player-avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { authClient } from "@/lib/auth-client"

export function UserMenuDropdown({
  name,
  email,
  isAdmin,
  showWorkspace,
  photoUrl,
  handle,
}: {
  name: string
  email: string
  isAdmin: boolean
  /** The host workspace: for anyone on a host's team, invited to one, or able to start one. */
  showWorkspace: boolean
  photoUrl: string | null
  handle: string | null
}) {
  const router = useRouter()

  async function signOut() {
    await authClient.signOut()
    router.push("/")
    router.refresh()
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {/* An icon rather than initials without a photo (or while it can't load): what the button shows has to match its name. */}
        <PlayerAvatar
          name={name}
          photoUrl={photoUrl}
          fallback={<LuUserRound className="size-4 text-muted-foreground" aria-hidden />}
          className="size-8 border"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2.5 px-2 py-2 font-normal">
            <PlayerAvatar name={name} photoUrl={photoUrl} className="size-9" />
            <span className="grid min-w-0 leading-tight">
              <span className="truncate text-sm font-medium text-foreground">{name}</span>
              <span className="truncate text-xs text-muted-foreground">{email}</span>
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link href="/me" />}>
            <LuLayoutDashboard aria-hidden /> My dashboard
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/me/notifications" />}>
            <LuBell aria-hidden /> Notifications
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/score" />}>
            <LuClipboardPen aria-hidden /> Keep score
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/partners" />}>
            <LuHandshake aria-hidden /> Find a partner
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/predict" />}>
            <LuChartNoAxesColumn aria-hidden /> Predict
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/me/card" />}>
            <LuIdCard aria-hidden /> My player card
          </DropdownMenuItem>
          {handle ? (
            <DropdownMenuItem render={<Link href={`/players/${handle}`} />}>
              <LuUserRound aria-hidden /> Public profile
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuGroup>
        {showWorkspace || isAdmin ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {showWorkspace ? (
                <DropdownMenuItem render={<Link href="/manage" />}>
                  <LuTrophy aria-hidden /> Host workspace
                </DropdownMenuItem>
              ) : null}
              {isAdmin ? (
                <DropdownMenuItem render={<Link href="/admin" />}>
                  <LuShieldCheck aria-hidden /> Admin portal
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut}>
          <LuLogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
