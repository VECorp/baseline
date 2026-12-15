import type { Metadata, Route } from "next"
import { Suspense } from "react"
import { LuPlus } from "react-icons/lu"
import { z } from "zod"

import {
  AddMemberButton,
  GivePointsButton,
  RedemptionActions,
  RemoveMemberButton,
  RewardDialog,
} from "@/components/admin/predictions/prediction-admin"
import { PageHeader } from "@/components/page-header"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { LinkTabs } from "@/components/site/link-tabs"
import { TableSkeleton } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDate } from "@/lib/format"
import { getAllRewards, getPredictionMembers, getRedemptions } from "@/server/queries/prediction-club"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = { title: "Predictions" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

const querySchema = z.object({ tab: z.enum(["members", "rewards"]).catch("members") })

export default function AdminPredictionsPage({ searchParams }: PageProps<"/admin/predictions">) {
  return (
    <>
      <PageHeader
        title="Predictions"
        description="Members pick match winners with the points you give them and trade points for rewards. It's free for them: never tie it to anything they pay for."
      />
      <Suspense fallback={<TableSkeleton />}>
        <Tabs searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function Tabs({ searchParams }: { searchParams: PageProps<"/admin/predictions">["searchParams"] }) {
  const raw = await searchParams
  const { tab } = querySchema.parse({ tab: Array.isArray(raw.tab) ? raw.tab[0] : raw.tab })
  return (
    <div className="flex flex-col gap-4">
      <LinkTabs
        label="Predictions"
        tabs={[
          { key: "members", href: "/admin/predictions" as Route, active: tab === "members", label: "Members" },
          {
            key: "rewards",
            href: "/admin/predictions?tab=rewards" as Route,
            active: tab === "rewards",
            label: "Rewards",
          },
        ]}
      />
      {tab === "members" ? <Members /> : <Rewards />}
    </div>
  )
}

async function Members() {
  const [members, timezone] = await Promise.all([getPredictionMembers(), getAppTimezone()])
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground tabular-nums">
          {members.length} {members.length === 1 ? "member" : "members"}
        </p>
        <AddMemberButton />
      </div>
      {members.length ? (
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead className="hidden md:table-cell">Since</TableHead>
                <TableHead className="text-right">Points</TableHead>
                <TableHead className="hidden text-right sm:table-cell">In play</TableHead>
                <TableHead className="hidden text-right md:table-cell">Given</TableHead>
                <TableHead className="w-40">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => (
                <TableRow key={m.userId}>
                  <TableCell>
                    <span className="flex min-w-0 items-center gap-2">
                      <PlayerAvatar name={m.name} photoUrl={m.photoUrl} className="size-7" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{m.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{m.email}</span>
                      </span>
                    </span>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {formatDate(new Date(m.addedAt), timezone)}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{m.balance.toLocaleString()}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {m.inPlay.toLocaleString()}
                  </TableCell>
                  <TableCell className="hidden text-right text-muted-foreground tabular-nums md:table-cell">
                    {m.granted.toLocaleString()}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <GivePointsButton userId={m.userId} name={m.name} />
                      <RemoveMemberButton userId={m.userId} name={m.name} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No members yet</EmptyTitle>
            <EmptyDescription>Add people to let them make predictions, with points to start.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  )
}

const STATUS = { requested: "Waiting", fulfilled: "Handed over", canceled: "Canceled" } as const

async function Rewards() {
  const [rewards, requests, timezone] = await Promise.all([getAllRewards(), getRedemptions(), getAppTimezone()])
  const waiting = requests.filter((r) => r.status === "requested")
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="requests" className="flex flex-col gap-3">
        <h2 id="requests" className="font-medium">
          To hand over <span className="text-muted-foreground tabular-nums">{waiting.length}</span>
        </h2>
        {requests.length ? (
          <div className="overflow-hidden rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reward</TableHead>
                  <TableHead className="hidden sm:table-cell">Member</TableHead>
                  <TableHead className="hidden md:table-cell">Asked</TableHead>
                  <TableHead className="text-right">
                    <span className="sr-only">Status</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requests.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <span className="block font-medium">{r.rewardName}</span>
                      <span className="block text-xs text-muted-foreground">
                        {r.cost.toLocaleString()} points{r.note ? ` · ${r.note}` : ""}
                      </span>
                      <span className="block text-xs text-muted-foreground sm:hidden">{r.member?.name}</span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <span className="block">{r.member?.name}</span>
                      <span className="block text-xs text-muted-foreground">{r.member?.email}</span>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">
                      {formatDate(new Date(r.createdAt), timezone)}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.status === "requested" ? (
                        <RedemptionActions id={r.id} member={r.member?.name ?? "them"} reward={r.rewardName} />
                      ) : (
                        <span className="text-sm text-muted-foreground">{STATUS[r.status]}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Nobody has traded points for a reward yet.</p>
        )}
      </section>

      <section aria-labelledby="catalog" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="catalog" className="font-medium">
            Rewards
          </h2>
          <RewardDialog
            reward={null}
            trigger={
              <Button>
                <LuPlus data-icon="inline-start" aria-hidden /> Add a reward
              </Button>
            }
          />
        </div>
        {rewards.length ? (
          <div className="overflow-hidden rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reward</TableHead>
                  <TableHead className="text-right">Points</TableHead>
                  <TableHead className="text-right">Left</TableHead>
                  <TableHead className="w-24">
                    <span className="sr-only">Edit</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rewards.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <span className="flex items-center gap-2 font-medium">
                        {r.name}
                        {r.active ? null : <Badge variant="outline">Hidden</Badge>}
                      </span>
                      {r.description ? (
                        <span className="block max-w-md truncate text-xs text-muted-foreground">{r.description}</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.cost.toLocaleString()}</TableCell>
                    <TableCell className="text-right text-muted-foreground tabular-nums">
                      {r.stock === null ? "No limit" : r.stock}
                    </TableCell>
                    <TableCell className="text-right">
                      <RewardDialog
                        reward={r}
                        trigger={
                          <Button variant="ghost" size="sm">
                            Edit
                          </Button>
                        }
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>No rewards yet</EmptyTitle>
              <EmptyDescription>Add merch or a free tournament entry for members to trade points for.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>
    </div>
  )
}
