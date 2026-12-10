import type { Route } from "next"
import Link from "next/link"

import { LogoMark, Wordmark } from "./logo"
import { MAIN_NAV } from "./nav-items"

const YOU: { href: Route; label: string }[] = [
  { href: "/me", label: "My account" },
  { href: "/me/card", label: "My player card" },
  { href: "/me/profile", label: "Edit profile" },
]

function FooterLinks({ title, links }: { title: string; links: { href: Route; label: string }[] }) {
  return (
    <nav aria-label={title}>
      <h2 className="kicker text-muted-foreground">{title}</h2>
      <ul className="mt-3 flex flex-col gap-2 text-sm">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className="text-foreground/80 transition-colors hover:text-foreground">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t bg-muted/20">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr]">
        <div className="flex items-start gap-3">
          <LogoMark className="size-10" />
          <div>
            <Wordmark className="block text-2xl" />
            <p className="mt-1 max-w-xs text-sm text-pretty text-muted-foreground">
              League of Legends tournaments, online. Queue up with your friends, climb the bracket and play for real
              prize money.
            </p>
          </div>
        </div>
        <FooterLinks title="Explore" links={MAIN_NAV.map(({ href, label }) => ({ href, label }))} />
        <FooterLinks title="You" links={YOU} />
      </div>
      {/* Riot's required notice for sites that use its game assets (the mode emblems). */}
      <p className="mx-auto max-w-6xl px-4 pb-8 text-xs text-pretty text-muted-foreground sm:px-6">
        Baseline isn&apos;t endorsed by Riot Games and doesn&apos;t reflect the views or opinions of Riot Games or anyone
        officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties
        are trademarks or registered trademarks of Riot Games, Inc.
      </p>
    </footer>
  )
}
