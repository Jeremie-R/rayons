import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { RichText } from '../components/RichText'
import { FolderIcon, PinIcon } from '../components/icons'
import { tooltip } from '../components/ui'
import { useIsMobile } from '../lib/hooks'
import { htmlToText, toggleTask } from '../lib/html'
import type { Note, Project } from '../lib/types'
import { useNoteActions } from './useNotes'

// Notes as a masonry grid, like Google Keep: columns as wide as there's room for, notes placed
// row by row into whichever column is shortest so far.

const GAP = 12

/** A guess at a note's height, enough to keep the columns even without measuring. */
function estimate(note: Note, width: number) {
  const perLine = Math.max(16, Math.floor((width - 32) / 7.5))
  const lines = htmlToText(note.body).split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0)
  return 48 + (note.title ? 26 : 0) + Math.min(lines, 12) * 21 + (note.projectId ? 34 : 0)
}

function useWidth() {
  const [el, ref] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!el) return
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    setWidth(el.clientWidth)
    return () => observer.disconnect()
  }, [el])
  return [ref, width] as const
}

export function NotesGrid({
  notes,
  projects,
  onOpen,
  onPin,
  minWidth = 220,
}: {
  notes: Note[]
  projects?: Project[]
  onOpen: (note: Note) => void
  onPin?: (note: Note) => void
  /** The narrowest a column may be. */
  minWidth?: number
}) {
  const [ref, width] = useWidth()
  const actions = useNoteActions()
  // Phones: two columns, like Keep.
  const narrowest = useIsMobile() ? Math.min(minWidth, 150) : minWidth
  const count = Math.max(1, Math.floor((width + GAP) / (narrowest + GAP)))
  const columnWidth = width ? (width - GAP * (count - 1)) / count : minWidth
  const columns = useMemo(() => {
    const out: Note[][] = Array.from({ length: count }, () => [])
    const heights = new Array(count).fill(0)
    for (const note of notes) {
      const shortest = heights.indexOf(Math.min(...heights))
      out[shortest].push(note)
      heights[shortest] += estimate(note, columnWidth) + GAP
    }
    return out
  }, [notes, count, columnWidth])
  const projectName = (id: string | null) => projects?.find((p) => p.id === id)?.name

  return (
    <div ref={ref} className="notes-grid" style={{ gap: GAP }}>
      {width > 0 &&
        columns.map((column, index) => (
          <div key={index} className="notes-grid__column" style={{ gap: GAP }}>
            {column.map((note) => (
              <NoteCard key={note.id} note={note} project={projectName(note.projectId)} onOpen={() => onOpen(note)} onPin={onPin ? () => onPin(note) : undefined} onTick={(index) => void actions.write(note, { body: toggleTask(note.body, index) })} />
            ))}
          </div>
        ))}
    </div>
  )
}

/** Long notes stop after some lines in the grid, fading out; opened, they're whole. */
function NoteBody({ value, onTick }: { value: string; onTick: (index: number) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [cut, setCut] = useState(false)
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () => setCut((element.firstElementChild as HTMLElement).offsetHeight > element.clientHeight + 2)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [value])
  return (
    <div ref={box} className={`note-card__body ${cut ? 'is-cut' : ''}`}>
      <RichText value={value} onToggle={onTick} />
    </div>
  )
}

function NoteCard({ note, project, onOpen, onPin, onTick }: { note: Note; project?: string; onOpen: () => void; onPin?: () => void; onTick: (index: number) => void }) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen()
    }
  }
  return (
    <article
      className={`note-card ${note.pinned ? 'is-pinned' : ''}`}
      data-tag={note.tag ?? 'none'}
      tabIndex={0}
      role="button"
      aria-label={`Note${note.title ? `: ${note.title}` : ''}`}
      onClick={onOpen}
      onKeyDown={onKeyDown}
    >
      {onPin && (
        <button
          type="button"
          className="note-card__pin"
          aria-label={note.pinned ? 'Unpin' : 'Pin'}
          aria-pressed={note.pinned}
          onClick={(event) => {
            event.stopPropagation()
            onPin()
          }}
          {...tooltip(note.pinned ? 'Unpin' : 'Pin')}
        >
          <PinIcon size={16} />
        </button>
      )}
      {note.title && <h3 className="note-card__title">{note.title}</h3>}
      {note.body && <NoteBody value={note.body} onTick={onTick} />}
      {!note.title && !note.body && <span className="note-card__empty">Empty note</span>}
      {project && (
        <span className="note-card__project">
          <FolderIcon size={14} />
          {project}
        </span>
      )}
    </article>
  )
}
