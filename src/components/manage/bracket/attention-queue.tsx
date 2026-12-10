"use client"

import type { Route } from "next"
import Link from "next/link"
import { useTransition } from "react"
import { LuCheck, LuPlus, LuTriangleAlert } from "react-icons/lu"
import { toast } from "sonner"

import { RefundDialog } from "@/components/manage/registrations/refund-dialog"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { dismissFlag, moveEntry } from "@/server/actions/brackets"
import type { AttentionItem } from "@/server/queries/brackets"

type Group = { title: string; hint: string; registrations?: boolean; codes: (string | null)[] }

const GROUPS: Group[] = [
  {
    title: "Not enough players",
    hint: "Wait for more sign-ups and rebuild, or refund them.",
    codes: ["NOT_ENOUGH_ENTRIES"],
  },
  {
    title: "Teams missing players",
    hint: "They can play short-handed, or you can refund the team.",
    registrations: true,
    codes: ["TEAM_UNFILLED"],
  },
  {
    title: "Solo players without a team",
    hint: "Refund them, or add them to a team as a sub.",
    registrations: true,
    codes: ["UNPLACED_SOLO"],
  },
  {
    title: "Not in the bracket",
    hint: "Add them to the bracket. They take an open bye spot, or the bracket grows to fit.",
    codes: [null],
  },
]
const OTHER: Group = { title: "Other", hint: "", codes: [] }

/** One queue for every decision the bracket generator left to the admin. */
export function AttentionQueue({
  items,
  divisionId,
  registrationsHref,
}: {
  items: AttentionItem[]
  /** The bracket left-out entries can join, while it's still editable. */
  divisionId: string | null
  registrationsHref: Route
}) {
  const grouped = new Map<Group, AttentionItem[]>()
  for (const item of items) {
    const group = GROUPS.find((g) => g.codes.includes(item.code)) ?? OTHER
    grouped.set(group, [...(grouped.get(group) ?? []), item])
  }
  const flagged = items.some((i) => i.flagIds.length)

  return (
    <section aria-labelledby="attention-heading" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        {flagged ? <LuTriangleAlert className="size-4 text-amber-600 dark:text-amber-500" aria-hidden /> : null}
        <h2 id="attention-heading" className="text-sm font-medium">
          {flagged ? "Needs your attention" : "Waiting for a bracket"}
        </h2>
      </div>
      {[...GROUPS, OTHER]
        .filter((g) => grouped.has(g))
        .map((group) => (
          <div key={group.title} className="border-b last:border-b-0">
            <div className="bg-muted/40 px-4 py-2">
              <p className="text-xs font-medium">{group.title}</p>
              {group.hint ? (
                <p className="text-xs text-muted-foreground">
                  {group.hint}{" "}
                  {group.registrations ? (
                    <Link
                      href={registrationsHref}
                      className="font-medium text-foreground underline-offset-4 hover:underline"
                    >
                      Open registrations
                    </Link>
                  ) : null}
                </p>
              ) : null}
            </div>
            <ul className="divide-y">
              {grouped.get(group)!.map((item) => (
                <AttentionRow key={item.id} item={item} divisionId={divisionId} />
              ))}
            </ul>
          </div>
        ))}
    </section>
  )
}

function AttentionRow({ item, divisionId }: { item: AttentionItem; divisionId: string | null }) {
  const [pending, startTransition] = useTransition()
  const member = item.entry?.kind === "player" ? item.entry.members[0] : undefined

  const add = (divisionId: string) =>
    startTransition(async () => {
      const result = await moveEntry({ entryId: item.entry!.id, divisionId })
      if (!result.ok) return void toast.error(result.error)
      toast.success(`${item.entry!.name} added to the bracket`)
    })
  const dismiss = () =>
    startTransition(async () => {
      for (const flagId of item.flagIds) {
        const result = await dismissFlag({ flagId })
        if (!result.ok) return void toast.error(result.error)
      }
    })

  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="flex min-w-0 items-center gap-3">
        {member ? <PlayerAvatar name={member.fullName} photoUrl={member.photoUrl} className="size-8 shrink-0" /> : null}
        <div className="min-w-0 text-sm">
          <p className={item.code === null ? "truncate font-medium" : undefined}>{item.message}</p>
          {item.entry?.kind === "team" && item.entry.members.length ? (
            <p className="truncate text-xs text-muted-foreground">
              {item.entry.members.map((m) => m.fullName).join(", ")}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
        {pending ? <Spinner className="text-muted-foreground" /> : null}
        {item.entry && divisionId ? (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => add(divisionId)}>
            <LuPlus data-icon="inline-start" aria-hidden /> Add to bracket
          </Button>
        ) : null}
        {item.refund ? (
          <RefundDialog
            registrationId={item.refund.registrationId}
            name={item.refund.name}
            maxCents={item.refund.maxCents}
            coveredByCaptain={item.refund.coveredByCaptain}
            byHand={item.refund.byHand}
          />
        ) : null}
        {item.flagIds.length ? (
          <Button variant="ghost" size="sm" disabled={pending} onClick={dismiss}>
            <LuCheck data-icon="inline-start" aria-hidden /> Mark handled
          </Button>
        ) : null}
      </div>
    </li>
  )
}
