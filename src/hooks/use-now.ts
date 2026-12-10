import { useCallback, useSyncExternalStore } from "react"

/**
 * The current time, ticking every `intervalMs` (floored to the tick). It's null
 * on the server and while hydrating, so nothing time-dependent is baked into
 * prerendered HTML and the first client render matches it.
 */
export function useNow(intervalMs = 1000): Date | null {
  const subscribe = useCallback(
    (onTick: () => void) => {
      const timer = setInterval(onTick, intervalMs)
      return () => clearInterval(timer)
    },
    [intervalMs]
  )
  const tick = useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / intervalMs),
    () => null
  )
  return tick === null ? null : new Date(tick * intervalMs)
}
