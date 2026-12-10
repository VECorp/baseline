import type { Route } from "next"
import type { IconType } from "react-icons"
import { LuCircleUserRound, LuCrown, LuHouse, LuSwords, LuTrophy, LuUsers } from "react-icons/lu"

export type NavItem = { href: Route; label: string; shortLabel?: string; icon: IconType }

const TOURNAMENTS: NavItem = { href: "/tournaments", label: "Tournaments", icon: LuTrophy }
const PLAYERS: NavItem = { href: "/players", label: "Players", icon: LuUsers }
const LEADERBOARDS: NavItem = { href: "/leaderboards", label: "Leaderboards", shortLabel: "Rankings", icon: LuCrown }

const HEAD_TO_HEAD: NavItem = { href: "/head-to-head", label: "Head to Head", shortLabel: "H2H", icon: LuSwords }

export const MAIN_NAV: NavItem[] = [TOURNAMENTS, PLAYERS, HEAD_TO_HEAD, LEADERBOARDS]

/** Phones: five tabs at the bottom. */
export const MOBILE_TABS: NavItem[] = [
  { href: "/", label: "Home", icon: LuHouse },
  TOURNAMENTS,
  PLAYERS,
  LEADERBOARDS,
  { href: "/me", label: "Me", icon: LuCircleUserRound },
]

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`)
}
