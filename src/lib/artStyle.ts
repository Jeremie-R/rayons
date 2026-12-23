import { useSyncExternalStore } from 'react'

// Which illustrations the app shows: the drawn ones, or the cubist set. Kept on this device.

export type ArtStyle = 'drawn' | 'cubist'
const KEY = 'rayons:art'

function read(): ArtStyle {
  try {
    return localStorage.getItem(KEY) === 'cubist' ? 'cubist' : 'drawn'
  } catch {
    return 'drawn'
  }
}

let style = read()
const listeners = new Set<() => void>()

export function setArtStyle(next: ArtStyle) {
  style = next
  try {
    if (next === 'drawn') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, next)
  } catch {
    // Kept for this visit only.
  }
  for (const listener of listeners) listener()
}

export function useArtStyle(): ArtStyle {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange)
      return () => {
        listeners.delete(onChange)
      }
    },
    () => style,
  )
}
