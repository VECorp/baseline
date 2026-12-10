"use client"

import Image from "next/image"
import { LuCamera, LuImageUp } from "react-icons/lu"

import { useImageCrop } from "@/components/forms/image-crop"
import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import { uploadPhoto } from "@/server/actions/profile"

export function PhotoUploader({
  photoUrl,
  name,
  onUploaded,
}: {
  photoUrl: string | null
  name: string
  onUploaded: (photoUrl: string) => void
}) {
  const photo = useImageCrop({
    preset: "playerPhoto",
    title: "Frame your photo",
    description: "Drag to position your face in the frame, then zoom to fit.",
    confirmLabel: "Use photo",
    upload: async (file) => {
      const formData = new FormData()
      formData.set("photo", file)
      const result = await uploadPhoto(formData)
      if (result.ok) onUploaded(result.data.photoUrl)
      return result
    },
  })

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
      <button
        type="button"
        onClick={photo.choose}
        className="group relative aspect-[4/5] w-44 shrink-0 overflow-hidden rounded-xl border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        aria-label={photoUrl ? "Change photo" : "Add photo"}
      >
        {photoUrl ? (
          <Image src={photoUrl} alt={`Photo of ${name}`} fill sizes="176px" className="object-cover" />
        ) : (
          <span className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground">
            <LuCamera className="size-8" aria-hidden />
            <span className="text-sm font-medium">Add photo</span>
          </span>
        )}
        <span className="absolute inset-x-0 bottom-0 bg-black/55 py-1.5 text-center text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          {photoUrl ? "Change photo" : "Add photo"}
        </span>
      </button>

      <div className="flex flex-col gap-3 text-center sm:text-left">
        <div>
          <p className="font-medium">Your face photo</p>
          <p className="mt-1 text-sm text-muted-foreground">
            This goes front and center on your player card. Use a clear, well-lit photo of your face: no sunglasses, no
            group shots.
          </p>
        </div>
        <FormError message={photo.error} />
        <div>
          <Button type="button" variant={photoUrl ? "outline" : "default"} size="lg" onClick={photo.choose}>
            <LuImageUp data-icon="inline-start" aria-hidden />
            {photoUrl ? "Choose a different photo" : "Choose photo"}
          </Button>
        </div>
        {photo.input}
      </div>

      {photo.dialog}
    </div>
  )
}
