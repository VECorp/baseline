// The images people upload, each cropped to one shape. The browser crops to
// the exact size (so uploads stay small); the server checks and re-encodes.

export type ImagePreset = {
  /** Stored size, in pixels. */
  width: number
  height: number
  /** The smallest crop that still looks sharp at that size, in the original's pixels. */
  minWidth: number
  minHeight: number
  /** Round previews (avatars); the file itself is always a rectangle. */
  round?: boolean
}

export type ImagePresetName = "playerPhoto" | "hostAvatar" | "hostBanner" | "tournamentCover" | "newsCover"

export const IMAGE_PRESETS: Record<ImagePresetName, ImagePreset> = {
  /** The face photo on a player card. */
  playerPhoto: { width: 800, height: 1000, minWidth: 240, minHeight: 300 },
  /** A host's avatar, next to its name everywhere. */
  hostAvatar: { width: 512, height: 512, minWidth: 160, minHeight: 160, round: true },
  /** The wide banner across the top of a host's page. */
  hostBanner: { width: 1800, height: 600, minWidth: 900, minHeight: 300 },
  /** A tournament's cover: its card and the banner on its page. */
  tournamentCover: { width: 1600, height: 900, minWidth: 800, minHeight: 450 },
  /** A news story's photo: its card on the home page and the top of its page. */
  newsCover: { width: 1600, height: 900, minWidth: 800, minHeight: 450 },
}

/** Formats the server can read (phones' HEIC included). */
export const ACCEPTED_IMAGE_TYPES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/avif",
])

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024
