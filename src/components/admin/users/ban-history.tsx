import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDateTime } from "@/lib/format"
import type { BanRecord } from "@/server/queries/admin-users"
import { AppealDecision } from "./appeal-decision"

const APPEAL_BADGE = {
  pending: { label: "Appeal waiting", variant: "default" },
  accepted: { label: "Appeal accepted", variant: "secondary" },
  rejected: { label: "Appeal turned down", variant: "outline" },
} as const

/** Every ban an account has had, how each ended, and its appeal. */
export function BanHistory({
  bans,
  name,
  timezone,
  canDecide,
  now,
}: {
  bans: BanRecord[]
  name: string
  timezone: string
  /** The super admin decides appeals. */
  canDecide: boolean
  now: Date
}) {
  const when = (date: Date) => formatDateTime(date, timezone)
  return (
    <Card className="mt-5 [--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Ban history</CardTitle>
        <CardDescription>Every ban on this account, newest first.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col divide-y">
          {bans.map((ban) => {
            const ended = ban.liftedAt ?? (ban.expiresAt && ban.expiresAt <= now ? ban.expiresAt : null)
            return (
              <li key={ban.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {ban.expiresAt ? `Banned until ${when(ban.expiresAt)}` : "Banned until lifted"}
                  </span>
                  {ended ? <Badge variant="outline">Over</Badge> : <Badge variant="destructive">In force</Badge>}
                  {ban.appeal ? (
                    <Badge variant={APPEAL_BADGE[ban.appeal.status].variant}>
                      {APPEAL_BADGE[ban.appeal.status].label}
                    </Badge>
                  ) : null}
                </div>
                <p className="text-sm">{ban.reason}</p>
                <p className="text-xs text-muted-foreground">
                  {when(ban.createdAt)}
                  {ban.bannedBy ? ` by ${ban.bannedBy}` : ""}
                  {ban.liftedAt
                    ? ` · Lifted ${when(ban.liftedAt)}${ban.liftedBy ? ` by ${ban.liftedBy}` : ""}`
                    : ended
                      ? ` · Ran out ${when(ended)}`
                      : ""}
                </p>
                {ban.appeal ? (
                  <div className="mt-1 flex flex-col gap-3 rounded-lg border bg-muted/40 p-3">
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">
                        Their appeal · {when(ban.appeal.createdAt)}
                      </p>
                      <p className="mt-1 text-sm whitespace-pre-line">{ban.appeal.message}</p>
                    </div>
                    {ban.appeal.status !== "pending" ? (
                      <p className="text-xs text-muted-foreground">
                        {ban.appeal.status === "accepted" ? "Accepted" : "Turned down"}
                        {ban.appeal.decidedAt ? ` ${when(ban.appeal.decidedAt)}` : ""}
                        {ban.appeal.decidedBy ? ` by ${ban.appeal.decidedBy}` : ""}
                        {ban.appeal.reply ? `: "${ban.appeal.reply}"` : ""}
                      </p>
                    ) : canDecide ? (
                      <AppealDecision appealId={ban.appeal.id} name={name} />
                    ) : (
                      <p className="text-xs text-muted-foreground">Waiting for the super admin.</p>
                    )}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}
