import { useSyncExternalStore } from 'react'

// Counts everything the screen is waiting for: the data itself and every picture on it.
const listeners = new Set<() => void>()
let activeCount = 0
let loading = false
let stopTimer: number | undefined

function setLoading(next: boolean) {
  if (loading === next) return
  loading = next
  listeners.forEach((listener) => listener())
}

/** Returns a function that marks this load as finished. Calling it twice is safe. */
export function startLoading(): () => void {
  let finished = false
  activeCount++
  window.clearTimeout(stopTimer)
  setLoading(true)
  return () => {
    if (finished) return
    finished = true
    activeCount--
    if (activeCount > 0) return
    // Pictures start loading just after the data arrives, so wait a moment before stopping.
    window.clearTimeout(stopTimer)
    stopTimer = window.setTimeout(() => setLoading(false), 150)
  }
}

export function useIsLoading() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => loading,
  )
}
