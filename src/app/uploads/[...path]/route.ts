import { readFile } from "node:fs/promises"
import path from "node:path"

import { isProduction } from "@/lib/env"
import { LOCAL_UPLOAD_DIR, sanitizeKey } from "@/lib/storage"

const CONTENT_TYPES: Record<string, string> = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
}

/** Serves locally stored uploads in development (production uses Vercel Blob URLs). */
export async function GET(_request: Request, { params }: RouteContext<"/uploads/[...path]">) {
  if (isProduction) return new Response("Not found", { status: 404 })
  const key = sanitizeKey((await params).path.join("/"))
  const type = CONTENT_TYPES[path.extname(key).toLowerCase()]
  if (!key || !type) return new Response("Not found", { status: 404 })
  try {
    const data = await readFile(path.join(LOCAL_UPLOAD_DIR, key))
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable" },
    })
  } catch {
    return new Response("Not found", { status: 404 })
  }
}
