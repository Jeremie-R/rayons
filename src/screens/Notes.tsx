import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { CheckIcon, NoteIcon, PlusIcon, SearchIcon } from '../components/icons'
import { EmptyState, ErrorNote, IconButton, Loading, tooltip } from '../components/ui'
import { keys, useBackend, useQuery } from '../data/store'
import { htmlToText } from '../lib/html'
import { useShortcut } from '../lib/shortcuts'
import { tagLabel } from '../lib/tags'
import { TAGS, type Note, type NoteDraft, type TagId } from '../lib/types'
import { NoteEditor } from '../notes/NoteEditor'
import { NotesGrid } from '../notes/NotesGrid'
import { useNoteActions } from '../notes/useNotes'

// Notes, like Google Keep: short notes in a masonry grid, pinned ones first. A colour and a
// project each; filter by colour, search by words.

export type Editing = { note: Note | null; preset?: Partial<NoteDraft> } | null

export function NotesScreen() {
  const backend = useBackend()
  const actions = useNoteActions()
  const [params, setParams] = useSearchParams()
  const { data: notes, error, reload } = useQuery(`${keys.notes}all`, () => backend.listNotes())
  const { data: projects } = useQuery(keys.projects, () => backend.listProjects())
  const [editing, setEditing] = useState<Editing>(null)
  const [search, setSearch] = useState('')
  const colour = (TAGS as readonly string[]).includes(params.get('tag') ?? '') ? (params.get('tag') as TagId) : null

  const setColour = (next: TagId | null) =>
    setParams(
      (current) => {
        const p = new URLSearchParams(current)
        if (next) p.set('tag', next)
        else p.delete('tag')
        return p
      },
      { replace: true },
    )

  useShortcut('c', () => setEditing({ note: null }))
  // /notes?new=1 (from the command bar) starts a note.
  useEffect(() => {
    if (params.get('new') !== '1') return
    setEditing({ note: null })
    setParams(
      (current) => {
        const p = new URLSearchParams(current)
        p.delete('new')
        return p
      },
      { replace: true },
    )
  }, [params])

  const shown = useMemo(() => {
    const words = search.trim().toLowerCase()
    return (notes ?? []).filter((note) => {
      if (colour && note.tag !== colour) return false
      if (!words) return true
      const project = projects?.find((p) => p.id === note.projectId)?.name ?? ''
      return `${note.title}\n${htmlToText(note.body)}\n${project}`.toLowerCase().includes(words)
    })
  }, [notes, projects, colour, search])
  const pinned = shown.filter((note) => note.pinned)
  const others = shown.filter((note) => !note.pinned)
  const open = (note: Note) => setEditing({ note })
  const pin = (note: Note) => void actions.setPinned(note, !note.pinned)

  return (
    <div className="page notes-page">
      <header className="notes-page__header">
        <div className="notes-page__title">
          <h1>Notes</h1>
          <IconButton icon={PlusIcon} label="New note" shortcut="c" variant="round" onClick={() => setEditing({ note: null })} />
        </div>
        <div className="notes-page__tools">
          <div className="search notes-page__search">
            <SearchIcon size={16} />
            <input type="search" className="search__input" placeholder="search notes" aria-label="Search notes" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="tag-bar" role="group" aria-label="Show colour">
            <button type="button" className={`tag tag--all tag--button ${!colour ? 'is-active' : ''}`} aria-pressed={!colour} onClick={() => setColour(null)}>
              all
            </button>
            {TAGS.map((t) => (
              <button
                key={t}
                type="button"
                className="swatch swatch--filter"
                data-tag={t}
                aria-pressed={colour === t}
                aria-label={`Only ${tagLabel(t).toLowerCase()}`}
                onClick={() => setColour(colour === t ? null : t)}
                {...tooltip(tagLabel(t))}
              >
                {colour === t && <CheckIcon size={14} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="notes-page__body">
        <button type="button" className="note-take" onClick={() => setEditing({ note: null, preset: colour ? { tag: colour } : undefined })}>
          <NoteIcon size={18} />
          Take a note…
        </button>

        {error && !notes ? (
          <ErrorNote error={error} onRetry={reload} />
        ) : !notes ? (
          <Loading label="Loading notes" />
        ) : shown.length === 0 ? (
          <EmptyState title={search || colour ? 'No notes match' : 'No notes yet'} icon={NoteIcon} art={!search && !colour ? 'clear' : undefined}>
            {search || colour ? 'Try other words, or another colour.' : 'Quick thoughts, lists, links. Give one a colour or a project.'}
          </EmptyState>
        ) : (
          <>
            {pinned.length > 0 && (
              <section className="notes-page__group" aria-label="Pinned">
                <h2 className="notes-page__heading">Pinned</h2>
                <NotesGrid notes={pinned} projects={projects} onOpen={open} onPin={pin} />
              </section>
            )}
            {others.length > 0 && (
              <section className="notes-page__group" aria-label={pinned.length ? 'Others' : 'Notes'}>
                {pinned.length > 0 && <h2 className="notes-page__heading">Others</h2>}
                <NotesGrid notes={others} projects={projects} onOpen={open} onPin={pin} />
              </section>
            )}
          </>
        )}
      </div>

      {editing && <NoteEditor key={editing.note?.id ?? 'new'} note={editing.note} preset={editing.preset} onClose={() => setEditing(null)} />}
    </div>
  )
}
