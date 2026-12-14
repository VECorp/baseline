"use client"

import { useEffect, useState } from "react"

import type { LiveMatchView } from "@/lib/live/view"
import { LiveMatchCard, LiveTag } from "./live-scoreboard"

/** How often open scoreboards check for new points. */
const POLL_MS = 4000

/**
 * Keeps a list of live matches up to date while the tab is visible. `query` is
 * the /api/live query, e.g. "tournament=<id>".
 */
export function usePolledLive<T>(query: string, initial: T): T {
  const [data, setData] = useState(initial)
  useEffect(() => {
    let stopped = false
    let timer: number | undefined
    const tick = async () => {
      if (document.visibilityState === "visible") {
        try {
          const response = await fetch(`/api/live?${query}`, { cache: "no-store" })
          if (response.ok && !stopped) setData((await response.json()) as T)
        } catch {
          // Offline for a moment: try again next time.
        }
      }
      if (!stopped) timer = window.setTimeout(tick, POLL_MS)
    }
    timer = window.setTimeout(tick, POLL_MS)
    const onVisible = () => {
      if (document.visibilityState !== "visible") return
      window.clearTimeout(timer)
      void tick()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [query])
  return data
}

/** "Live now": the matches being scored, updating on their own. Hidden when nothing is live. */
export function LiveNow({
  query,
  initial,
  showTournament = false,
  title = "Live now",
}: {
  query: string
  initial: LiveMatchView[]
  showTournament?: boolean
  title?: string
}) {
  const matches = usePolledLive(query, initial)
  if (!matches.length) return null
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="flex items-center gap-3 text-sm font-semibold">
        {title}
        <LiveTag />
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {matches.map((m) => (
          <LiveMatchCard key={m.id} match={m} showTournament={showTournament} />
        ))}
      </div>
    </section>
  )
}
