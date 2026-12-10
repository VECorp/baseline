import "server-only"

import sharp from "sharp"

import { ACCEPTED_IMAGE_TYPES, IMAGE_PRESETS, MAX_UPLOAD_BYTES, type ImagePresetName } from "@/lib/images"
import { deletePublicFile, putPublicFile, type StoredFile } from "@/lib/storage"
import { ActionError } from "./errors"

/**
 * Turns an upload into the stored image for `preset`: checks it really is an
 * image and big enough, applies its EXIF orientation, crops it to the preset's
 * shape (keeping what draws the eye) and re-encodes it as WebP. Re-encoding
 * drops all metadata, GPS location included.
 */
export async function processImage(file: Blob, preset: ImagePresetName, noun = "image"): Promise<Buffer> {
  const { width, height, minWidth, minHeight } = IMAGE_PRESETS[preset]
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) throw new ActionError(`Please upload a JPG, PNG or WebP ${noun}.`)
  if (file.size === 0) throw new ActionError(`Choose ${noun === "photo" ? "a photo" : "an image"} to upload.`)
  if (file.size > MAX_UPLOAD_BYTES) throw new ActionError(`That ${noun} is too large. Please use one under 4 MB.`)
  const input = Buffer.from(await file.arrayBuffer())
  try {
    const image = sharp(input, { failOn: "error", limitInputPixels: 40_000_000 })
    const meta = await image.metadata()
    // Sideways phone photos report their stored size: compare the size people see.
    const turned = (meta.orientation ?? 1) >= 5
    const [w, h] = turned ? [meta.height, meta.width] : [meta.width, meta.height]
    if (!w || !h || w < minWidth || h < minHeight) {
      throw new ActionError(`That ${noun} is too small. Please use one at least ${minWidth} by ${minHeight} pixels.`)
    }
    return await image
      .rotate()
      .resize(width, height, { fit: "cover", position: sharp.strategy.attention })
      .webp({ quality: 85 })
      .toBuffer()
  } catch (error) {
    if (error instanceof ActionError) throw error
    throw new ActionError(`We couldn't read that ${noun}. Please try a different one.`)
  }
}

/**
 * Stores an upload as `preset`'s image under `key` (storage makes each key
 * unique) and hands it to `save`, which points the row at it in its own
 * transaction and returns the key of the file it replaced. That file is
 * deleted once `save` succeeds, and the new one if it fails, so nothing is
 * left behind either way.
 */
export async function storeImage(
  file: Blob,
  { preset, key, noun }: { preset: ImagePresetName; key: string; noun?: string },
  save: (stored: StoredFile) => Promise<string | null | undefined>
): Promise<StoredFile> {
  const webp = await processImage(file, preset, noun)
  const stored = await putPublicFile(key, webp, "image/webp")
  let replaced: string | null | undefined
  try {
    replaced = await save(stored)
  } catch (error) {
    await deletePublicFile(stored.key)
    throw error
  }
  await deletePublicFile(replaced)
  return stored
}
