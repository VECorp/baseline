"use client"

import { ImageField } from "@/components/forms/image-field"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { removeNewsCover, uploadNewsCover } from "@/server/actions/news"

/** A story's photo, saved as soon as it's chosen. */
export function NewsCoverCard({ postId, coverUrl }: { postId: string; coverUrl: string | null }) {
  return (
    <Card className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Photo</CardTitle>
        <CardDescription>
          Shown on the story&apos;s card on the home page and across the top of its page.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ImageField
          preset="newsCover"
          imageUrl={coverUrl}
          label="Photo"
          description="A wide photo (16:9), at least 800 pixels wide."
          cropTitle="Frame the photo"
          cropDescription="Drag to position it, then zoom to fit."
          upload={(image) => uploadNewsCover({ postId, image })}
          remove={() => removeNewsCover({ postId })}
          previewClassName="w-full sm:w-64"
        />
      </CardContent>
    </Card>
  )
}
