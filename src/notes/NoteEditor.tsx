import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ColourIcon, FolderIcon, PinIcon, TrashIcon } from '../components/icons'
import { Popover } from '../components/overlays'
import { ColourSwatches, ProjectPicker } from '../components/pickers'
import { Button, IconButton } from '../components/ui'
import { keys, useBackend, useQuery } from '../data/store'
import type { Note, NoteDraft, Tag } from '../lib/types'
import { useNoteActions } from './useNotes'

// A note opened: a card in its own colour over the page, like Keep. Text saves a moment after
// you stop typing (and on close); colour, project and pin apply at once. A new note is saved
// when you close it, if you wrote anything.

const EMPTY: NoteDraft = { title: '', body: '', tag: null, projectId: null, pinned: false }

export function NoteEditor({ note, preset, onClose }: { note: Note | null; preset?: Partial<NoteDraft>; onClose: () => void }) {
  const backend = useBackend()
  const actions = useNoteActions()
  const { data: projects } = useQuery(keys.projects, () => backend.listProjects())
  const dialog = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLTextAreaElement>(null)
  const colourButton = useRef<HTMLButtonElement>(null)
  const [draft, setDraft] = useState<NoteDraft>(() => (note ? { title: note.title, body: note.body, tag: note.tag, projectId: note.projectId, pinned: note.pinned } : { ...EMPTY, ...preset }))
  const [choosingColour, setChoosingColour] = useState(false)
  const saved = useRef({ title: note?.title ?? '', body: note?.body ?? '' })
  const closing = useRef(false)
  const project = projects?.find((p) => p.id === draft.projectId)

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  // The text area grows with what's in it.
  useLayoutEffect(() => {
    const area = body.current
    if (!area) return
    area.style.height = 'auto'
    area.style.height = `${area.scrollHeight}px`
  }, [draft.body])

  // An existing note's text saves a moment after you stop typing.
  useEffect(() => {
    if (!note) return
    const changed = draft.title !== saved.current.title || draft.body !== saved.current.body
    if (!changed) return
    const timer = window.setTimeout(() => {
      saved.current = { title: draft.title, body: draft.body }
      void actions.write(note, { title: draft.title, body: draft.body })
    }, 600)
    return () => window.clearTimeout(timer)
  }, [draft.title, draft.body, note, actions])

  const close = async () => {
    if (closing.current) return
    closing.current = true
    if (note) {
      if (draft.title !== saved.current.title || draft.body !== saved.current.body) void actions.write(note, { title: draft.title, body: draft.body })
    } else if (draft.title.trim() || draft.body.trim()) {
      await actions.create({ ...draft, title: draft.title.trim(), body: draft.body.trimEnd() })
    }
    dialog.current?.close()
    onClose()
  }

  const setColour = async (tag: Tag) => {
    setChoosingColour(false)
    if (!note) return setDraft((d) => ({ ...d, tag }))
    if (await actions.setColour({ ...note, ...draft }, tag)) setDraft((d) => ({ ...d, tag }))
  }

  const setProject = async (projectId: string | null) => {
    if (!note) {
      // A new note in a coloured project takes its colour straight away (you see it before saving).
      const chosen = projects?.find((p) => p.id === projectId)
      return setDraft((d) => ({ ...d, projectId, tag: chosen?.tag ?? d.tag }))
    }
    const tag = await actions.setProject({ ...note, ...draft }, projectId)
    if (tag !== undefined) setDraft((d) => ({ ...d, projectId, tag }))
  }

  const togglePin = () => {
    const pinned = !draft.pinned
    setDraft((d) => ({ ...d, pinned }))
    if (note) void actions.setPinned(note, pinned)
  }

  return (
    <dialog
      ref={dialog}
      className="note-dialog"
      data-tag={draft.tag ?? 'none'}
      aria-label={note ? 'Note' : 'New note'}
      onCancel={(event) => {
        event.preventDefault()
        void close()
      }}
      onPointerDown={(event) => {
        if (event.target === dialog.current) void close()
      }}
    >
      <div className="note-editor">
        <div className="note-editor__top">
          <input
            className="note-editor__title"
            placeholder="Title"
            aria-label="Title"
            value={draft.title}
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                body.current?.focus()
              }
            }}
          />
          <IconButton icon={PinIcon} label={draft.pinned ? 'Unpin' : 'Pin'} active={draft.pinned} onClick={togglePin} className="note-editor__pin" />
        </div>
        <textarea
          ref={body}
          className="note-editor__body"
          placeholder="Take a note…"
          aria-label="Note"
          rows={3}
          autoFocus
          value={draft.body}
          onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              void close()
            }
          }}
        />
        {project && (
          <span className="note-editor__project">
            <FolderIcon size={14} />
            {project.name}
          </span>
        )}
        <div className="note-editor__bar">
          <IconButton ref={colourButton} icon={ColourIcon} label="Colour" aria-expanded={choosingColour} onClick={() => setChoosingColour((open) => !open)} />
          {choosingColour && (
            <Popover anchor={colourButton.current} onClose={() => setChoosingColour(false)} label="Colour" role="dialog" className="note-colours" initialFocus='[aria-checked="true"]'>
              <ColourSwatches value={draft.tag} onChange={(tag) => void setColour(tag)} />
            </Popover>
          )}
          <ProjectPicker
            value={draft.projectId}
            onChange={(projectId) => void setProject(projectId)}
            label="Project"
            trigger={(props) => <IconButton {...props} icon={FolderIcon} label={draft.projectId ? 'Change project' : 'Add to project'} />}
          />
          {note && (
            <IconButton
              icon={TrashIcon}
              label="Delete note"
              onClick={() => {
                closing.current = true
                dialog.current?.close()
                onClose()
                void actions.remove(note)
              }}
            />
          )}
          <span className="note-editor__spacer" />
          <Button variant="ghost" onClick={() => void close()}>
            Close
          </Button>
        </div>
      </div>
    </dialog>
  )
}
