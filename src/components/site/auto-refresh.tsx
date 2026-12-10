"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"

/** Re-fetches the page's server data every `seconds` while the tab is visible (e.g. a live bracket). */
export function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const router = useRouter()
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh()
    }
    const timer = window.setInterval(refresh, seconds * 1000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [router, seconds])
  return null
}
