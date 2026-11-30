import { useCallback, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { NextIcon, PrevIcon } from './icons'
import { tooltip } from './ui'

// The border between a list and what's open beside it can be dragged. The width is
// remembered on this device. Double-click puts it back; arrow keys move it too.

const KEY = 'rayons:list-width'
const DEFAULT = 352
const MIN = 260

const max = () => Math.max(MIN, Math.min(720, window.innerWidth * 0.55))
const clamp = (width: number) => Math.round(Math.max(MIN, Math.min(max(), width)))

export function useListWidth() {
  const [width, setWidthState] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(KEY))
      return saved ? clamp(saved) : DEFAULT
    } catch {
      return DEFAULT
    }
  })
  const setWidth = useCallback((next: number) => {
    const value = clamp(next)
    setWidthState(value)
    try {
      localStorage.setItem(KEY, String(value))
    } catch {
      // Remembered for this visit only.
    }
  }, [])
  return [width, setWidth] as const
}

/**
 * The list beside an open conversation or project can be hidden for more room (not on phones).
 * Remembered on this device, for each screen.
 */
export function useListHidden(screen: 'inbox' | 'projects') {
  const key = `rayons:list-hidden:${screen}`
  const [hidden, setHiddenState] = useState(() => {
    try {
      return localStorage.getItem(key) === '1'
    } catch {
      return false
    }
  })
  const setHidden = useCallback(
    (next: boolean) => {
      setHiddenState(next)
      try {
        localStorage.setItem(key, next ? '1' : '0')
      } catch {
        // Remembered for this visit only.
      }
    },
    [key],
  )
  return [hidden, setHidden] as const
}

/**
 * The line between a list and what's open beside it (desktop). Drag it to resize; the round
 * button sitting on it, near the bottom, hides the list or brings it back. Hidden, the line
 * stays at the left edge with only the button.
 */
export function ListEdge({ width, onChange, hidden = false, onToggle }: { width: number; onChange: (width: number) => void; hidden?: boolean; onToggle?: (hidden: boolean) => void }) {
  const label = hidden ? 'Show the list' : 'Hide the list'
  return (
    <div className={`list-edge ${hidden ? 'is-collapsed' : ''}`}>
      {!hidden && <ResizeHandle width={width} onChange={onChange} />}
      {onToggle && (
        <button type="button" className="list-edge__toggle" aria-label={label} aria-expanded={!hidden} onClick={() => onToggle(!hidden)} {...tooltip(label, 'Mod b')}>
          {hidden ? <NextIcon size={16} /> : <PrevIcon size={16} />}
        </button>
      )}
    </div>
  )
}

function ResizeHandle({ width, onChange }: { width: number; onChange: (width: number) => void }) {
  const [dragging, setDragging] = useState(false)

  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    const startX = event.clientX
    const startWidth = width
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    setDragging(true)
    document.body.classList.add('is-resizing')
    const move = (e: globalThis.PointerEvent) => onChange(startWidth + e.clientX - startX)
    const end = () => {
      setDragging(false)
      document.body.classList.remove('is-resizing')
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') onChange(width - 24)
    else if (event.key === 'ArrowRight') onChange(width + 24)
    else return
    event.preventDefault()
  }

  return (
    <div
      className={`resize-handle ${dragging ? 'is-dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the list"
      aria-valuenow={width}
      aria-valuemin={MIN}
      aria-valuemax={Math.round(max())}
      tabIndex={0}
      onPointerDown={start}
      onDoubleClick={() => onChange(DEFAULT)}
      onKeyDown={onKeyDown}
      {...(dragging ? {} : tooltip('Drag to resize · double-click to reset'))}
    />
  )
}
