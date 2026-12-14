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
    <footer className="dark masthead pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr]">
        <div className="flex items-start gap-3">
          <LogoMark inverse className="size-10" />
          <div>
            <Wordmark className="block text-2xl" />
            <p className="mt-1 max-w-xs text-sm text-pretty text-muted-foreground">
              A local tennis league. Sign up solo or with a partner, climb the bracket and play for real prize money.
            </p>
          </div>
        </div>
        <FooterLinks title="Explore" links={MAIN_NAV.map(({ href, label }) => ({ href, label }))} />
        <FooterLinks title="You" links={YOU} />
      </div>
    </footer>
  )
}
