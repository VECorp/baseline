import type { Route } from "next"
import Link from "next/link"
import { Suspense } from "react"
import type { IconType } from "react-icons"
import {
  LuArrowRight,
  LuBanknote,
  LuChevronRight,
  LuCirclePause,
  LuFlag,
  LuGitFork,
  LuHandCoins,
  LuMailX,
  LuScale,
  LuSwords,
  LuUndo2,
} from "react-icons/lu"

import { NewTournamentButton } from "@/components/admin/new-tournament-button"
import { PageHeader } from "@/components/page-header"
import { ButtonLink } from "@/components/button-link"
import { CardGridSkeleton } from "@/components/skeletons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { emailEnabled } from "@/lib/env"
import { manageTournamentPath, type TournamentSection } from "@/lib/hosts/paths"
import { formatMoney, pluralize } from "@/lib/format"
import { adminMetadata } from "@/server/admin-metadata"
import { getAdminOverview, getAdminTodos, type AdminTodo } from "@/server/queries/admin"

// The admin title template only reaches child folders, so this page sets its full title.
export function generateMetadata() {
  return adminMetadata("Dashboard")
}
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

export default function AdminDashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="What's happening across Baseline." />
      {emailEnabled ? null : (
        <Alert className="mb-6">
          <LuMailX aria-hidden />
          <AlertTitle>Email is off</AlertTitle>
          <AlertDescription>
            Until RESEND_API_KEY is set, no email goes out: players can&apos;t confirm their email (registering needs
            it), reset a password or get notifications.
          </AlertDescription>
        </Alert>
      )}
      <Suspense
        fallback={
          <CardGridSkeleton count={4} className="grid-cols-2 sm:grid-cols-4 md:grid-cols-4" itemClassName="h-24" />
        }
      >
        <OverviewStats />
      </Suspense>
      <Suspense fallback={<Skeleton className="mt-6 h-40 w-full rounded-xl" />}>
        <Todos />
      </Suspense>
      <div className="mt-6 flex flex-wrap gap-2">
        <Suspense>
          <NewTournamentButton>
            Create a tournament <LuArrowRight data-icon="inline-end" aria-hidden />
          </NewTournamentButton>
        </Suspense>
        <ButtonLink href="/admin/game" variant="outline">
          Game settings
        </ButtonLink>
      </div>
    </>
  )
}

async function OverviewStats() {
  const overview = await getAdminOverview()
  const stats = [
    {
      label: "Players",
      value: overview.players,
      href: "/admin/users" as const,
    },
    {
      label: "Hosts",
      value: overview.hosts,
      href: "/admin/hosts" as const,
    },
    {
      label: "Upcoming tournaments",
      value: overview.upcomingTournaments,
      href: "/admin/tournaments" as const,
    },
    {
      label: "Live now",
      value: overview.liveTournaments,
      href: "/admin/tournaments" as const,
    },
  ]
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <Link
            key={stat.label}
            href={stat.href}
            className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Card className="transition-colors [--card-spacing:--spacing(5)] hover:bg-muted/40">
              <CardHeader>
                <CardDescription>{stat.label}</CardDescription>
                <CardTitle className="font-sans text-4xl font-semibold tabular-nums">{stat.value}</CardTitle>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </>
  )
}

type TournamentTodo = Extract<AdminTodo, { tournamentId: string }>

const TOURNAMENT_TODO: Record<
  TournamentTodo["kind"],
  { icon: IconType; tab: TournamentSection; text: (t: TournamentTodo) => string }
> = {
  confirm_payments: {
    icon: LuBanknote,
    tab: "registrations",
    text: (t) => `Confirm ${pluralize(t.count, "payment")} sent by Zelle, Venmo, Cash App or PayPal`,
  },
  send_refunds: {
    icon: LuUndo2,
    tab: "registrations",
    text: (t) => `Send back ${formatMoney(t.cents ?? 0)} in refunds (${pluralize(t.count, "player")})`,
  },
  review_payouts: {
    icon: LuScale,
    tab: "prizes",
    text: (t) => `Settle ${pluralize(t.count, "payout")} changed by a corrected result`,
  },
  review_brackets: {
    icon: LuGitFork,
    tab: "bracket",
    text: (t) => `Review and publish ${t.count === 1 ? "the drafted bracket" : `${t.count} drafted brackets`}`,
  },
  enter_results: { icon: LuSwords, tab: "bracket", text: () => "Enter results as matches finish" },
  pay_out: {
    icon: LuHandCoins,
    tab: "prizes",
    text: (t) => `Pay out ${formatMoney(t.cents ?? 0)} in prizes (${pluralize(t.count, "winner")})`,
  },
}

/** A to-do as the list shows it: what it's about, what to do, and where. */
function todoItem(todo: AdminTodo): { key: string; icon: IconType; title: string; text: string; href: Route } {
  switch (todo.kind) {
    case "review_reports":
      return {
        key: "reports",
        icon: LuFlag,
        title: "Reports",
        text:
          todo.count === 1
            ? "Review a player's report about a tournament"
            : `Review ${todo.count} reports from players`,
        href: "/admin/reports",
      }
    case "review_host":
      return {
        key: `host-${todo.hostHandle}`,
        icon: LuCirclePause,
        title: todo.hostName,
        text: "Paused by strikes: review them, then reinstate it or keep it paused",
        href: `/admin/hosts/${todo.hostHandle}` as Route,
      }
    default: {
      const { icon, tab, text } = TOURNAMENT_TODO[todo.kind]
      return {
        key: `${todo.kind}-${todo.tournamentId}`,
        icon,
        title: todo.tournamentName,
        text: text(todo),
        href: manageTournamentPath(todo.hostHandle, todo.tournamentId, tab),
      }
    }
  }
}

async function Todos() {
  const todos = await getAdminTodos()
  return (
    <section aria-labelledby="todo-heading" className="mt-6 overflow-hidden rounded-xl border bg-card">
      <h2 id="todo-heading" className="border-b px-4 py-3 text-sm font-medium">
        To do
      </h2>
      {todos.length ? (
        <ul className="divide-y">
          {todos.map((todo) => {
            const { key, icon: Icon, title, text, href } = todoItem(todo)
            return (
              <li key={key}>
                <Link
                  href={href}
                  className="flex items-center gap-3 px-4 py-3 transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/40"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{title}</span>
                    <span className="block truncate text-sm text-muted-foreground">{text}</span>
                  </span>
                  <LuChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">You&apos;re all caught up.</p>
      )}
    </section>
  )
}
