export type LatLng = { lat: number; lng: number }

const EARTH_MILES = 3958.8

/** Straight-line distance in miles (haversine). */
export function milesBetween(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** A distance as people say it: "Under 1 mi", "4 mi", "25 mi". Never exact, so nobody's home can be found. */
export function formatMiles(miles: number): string {
  if (miles < 1) return "Under 1 mi"
  return `${Math.round(miles)} mi`
}

/** An age as a decade ("30s"), so a birth date is never shown. */
export function ageBand(age: number): string {
  if (age < 20) return "Under 20"
  return `${Math.floor(age / 10) * 10}s`
}
