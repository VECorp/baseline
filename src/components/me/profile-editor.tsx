"use client"

import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { BasicsForm } from "@/components/profile/basics-form"
import { GameForm, type GameRatingProps } from "@/components/profile/game-form"
import { PhotoUploader } from "@/components/profile/photo-uploader"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { BasicsFormInput, GameProfileFormInput } from "@/lib/players/profile-input"

export function ProfileEditor({
  basics,
  photoUrl,
  name,
  ratings,
  hands,
  gameValues,
  ratingLocked,
  birthYear,
  currentYear,
}: {
  basics: BasicsFormInput
  photoUrl: string | null
  name: string
  ratings: { id: string; label: string }[]
  hands: string[]
  gameValues: GameProfileFormInput
  birthYear: number
  currentYear: number
} & GameRatingProps) {
  const router = useRouter()
  return (
    <div className="flex flex-col gap-5">
      <Card className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Photo</CardTitle>
        </CardHeader>
        <CardContent>
          <PhotoUploader photoUrl={photoUrl} name={name} onUploaded={() => toast.success("Photo updated")} />
        </CardContent>
      </Card>
      <Card className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Basics</CardTitle>
          <CardDescription>Your age and hometown show on your card. Your phone number stays private.</CardDescription>
        </CardHeader>
        <CardContent>
          <BasicsForm
            defaultValues={basics}
            savedHandle={basics.handle}
            submitLabel="Save basics"
            onSaved={() => {
              toast.success("Profile saved")
              router.refresh()
            }}
          />
        </CardContent>
      </Card>
      <Card className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Tennis</CardTitle>
          <CardDescription>
            Changes apply to future tournaments. Tournaments you&apos;ve already registered for keep your details from
            registration.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <GameForm
            ratings={ratings}
            hands={hands}
            defaultValues={gameValues}
            ratingLocked={ratingLocked}
            birthYear={birthYear}
            currentYear={currentYear}
            submitLabel="Save"
            onSaved={() => toast.success("Tennis details saved")}
          />
        </CardContent>
      </Card>
    </div>
  )
}
