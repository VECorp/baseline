"use client"

import { ImageField } from "@/components/forms/image-field"
import { removeHostImage, uploadHostImage } from "@/server/actions/hosts"

/** A host's avatar and banner, each saved as soon as it's chosen. */
export function HostImages({
  hostId,
  avatarUrl,
  bannerUrl,
}: {
  hostId: string
  avatarUrl: string | null
  bannerUrl: string | null
}) {
  return (
    <div className="flex flex-col gap-6">
      <ImageField
        preset="hostAvatar"
        imageUrl={avatarUrl}
        label="Avatar"
        description="Square, at least 160 pixels. It's next to your name everywhere: tournaments, cards and search."
        cropTitle="Frame your avatar"
        cropDescription="Drag to position it in the circle, then zoom to fit."
        upload={(image) => uploadHostImage({ hostId, kind: "avatar", image })}
        remove={() => removeHostImage({ hostId, kind: "avatar" })}
        previewClassName="w-24"
      />
      <ImageField
        preset="hostBanner"
        imageUrl={bannerUrl}
        label="Banner"
        description="A wide image (3:1), at least 900 pixels wide, across the top of your host page."
        cropTitle="Frame your banner"
        cropDescription="Drag to position it, then zoom to fit."
        upload={(image) => uploadHostImage({ hostId, kind: "banner", image })}
        remove={() => removeHostImage({ hostId, kind: "banner" })}
        previewClassName="w-full sm:w-72"
      />
    </div>
  )
}
