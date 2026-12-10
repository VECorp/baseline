"use client"

import Image from "next/image"
import { useTransition } from "react"
import { LuImagePlus, LuImageUp, LuTrash2 } from "react-icons/lu"
import { toast } from "sonner"

import { useImageCrop } from "@/components/forms/image-crop"
import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import { IMAGE_PRESETS, type ImagePresetName } from "@/lib/images"
import { cn } from "@/lib/utils"

type Result = { ok: true } | { ok: false; error: string }

/**
 * An uploaded image with its preview: choose one, frame it to the preset's
 * shape, and it's saved (the page refreshes with the new one). Remove takes
 * it off again.
 */
export function ImageField({
  preset,
  imageUrl,
  label,
  description,
  cropTitle,
  cropDescription,
  upload,
  remove,
  previewClassName,
}: {
  preset: ImagePresetName
  imageUrl: string | null
  /** What it is, e.g. "Avatar". */
  label: string
  description: string
  cropTitle: string
  cropDescription: string
  upload: (file: File) => Promise<Result>
  remove: () => Promise<Result>
  /** The preview's size, e.g. "w-28" (its height follows the preset's shape). */
  previewClassName?: string
}) {
  const { width, height, round } = IMAGE_PRESETS[preset]
  const [removing, startRemove] = useTransition()
  const image = useImageCrop({
    preset,
    title: cropTitle,
    description: cropDescription,
    upload: async (file) => {
      const result = await upload(file)
      if (result.ok) toast.success(`${label} saved`)
      return result
    },
  })

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <button
        type="button"
        onClick={image.choose}
        aria-label={imageUrl ? `Change ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`}
        className={cn(
          "group relative shrink-0 overflow-hidden border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          round ? "rounded-full" : "rounded-xl",
          !imageUrl && "border-dashed",
          previewClassName
        )}
        style={{ aspectRatio: `${width} / ${height}` }}
      >
        {imageUrl ? (
          <Image src={imageUrl} alt="" fill sizes="(min-width: 640px) 50vw, 100vw" className="object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-muted-foreground">
            <LuImagePlus className="size-6" aria-hidden />
          </span>
        )}
      </button>
      <div className="flex min-w-0 flex-col gap-2">
        <div>
          <p className="text-sm font-medium">{label}</p>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <FormError message={image.error} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={image.choose} disabled={image.pending}>
            <LuImageUp data-icon="inline-start" aria-hidden /> {imageUrl ? "Change" : "Upload"}
          </Button>
          {imageUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive"
              disabled={removing}
              aria-label={`Remove ${label.toLowerCase()}`}
              onClick={() =>
                startRemove(async () => {
                  const result = await remove()
                  if (result.ok) toast.success(`${label} removed`)
                  else toast.error(result.error)
                })
              }
            >
              <LuTrash2 data-icon="inline-start" aria-hidden /> Remove
            </Button>
          ) : null}
        </div>
      </div>
      {image.input}
      {image.dialog}
    </div>
  )
}
