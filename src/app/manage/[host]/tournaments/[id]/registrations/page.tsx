import type { Metadata, Route } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { CopyText } from "@/components/copy-value"
import { WaiveFeeButton } from "@/components/admin/payments/payment-queues"
import { PaymentTasks } from "@/components/admin/payments/payment-tasks"
import { AddPlayerDialog } from "@/components/manage/registrations/add-player-dialog"
import { InvitedPlayers } from "@/components/manage/registrations/invited-players"
import { InvitePlayersDialog } from "@/components/manage/registrations/invite-players-dialog"
import { RefundDialog } from "@/components/manage/registrations/refund-dialog"
import { RemoveEntryButton } from "@/components/manage/registrations/remove-entry-button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { OpggLink } from "@/components/player/opgg-link"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { TableSkeleton } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDate, formatMoney, pluralize } from "@/lib/format"
import { DAILY_INVITE_CAP } from "@/lib/hosts/input"
import { METHOD_LABEL } from "@/lib/payments/manual"
import { adminRefundUnclaimedSeats } from "@/server/actions/roster"
import {
  listTeamsWithUnclaimedSeats,
  listTournamentRegistrations,
  type AdminRegistrationRow,
} from "@/server/queries/admin-registrations"
import { getAppTimezone, getPaymentOptions } from "@/server/queries/settings"
import { requireHostTournament } from "@/server/authz"
import { countInvitesToday, listTournamentInvites } from "@/server/queries/hosts"
import { getManagedTournament } from "@/server/queries/tournaments"
import { takesEntryFees } from "@/server/payments/options"

export const metadata: Metadata = { title: "Registrations" }
// Everyone but the host's team (and admins) gets a 404 here, which dev-only instant validation reports as an error.
export const instant = false

export default function RegistrationsPage({ params }: PageProps<"/manage/[host]/tournaments/[id]/registrations">) {
  return (
    <Suspense fallback={<TableSkeleton rows={8} />}>
      <Registrations params={params} />
    </Suspense>
  )
}

function paidLabel(row: AdminRegistrationRow) {
  if (row.source === "comp") return "Comp"
  if (row.payment?.status === "waived") return "Fee waived"
  if (row.coveredByCaptain) return "Captain paid"
  if (row.amountCents === 0) return "Free"
  const method = row.payment?.method
  return `${formatMoney(row.amountCents)}${method ? ` ${method === "cash" ? "cash" : METHOD_LABEL[method]}` : ""}`
}

/** A pending registration: paying by card, a Zelle or PayPal payment sent, or a spot reserved to pay. */
function pendingBadge(row: AdminRegistrationRow) {
  if (row.payment?.provider !== "manual") return <Badge variant="secondary">Paying</Badge>
  return row.payment.sentAt ? <Badge>Payment sent</Badge> : <Badge variant="secondary">Reserved</Badge>
}

