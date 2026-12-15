"use client"

import type { Route } from "next"
import Link from "next/link"
import { useEffect, useState, type ReactNode } from "react"
import type { IconType } from "react-icons"
import {
  LuBan,
  LuBanknote,
  LuBell,
  LuChartNoAxesColumn,
  LuCircleCheck,
  LuFlag,
  LuGitFork,
  LuHandshake,
  LuMailOpen,
  LuShieldCheck,
  LuUndo2,
  LuUsers,
} from "react-icons/lu"

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import type { NotificationKind } from "@/lib/db/schema"
import { cn } from "@/lib/utils"
import { markNotificationsRead } from "@/server/actions/notifications"

export type NotificationItem = {
  id: string
  kind: NotificationKind
  title: string
  body: string
  href: string | null
  unread: boolean
  /** Preformatted in the community's time zone. */
  when: string
}

const ICON: Record<NotificationKind, IconType> = {
  registration: LuCircleCheck,
  payment: LuBanknote,
  refund: LuUndo2,
  tournament: LuBan,
  bracket: LuGitFork,
  admin: LuShieldCheck,
  host: LuUsers,
  invite: LuMailOpen,
  report: LuFlag,
  predictions: LuChartNoAxesColumn,
  partners: LuHandshake,
}

/** A user's notifications. Opening the list marks them seen; the ones that were new stay marked for this visit. */
export function NotificationList({ items }: { items: NotificationItem[] }) {
  const [fresh] = useState(() => new Set(items.filter((item) => item.unread).map((item) => item.id)))
  useEffect(() => {
    if (fresh.size) void markNotificationsRead({})
  }, [fresh])

  if (!items.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LuBell aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No notifications yet</EmptyTitle>
          <EmptyDescription>
            Updates about your registrations, payments and brackets show up here, and in your email.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card">
      {items.map((item) => {
        const Icon = ICON[item.kind]
        const isNew = fresh.has(item.id)
        const content: ReactNode = (
          <>
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-lg",
                isNew ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
              )}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="flex items-start justify-between gap-3">
                <span className="text-sm font-medium text-pretty">{item.title}</span>
                {isNew ? (
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary">
                    <span className="sr-only">New</span>
                  </span>
                ) : null}
              </span>
              <span className="text-sm text-pretty text-muted-foreground">{item.body}</span>
              <span className="text-xs text-muted-foreground">{item.when}</span>
            </span>
          </>
        )
        return (
          <li key={item.id}>
            {item.href ? (
              <Link
                href={item.href as Route}
                className="flex gap-3 px-4 py-3.5 transition-colors outline-none hover:bg-muted/40 focus-visible:bg-muted/40"
              >
                {content}
              </Link>
            ) : (
              <div className="flex gap-3 px-4 py-3.5">{content}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
