import Link from "next/link"

import { FeatureToggle } from "@/components/admin/feature-toggle"
import { FormatSwatch } from "@/components/tournaments/format-swatch"
import { TournamentStatusBadge } from "@/components/tournaments/status-badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDateTime, formatMoney } from "@/lib/format"
import { manageTournamentPath } from "@/lib/hosts/paths"
import { formatLabel } from "@/lib/tournaments/labels"
import type { ManagedTournamentRow } from "@/server/queries/tournaments"

/**
 * Tournaments to manage, each row opening it in its host's workspace.
 * `showHost` adds who runs each one; `canFeature` (admins) a star that puts it
 * on the home page.
 */
export function TournamentTable({
  rows,
  timezone,
  showHost = false,
  canFeature = false,
}: {
  rows: ManagedTournamentRow[]
  timezone: string
  showHost?: boolean
  canFeature?: boolean
}) {
  return (
    <div className="overflow-hidden rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Tournament</TableHead>
            {showHost ? <TableHead className="hidden lg:table-cell">Host</TableHead> : null}
            <TableHead className="hidden md:table-cell">Starts</TableHead>
            <TableHead className="hidden sm:table-cell">Players</TableHead>
            <TableHead className="hidden lg:table-cell">Fee</TableHead>
            <TableHead>Status</TableHead>
            {canFeature ? (
              <TableHead className="w-12">
                <span className="sr-only">On the home page</span>
              </TableHead>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((t) => (
            <TableRow key={t.id} className="relative">
              <TableCell>
                <Link
                  href={manageTournamentPath(t.host.handle, t.id)}
                  className="flex items-center gap-3 after:absolute after:inset-0"
                >
                  <FormatSwatch formatName={t.formatName} modeName={t.modeName} seed={t.slug} />
                  <span className="grid min-w-0 leading-tight">
                    <span className="truncate font-medium">{t.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {formatLabel(t)}
                      <span className="md:hidden"> · {formatDateTime(t.startsAt, timezone)}</span>
                    </span>
                  </span>
                </Link>
              </TableCell>
              {showHost ? (
                <TableCell className="hidden text-muted-foreground lg:table-cell">{t.host.name}</TableCell>
              ) : null}
              <TableCell className="hidden text-muted-foreground md:table-cell">
                {formatDateTime(t.startsAt, timezone)}
              </TableCell>
              <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">
                {t.confirmedPlayers} / {t.maxEntries * t.teamSize}
              </TableCell>
              <TableCell className="hidden text-muted-foreground tabular-nums lg:table-cell">
                {t.entryFeeCents ? formatMoney(t.entryFeeCents) : "Free"}
              </TableCell>
              <TableCell>
                <TournamentStatusBadge status={t.status} started={t.started} />
              </TableCell>
              {canFeature ? (
                <TableCell className="py-0">
                  {/* Above the row's link, which covers the row. */}
                  {t.status === "published" || t.status === "in_progress" ? (
                    <FeatureToggle tournamentId={t.id} name={t.name} featured={t.featured} className="relative z-10" />
                  ) : null}
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
