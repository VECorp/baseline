"use client"

import Image from "next/image"
import { useState, useTransition } from "react"
import { LuImageOff, LuLock, LuLockOpen } from "react-icons/lu"
import { toast } from "sonner"

import { BasicsForm } from "@/components/profile/basics-form"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import type { BasicsFormInput } from "@/lib/players/profile-input"
import { adminRemovePhoto, adminSetRank, adminUpdateBasics } from "@/server/actions/admin-users"
import type { GameProfile } from "@/server/queries/profile"

export function UserProfilePanel({
  userId,
  basics,
  photoUrl,
  name,
}: {
  userId: string
  basics: BasicsFormInput
  photoUrl: string | null
  name: string
}) {
  return (
    <div className="flex flex-col gap-5">
      <Card className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Photo</CardTitle>
          <CardDescription>
            Remove photos that aren&apos;t a clear, appropriate face photo. The player can upload a new one.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-4">
          <div className="relative aspect-[4/5] w-24 overflow-hidden rounded-lg border bg-muted">
            {photoUrl ? (
              <Image src={photoUrl} alt={`Photo of ${name}`} fill sizes="96px" className="object-cover" />
            ) : null}
          </div>
          {photoUrl ? (
            <ConfirmDialog
              trigger={
                <Button variant="outline">
                  <LuImageOff data-icon="inline-start" aria-hidden /> Remove photo
                </Button>
              }
              title={`Remove ${name}'s photo?`}
              description="Their card shows their initials until they upload a new photo. They stay registered for any tournaments."
              confirmLabel="Remove photo"
              destructive
              successMessage="Photo removed"
              onConfirm={() => adminRemovePhoto({ userId })}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No photo uploaded.</p>
          )}
        </CardContent>
      </Card>
      <Card className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Profile</CardTitle>
          <CardDescription>Changes apply right away and to future registrations.</CardDescription>
        </CardHeader>
        <CardContent>
          <BasicsForm
            defaultValues={basics}
            savedHandle={basics.handle}
            submitLabel="Save profile"
            action={(values) => adminUpdateBasics({ userId, basics: values })}
            onSaved={() => toast.success("Profile saved")}
          />
        </CardContent>
      </Card>
    </div>
  )
}

/** The player's League of Legends details, with the rank an admin can correct. */
export function RankPanel({
  userId,
  game,
  ranks,
}: {
  userId: string
  game: GameProfile | null
  ranks: { id: string; label: string }[]
}) {
  return (
    <Card className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">League of Legends</CardTitle>
        <CardDescription>
          Correct a rank if it&apos;s clearly off. A locked rank can&apos;t be changed back by the player.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {game ? (
          <RankRow userId={userId} game={game} ranks={ranks} />
        ) : (
          <p className="text-sm text-muted-foreground">This player hasn&apos;t added their rank yet.</p>
        )}
      </CardContent>
    </Card>
  )
}

function RankRow({
  userId,
  game,
  ranks,
}: {
  userId: string
  game: GameProfile
  ranks: { id: string; label: string }[]
}) {
  const [rank, setRank] = useState(game.skillLevelId)
  const [pending, startTransition] = useTransition()
  const dirty = rank !== game.skillLevelId

  function save(locked: boolean) {
    startTransition(async () => {
      const result = await adminSetRank({ userId, skillLevelId: rank, locked })
      if (result.ok) toast.success(locked ? "Rank set and locked" : "Rank unlocked")
      else toast.error(result.error)
    })
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 font-medium">
          {game.skillLabel}
          {game.skillSetByAdmin ? (
            <Badge variant="outline" className="gap-1">
              <LuLock aria-hidden /> Locked
            </Badge>
          ) : null}
        </p>
        <p className="truncate text-sm text-muted-foreground">
          {[game.riotId ?? "No Riot ID yet", game.position, `Playing since ${game.debutYear}`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <NativeSelect value={rank} onChange={(e) => setRank(e.target.value)} aria-label="Rank" className="min-w-36">
          {ranks.map((r) => (
            <NativeSelectOption key={r.id} value={r.id}>
              {r.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button size="sm" onClick={() => save(true)} disabled={pending || (!dirty && game.skillSetByAdmin)}>
          {pending ? <Spinner data-icon="inline-start" /> : <LuLock data-icon="inline-start" aria-hidden />}
          Set & lock
        </Button>
        {game.skillSetByAdmin && !dirty ? (
          <Button size="sm" variant="ghost" onClick={() => save(false)} disabled={pending} aria-label="Unlock">
            <LuLockOpen aria-hidden />
          </Button>
        ) : null}
      </div>
    </div>
  )
}
