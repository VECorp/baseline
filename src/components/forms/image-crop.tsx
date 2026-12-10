"use client"

import { useRef, useState } from "react"
import Cropper, { type Area } from "react-easy-crop"
import { LuZoomIn } from "react-icons/lu"

import { FormError, SubmitButton } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Slider } from "@/components/ui/slider"
import { IMAGE_PRESETS, type ImagePresetName } from "@/lib/images"
import { cn } from "@/lib/utils"

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new window.Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("Couldn't read that image"))
    img.src = src
  })
}

/** Crops in the browser to the stored size, so uploads stay small; the server re-encodes and strips metadata. */
async function cropToJpeg(src: string, area: Area, preset: ImagePresetName): Promise<File> {
  const { width, height } = IMAGE_PRESETS[preset]
  const img = await loadImage(src)
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Your browser couldn't process the image")
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, width, height)
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't process the image"))), "image/jpeg", 0.9)
  )
  return new File([blob], "image.jpg", { type: "image/jpeg" })
}

type Upload = (file: File) => Promise<{ ok: true } | { ok: false; error: string }>

/**
 * Choosing an image, framing it to `preset`'s shape and uploading it. Returns
 * `choose` (opens the file picker) plus the hidden input and the crop dialog
 * to render.
 */
export function useImageCrop({
  preset,
  upload,
  title,
  description,
  confirmLabel = "Save",
}: {
  preset: ImagePresetName
  /** Sends the cropped file; resolves once it's saved. */
  upload: Upload
  title: string
  description: string
  confirmLabel?: string
}) {
  const { width, height, minWidth, minHeight, round } = IMAGE_PRESETS[preset]
  const inputRef = useRef<HTMLInputElement>(null)
  const [source, setSource] = useState<string | null>(null)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [area, setArea] = useState<Area | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function onFile(file: File | undefined) {
    if (!file) return
    setError(null)
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file.")
      return
    }
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setSource(URL.createObjectURL(file))
  }

  function close() {
    if (source) URL.revokeObjectURL(source)
    setSource(null)
    if (inputRef.current) inputRef.current.value = ""
  }

  async function confirm() {
    if (!source || !area) return
    // Scaling a small crop up would look blurry wherever it's shown.
    if (area.width < minWidth || area.height < minHeight) {
      setError("That's too small to look sharp. Zoom out, or choose a bigger image.")
      return
    }
    setPending(true)
    setError(null)
    try {
      const result = await upload(await cropToJpeg(source, area, preset))
      if (!result.ok) {
        setError(result.error)
        return
      }
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed. Please try again.")
    } finally {
      setPending(false)
    }
  }

  const wide = width > height
  const input = (
    <input
      ref={inputRef}
      type="file"
      accept="image/*"
      className="sr-only"
      tabIndex={-1}
      aria-hidden
      onChange={(e) => onFile(e.target.files?.[0])}
    />
  )
  const dialog = (
    <Dialog open={source !== null} onOpenChange={(open) => !open && !pending && close()}>
      <DialogContent className={wide ? "sm:max-w-2xl" : "sm:max-w-md"}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div
          className={cn("relative mx-auto w-full overflow-hidden rounded-xl bg-black", !wide && "max-w-72")}
          style={{ aspectRatio: `${width} / ${height}` }}
        >
          {source ? (
            <Cropper
              image={source}
              crop={crop}
              zoom={zoom}
              aspect={width / height}
              cropShape={round ? "round" : "rect"}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_, pixels) => {
                setArea(pixels)
                setError(null)
              }}
              showGrid={false}
              objectFit="cover"
            />
          ) : null}
        </div>
        <label className="flex items-center gap-3 text-sm text-muted-foreground">
          <LuZoomIn className="size-4 shrink-0" aria-hidden />
          <Slider
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onValueChange={(v) => setZoom(Array.isArray(v) ? v[0] : v)}
            aria-label="Zoom"
          />
        </label>
        <FormError message={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <SubmitButton type="button" pending={pending} pendingLabel="Uploading…" onClick={confirm} disabled={!area}>
            {confirmLabel}
          </SubmitButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  return {
    choose: () => inputRef.current?.click(),
    /** Problems picking a file (problems with the crop show in the dialog). */
    error: source ? null : error,
    pending,
    input,
    dialog,
  }
}