async function Registrations({
  params,
}: {
  params: PageProps<"/manage/[host]/tournaments/[id]/registrations">["params"]
}) {
  const { host, id } = await params
  const managed = await requireHostTournament(host, id, "run", "registrations")
  // Money and adding players directly stay with Baseline admins; hosts invite players instead.
  const admin = managed.access === "admin"
  const [tournament, rows, unclaimed, timezone, payments, invites, invitesToday] = await Promise.all([
    getManagedTournament(managed),
    listTournamentRegistrations(managed),
    admin ? listTeamsWithUnclaimedSeats(managed) : [],
    getAppTimezone(),
    getPaymentOptions(),
    listTournamentInvites(managed),
    countInvitesToday(managed),
  ])
  if (!tournament) notFound()
  // Free tournaments have nothing to show under Paid.
  const showPaid = tournament.entryFeeCents > 0 || rows.some((r) => r.amountCents > 0)
  const confirmed = rows.filter((r) => r.status === "confirmed")
  const pending = rows.filter((r) => r.status === "pending")
  const toConfirm = pending.filter((r) => r.payment?.provider === "manual" && r.payment.sentAt).length
  const paying = pending.length - toConfirm
  const rankOf = new Map(tournament.rules.skillLevels.map((level) => [level.id, level.label]))
  const teams = [
    ...new Map(rows.filter((r) => r.teamId && r.status === "confirmed").map((r) => [r.teamId!, r.teamName!])).entries(),
  ].map(([teamId, name]) => ({
    id: teamId,
    name,
  }))
  const editable = tournament.status !== "completed" && tournament.status !== "canceled"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {pluralize(confirmed.length, "confirmed player")}
          {toConfirm ? ` · ${toConfirm} to confirm` : ""}
          {paying ? ` · ${paying} paying now` : ""}
          {teams.length ? ` · ${pluralize(teams.length, "team")}` : ""}
        </p>
        {editable ? (
          <div className="flex flex-wrap gap-2">
            {tournament.state.kind === "open" ? (
              <InvitePlayersDialog
                tournamentId={tournament.id}
                tournamentName={tournament.name}
                left={Math.max(0, DAILY_INVITE_CAP - invitesToday)}
              />
            ) : null}
            {admin ? (
              <AddPlayerDialog
                tournamentId={tournament.id}
                feeCents={tournament.entryFeeCents}
                teams={teams}
                paidAllowed={takesEntryFees(payments) && tournament.entryFeeCents > 0}
              />
            ) : null}
          </div>
        ) : null}
      </div>

      {admin ? <PaymentTasks tournamentId={tournament.id} /> : null}

      {unclaimed.length ? (
        <div className="flex flex-col gap-2 rounded-xl border border-dashed p-4">
          <p className="text-sm font-medium">Prepaid team spots nobody claimed</p>
          {unclaimed.map((team) => (
            <div key={team.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground">
                Team {team.name}: {pluralize(team.unclaimed, "spot")}
              </span>
              <ConfirmDialog
                trigger={
                  <Button variant="outline" size="sm">
                    Refund to captain
                  </Button>
                }
                title={`Refund Team ${team.name}'s unclaimed spots?`}
                description={`The captain gets back the entry fee for ${pluralize(team.unclaimed, "spot")} nobody claimed.`}
                confirmLabel="Refund"
                successMessage="Unclaimed spots refunded"
                onConfirm={adminRefundUnclaimedSeats.bind(null, { teamId: team.id })}
              />
            </div>
          ))}
        </div>
      ) : null}

      {rows.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No registrations yet</EmptyTitle>
            <EmptyDescription>
              Players show up here as soon as they register.
              {tournament.state.kind === "open" ? " Invite players you know to get it started." : ""}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Player</TableHead>
                {tournament.rules.teamSize > 1 ? <TableHead className="hidden md:table-cell">Team</TableHead> : null}
                <TableHead className="hidden md:table-cell">Rank</TableHead>
                {showPaid ? <TableHead className="hidden sm:table-cell">Paid</TableHead> : null}
                <TableHead className="hidden lg:table-cell">Registered</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  // Out of the tournament: muted, but its text stays readable.
                  className={row.status === "refunded" ? "bg-muted/50 [&_img]:grayscale" : undefined}
                >
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <PlayerAvatar name={row.name} photoUrl={row.photoUrl} className="size-8" />
                      <span className="grid min-w-0 leading-tight">
                        <Link
                          // Hosts see the player's public card; admins their account.
                          href={
                            (admin || !row.handle ? `/admin/users/${row.userId}` : `/players/${row.handle}`) as Route
                          }
                          className="truncate font-medium hover:underline"
                        >
                          {row.name}
                        </Link>
                        {row.email ? <span className="truncate text-xs text-muted-foreground">{row.email}</span> : null}
                        {/* The host invites each player to the lobby by Riot ID. */}
                        {row.riotId ? (
                          <CopyText
                            value={row.riotId}
                            label="Riot ID"
                            copiedMessage={`${row.name}'s Riot ID copied`}
                            className="text-xs text-muted-foreground"
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">No Riot ID yet</span>
                        )}
                        {row.riotId ? (
                          <OpggLink riotId={row.riotId} platform={row.riotPlatform} className="text-xs" />
                        ) : null}
                      </span>
                    </div>
                  </TableCell>
                  {tournament.rules.teamSize > 1 ? (
                    <TableCell className="hidden md:table-cell">
                      {row.teamName ? (
                        <span className="flex items-center gap-1.5">
                          {row.teamName}
                          {row.isCaptain ? <Badge variant="secondary">Captain</Badge> : null}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Solo</span>
                      )}
                    </TableCell>
                  ) : null}
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {rankOf.get(row.skillLevelId) ?? "-"}
                  </TableCell>
                  {showPaid ? (
                    <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">
                      {paidLabel(row)}
                      {row.refundedCents ? (
                        <span className="block text-xs">{formatMoney(row.refundedCents)} refunded</span>
                      ) : null}
                    </TableCell>
                  ) : null}
                  <TableCell className="hidden text-muted-foreground lg:table-cell">
                    {formatDate(row.createdAt, timezone)}
                  </TableCell>
                  <TableCell>
                    {row.status === "confirmed" ? (
                      <Badge variant="outline">Confirmed</Badge>
                    ) : row.status === "pending" ? (
                      pendingBadge(row)
                    ) : (
                      <Badge variant="secondary">{row.amountCents === 0 ? "Removed" : "Refunded"}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {/* Zelle and PayPal payments have this in Payments to confirm, above. */}
                    {!admin ? null : row.status === "pending" &&
                      row.payment &&
                      row.payment.provider !== "manual" &&
                      editable ? (
                      <WaiveFeeButton paymentId={row.payment.id} name={row.name} sent={row.payment.sentAt !== null} />
                    ) : row.status === "confirmed" && row.amountCents - row.refundedCents > 0 ? (
                      <RefundDialog
                        registrationId={row.id}
                        name={row.name}
                        maxCents={row.amountCents - row.refundedCents}
                        coveredByCaptain={row.coveredByCaptain}
                        byHand={row.payment && row.payment.provider !== "mock" ? row.payment.method : null}
                      />
                    ) : row.status === "confirmed" && row.amountCents === 0 && editable ? (
                      <RemoveEntryButton registrationId={row.id} name={row.name} />
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {invites.length ? <InvitedPlayers invites={invites} timezone={timezone} /> : null}
    </div>
  )
}
