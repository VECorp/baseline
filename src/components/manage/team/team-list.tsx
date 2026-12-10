"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { LuLogOut, LuUserMinus } from "react-icons/lu"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { HOST_ROLES, ROLE_LABEL, type HostRoleName } from "@/lib/hosts/input"
import { changeTeamMemberRole, leaveTeam, removeFromTeam } from "@/server/actions/hosts"

export type TeamRow = {
  userId: string
  name: string
  handle: string | null
  photoUrl: string | null
  role: HostRoleName
  /** "Joined Mar 3" or "Invited Mar 3". */
  since: string
  pending: boolean
}

/** A host's team. Owners change roles and take people off it; anyone can leave (except the last owner). */
export function TeamList({
  hostId,
  hostName,
  rows,
  me,
  canManage,
}: {
  hostId: string
  hostName: string
  rows: TeamRow[]
  me: string
  canManage: boolean
}) {
  return (
    <ul aria-label="Team members" className="divide-y overflow-hidden rounded-xl border bg-card">
      {rows.map((row) => (
        <TeamMemberRow
          key={row.userId}
          hostId={hostId}
          hostName={hostName}
          row={row}
          isMe={row.userId === me}
          canManage={canManage}
        />
      ))}
    </ul>
  )
}

function TeamMemberRow({
  hostId,
  hostName,
  row,
  isMe,
  canManage,
}: {
  hostId: string
  hostName: string
  row: TeamRow
  isMe: boolean
  canManage: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()

  function changeRole(role: HostRoleName) {
    start(async () => {
      const result = await changeTeamMemberRole({ hostId, userId: row.userId, role })
      if (!result.ok) return void toast.error(result.error)
      toast.success(`${row.name} is now ${role === "owner" ? "an" : "a"} ${ROLE_LABEL[role].toLowerCase()}`)
    })
  }

  const name = (
    <span className="grid min-w-0 leading-tight">
      <span className="truncate text-sm font-medium">
        {row.name}
        {isMe ? <span className="font-normal text-muted-foreground"> (you)</span> : null}
      </span>
      <span className="truncate text-xs text-muted-foreground">
        {row.handle ? `@${row.handle} · ` : ""}
        {row.since}
      </span>
    </span>
  )

  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <PlayerAvatar name={row.name} photoUrl={row.photoUrl} className="size-9" />
        {row.handle ? (
          <Link href={`/players/${row.handle}`} className="min-w-0 hover:underline hover:underline-offset-4">
            {name}
          </Link>
        ) : (
          name
        )}
        {row.pending ? <Badge variant="secondary">Invited</Badge> : null}
      </div>
      <div className="ml-12 flex items-center gap-2 sm:ml-0">
        {pending ? <Spinner className="text-muted-foreground" /> : null}
        {canManage ? (
          <NativeSelect
            value={row.role}
            onChange={(e) => changeRole(e.target.value as HostRoleName)}
            disabled={pending}
            aria-label={`${row.name}'s role`}
            className="w-36"
          >
            {HOST_ROLES.map((role) => (
              <NativeSelectOption key={role} value={role}>
                {ROLE_LABEL[role]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : (
          <Badge variant="outline">{ROLE_LABEL[row.role]}</Badge>
        )}
        {/* One width for every row's action, so the role menus line up. */}
        <span className="flex w-20 justify-end">
          {isMe ? (
            <ConfirmDialog
              trigger={
                <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive">
                  <LuLogOut data-icon="inline-start" aria-hidden /> Leave
                </Button>
              }
              title={`Leave ${hostName}?`}
              description="You won't be able to run its tournaments anymore. An owner can invite you back."
              confirmLabel="Leave"
              destructive
              onConfirm={async () => {
                const result = await leaveTeam({ hostId })
                if (!result.ok) return result
                toast.success(`You left ${result.data.name}`)
                router.push("/manage")
                return { ok: true }
              }}
            />
          ) : canManage ? (
            <ConfirmDialog
              trigger={
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={row.pending ? `Cancel ${row.name}'s invite` : `Remove ${row.name}`}
                >
                  <LuUserMinus aria-hidden />
                </Button>
              }
              title={row.pending ? `Cancel ${row.name}'s invite?` : `Remove ${row.name} from the team?`}
              description={
                row.pending
                  ? "The invite stops working. You can send a new one later."
                  : `They won't be able to run tournaments for ${hostName} anymore.`
              }
              confirmLabel={row.pending ? "Cancel invite" : "Remove"}
              destructive
              successMessage={row.pending ? "Invite canceled" : `${row.name} removed`}
              onConfirm={() => removeFromTeam({ hostId, userId: row.userId })}
            />
          ) : null}
        </span>
      </div>
    </li>
  )
}
