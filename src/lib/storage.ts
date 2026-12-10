import "server-only"

import { del, put } from "@vercel/blob"
import { mkdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"

import { env, isProduction } from "@/lib/env"

/**
 * Public file storage for player photos. Uses Vercel Blob when
 * BLOB_READ_WRITE_TOKEN is set; otherwise writes to .data/uploads and serves
 * the files from /uploads/* (development only).
 */
export const LOCAL_UPLOAD_DIR = path.join(process.cwd(), ".data", "uploads")

export type StoredFile = { url: string; key: string }

export async function putPublicFile(key: string, data: Buffer, contentType: string): Promise<StoredFile> {
  if (env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(key, data, {
      access: "public",
      contentType,
      addRandomSuffix: true,
      token: env.BLOB_READ_WRITE_TOKEN,
      cacheControlMaxAge: 60 * 60 * 24 * 365,
    })
    return { url: blob.url, key: blob.url }
  }
  if (isProduction) throw new Error("BLOB_READ_WRITE_TOKEN is required to store files in production")

  const safeKey = sanitizeKey(`${key.replace(/\.[^.]+$/, "")}-${Date.now().toString(36)}${path.extname(key)}`)
  const file = path.join(LOCAL_UPLOAD_DIR, safeKey)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, data)
  return { url: `/uploads/${safeKey}`, key: safeKey }
}

export async function deletePublicFile(key: string | null | undefined) {
  if (!key) return
  try {
    if (key.startsWith("https://")) {
      if (env.BLOB_READ_WRITE_TOKEN) await del(key, { token: env.BLOB_READ_WRITE_TOKEN })
      return
    }
    await rm(path.join(LOCAL_UPLOAD_DIR, sanitizeKey(key)), { force: true })
  } catch (error) {
    // A leftover file is harmless; never fail the user's action over it.
    console.error("[storage] Failed to delete", key, error)
  }
}

/** Keeps keys inside the upload directory (no "..", no absolute paths). */
export function sanitizeKey(key: string) {
  return key
    .split("/")
    .map((part) => part.replace(/[^a-zA-Z0-9._-]/g, ""))
    .filter((part) => part && part !== "." && part !== "..")
    .join("/")
}
