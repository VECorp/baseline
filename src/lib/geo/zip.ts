import "server-only"

import type { LatLng } from "./distance"
import centroids from "./zip-centroids.json"

const table = centroids as unknown as Record<string, [number, number]>

/** Where a US ZIP code is (its centre), or null if it isn't one. */
export function zipLocation(zip: string): LatLng | null {
  const point = table[zip.trim().slice(0, 5)]
  return point ? { lat: point[0], lng: point[1] } : null
}
