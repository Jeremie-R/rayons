import { useSyncExternalStore } from 'react'
import { invalidate, keys } from './store'

// Changes to mail show on screen at once and reach Gmail a moment later (one at a time, see
// liveBackend). This keeps count of the ones still on their way, and of any that didn't make
// it, so the app can show a quiet "saving" sign, offer to try again, and ask before you close
// the page with changes still waiting.

interface Failure {
  id: number
  message: string
  retry: () => Promise<unknown>
}

export interface SyncState {
  pending: number
  failed: Failure[]
}

let state: SyncState = { pending: 0, failed: [] }
let nextId = 1
const listeners = new Set<() => void>()
const set = (next: SyncState) => {
  state = next
  listeners.forEach((listener) => listener())
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.')

/** Counts `work` as a change on its way to Google; `retry` runs it again if it fails. */
export function trackChange(work: Promise<unknown>, retry: () => Promise<unknown>) {
  set({ ...state, pending: state.pending + 1 })
  work.then(
    () => set({ ...state, pending: Math.max(0, state.pending - 1) }),
    (error) =>
      set({
        pending: Math.max(0, state.pending - 1),
        failed: [...state.failed, { id: nextId++, message: errorText(error), retry }].slice(-20),
      }),
  )
}

/** Sends the failed changes again; any that fail again come back as failures. */
export function retryFailed() {
  const failed = state.failed
  set({ ...state, failed: [] })
  for (const failure of failed) {
    void failure.retry().then(
      () => invalidate(keys.threads, 'thread:', keys.projects),
      () => undefined,
    )
  }
}

export function dismissFailed() {
  set({ ...state, failed: [] })
}

export function useSyncState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}

// Closing the page with changes still on their way would lose them: ask first.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (event) => {
    if (state.pending === 0) return
    event.preventDefault()
    event.returnValue = ''
  })
}
