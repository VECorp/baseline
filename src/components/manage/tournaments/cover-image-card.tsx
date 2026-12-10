"use client"

import { ImageField } from "@/components/forms/image-field"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { removeTournamentCover, uploadTournamentCover } from "@/server/actions/tournaments"

/** A tournament's cover image, saved as soon as it's chosen. */
export function CoverImageCard({ tournamentId, coverUrl }: { tournamentId: string; coverUrl: string | null }) {
  return (
    <Card className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Cover image</CardTitle>
        <CardDescription>Optional. Shown across the top of the tournament&apos;s public page.</CardDescription>
      </CardHeader>
      <CardContent>
        <ImageField
          preset="tournamentCover"
          imageUrl={coverUrl}
          label="Cover"
          description="A wide photo or graphic (16:9), at least 800 pixels wide."
          cropTitle="Frame the cover"
          cropDescription="Drag to position it, then zoom to fit."
          upload={(image) => uploadTournamentCover({ tournamentId, image })}
          remove={() => removeTournamentCover({ tournamentId })}
          previewClassName="w-full sm:w-64"
        />
      </CardContent>
    </Card>
  )
}
