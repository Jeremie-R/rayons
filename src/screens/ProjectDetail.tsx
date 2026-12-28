import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import connectorDot from '../assets/event-connector.svg'
import { EventArt } from '../calendar/EventArt'
import { EventDialog, newDraft, type EventEditing } from '../calendar/EventDialog'
import { AddEventIcon, ArchiveIcon, AttachmentIcon, BackIcon, ChevronDownIcon, CloseIcon, EditIcon, FolderIcon, InboxIcon, MailIcon, MoreIcon, PlusIcon, TrashIcon } from '../components/icons'
import { Menu, MenuItem, MenuSeparator, useConfirm, useFeedback } from '../components/overlays'
import { colourTrigger, TagPicker } from '../components/pickers'
import { Editor } from '../components/Editor'
import { Button, EmptyState, ErrorNote, EventDot, IconButton, Loading } from '../components/ui'
import { invalidate, keys, updateCached, useBackend, useQuery } from '../data/store'
import { useOpenFile } from '../files/FileViewer'
import { formatBytes, formatDay, formatTime, parseDate } from '../lib/dates'
import { useAutosave, useIsMobile } from '../lib/hooks'
import { asEditorHtml } from '../lib/html'
import { descriptionText, withShortLinks } from '../lib/links'
import { planProjectTag, question } from '../lib/linking'
import { useShortcut } from '../lib/shortcuts'
import type { CalendarEvent, Note, Project, ProjectFile, Tag, ThreadSummary } from '../lib/types'
import { NoteEditor } from '../notes/NoteEditor'
import { NotesGrid } from '../notes/NotesGrid'
import { useNoteActions } from '../notes/useNotes'
import { errorText } from '../mail/actions'
import { ThreadList } from '../mail/ThreadList'
import { ThreadView } from '../mail/ThreadView'

/** With the list hidden, a chevron by the name switches to another project of that list. */
type Switcher = { projects: Project[]; onPick: (projectId: string) => void }

export function ProjectDetail({ projectId, threadId, onBack, switcher }: { projectId: string; threadId?: string; onBack: () => void; switcher?: Switcher }) {
  const backend = useBackend()
  const { data: project, error, reload } = useQuery(keys.project(projectId), () => backend.getProject(projectId))
  if (error && !project) return <ErrorNote error={error} onRetry={reload} />
  if (!project) return <Loading label="Loading project" />
  return <LoadedProject project={project} threadId={threadId} onBack={onBack} switcher={switcher} />
}

function LoadedProject({ project, threadId, onBack, switcher }: { project: Project; threadId?: string; onBack: () => void; switcher?: Switcher }) {
  const backend = useBackend()
  const notify = useFeedback()
  const askFirst = useConfirm()
  const navigate = useNavigate()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(project.name)
  const archived = project.status === 'archived'
  const hero = useRef<HTMLElement>(null)

  // The project's tag, which everything in it shares: asks first when that changes other tags,
  // shows at once, then saves.
  const setTag = async (tag: Tag) => {
    const before = project.tag
    const plan = planProjectTag(project, tag)
    if (plan.kind === 'plain') return
    if (plan.ask && !(await askFirst(question(plan, project, 'This project')))) return
    // The list (key "projects") and this project ("projects:<id>"); not its events or files.
    const apply = (value: Tag) =>
      updateCached<unknown>(keys.projects, (data, key) => {
        if (key === keys.project(project.id)) return { ...(data as Project), tag: value }
        if (key === keys.projects && Array.isArray(data)) return (data as Project[]).map((p) => (p.id === project.id ? { ...p, tag: value } : p))
        return data
      })
    apply(tag)
    updateCached<ThreadSummary[]>(keys.threads, (list) => (Array.isArray(list) ? list.map((t) => (t.projectId === project.id ? { ...t, tag } : t)) : list))
    try {
      await backend.setProjectTag(project.id, tag)
      invalidate(keys.projects, keys.threads, 'thread:', keys.events)
    } catch (e) {
      apply(before)
      notify(errorText(e), { tone: 'error' })
    }
  }
  useShortcut('l', () => hero.current?.querySelector<HTMLElement>('[data-menu="project-tag"]')?.click())

  const rename = async () => {
    setRenaming(false)
    const next = name.trim()
    if (!next || next === project.name) return setName(project.name)
    try {
      await backend.updateProject(project.id, { name: next })
      invalidate(keys.projects)
    } catch (e) {
      notify(errorText(e), { tone: 'error' })
      setName(project.name)
    }
  }

  const toggleArchived = async () => {
    try {
      await backend.setProjectArchived(project.id, !archived)
      invalidate(keys.projects, keys.threads, 'thread:')
      notify(archived ? 'Project is active again' : 'Project archived, with its mail', {
        action: { label: 'Undo', run: () => void backend.setProjectArchived(project.id, archived).then(() => invalidate(keys.projects)) },
      })
    } catch (e) {
      notify(errorText(e), { tone: 'error' })
    }
  }

  const remove = async () => {
    if (!confirm(`Delete the project "${project.name}"? Its mail and events stay in Gmail and Google Calendar; only the project, its notes and uploaded files go.`)) return
    try {
      await backend.deleteProject(project.id)
      invalidate(keys.projects, keys.threads, keys.events)
      notify('Project deleted')
      navigate('/projects')
    } catch (e) {
      notify(errorText(e), { tone: 'error' })
    }
  }

  return (
    <article className="project" aria-label={project.name}>
      <header className="hero" ref={hero}>
        <div className="hero__title">
          {!switcher && <IconButton icon={BackIcon} label="Back to projects" size={24} onClick={onBack} className="hero__back" />}
          {renaming ? (
            <input
              className="hero__rename"
              autoFocus
              value={name}
              aria-label="Project name"
              onChange={(e) => setName(e.target.value)}
              onBlur={rename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
                if (e.key === 'Escape') {
                  setName(project.name)
                  setRenaming(false)
                }
              }}
            />
          ) : (
            <h1 className="hero__heading" onDoubleClick={() => setRenaming(true)}>
              {project.name}
            </h1>
          )}
          {switcher && !renaming && (
            <Menu label="Switch project" align="start" trigger={(props) => <IconButton {...props} icon={ChevronDownIcon} label="Switch project" size={20} className="hero__switch" />}>
              {(close) => (
                <>
                  {switcher.projects.map((p) => (
                    <MenuItem
                      key={p.id}
                      icon={FolderIcon}
                      checked={p.id === project.id}
                      onSelect={() => {
                        close()
                        if (p.id !== project.id) switcher.onPick(p.id)
                      }}
                    >
                      {p.name}
                    </MenuItem>
                  ))}
                </>
              )}
            </Menu>
          )}
        </div>
        <div className="hero__actions">
          <TagPicker
            value={project.tag}
            onChange={(tag) => void setTag(tag)}
            label="Colour this project"
            // As in a conversation: a tag icon until there's a colour, then the colour itself.
            trigger={colourTrigger(project.tag, 'project-tag', 'l')}
          />
          <IconButton icon={archived ? InboxIcon : ArchiveIcon} label={archived ? 'Make active again' : 'Archive project and its mail'} size={24} onClick={toggleArchived} />
          <Menu label="Project actions" trigger={(props) => <IconButton {...props} icon={MoreIcon} label="Project actions" size={24} />}>
            {(close) => (
              <>
                <MenuItem icon={EditIcon} onSelect={() => (close(), setRenaming(true))}>
                  Rename
                </MenuItem>
                <MenuSeparator />
                <MenuItem icon={TrashIcon} danger onSelect={() => (close(), void remove())}>
                  Delete project
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
      </header>

      <div className="project__scroll">
        {archived && (
          <div className="notice">
            <span>
              Archived {project.archivedAt ? formatDay(new Date(project.archivedAt)) : ''}.
              {project.unreadCount > 0 && <strong> {project.unreadCount} new mail since.</strong>}
            </span>
            <Button onClick={toggleArchived}>Make active</Button>
          </div>
        )}
        <EventsSection project={project} />
        <StickyNotesSection project={project} />
        <FilesSection project={project} />
        <NotesSection project={project} />
        <EmailsSection project={project} threadId={threadId} />
      </div>
    </article>
  )
}

function Section({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`project-section ${className}`}>
      <h2 className="project-section__title">{title}</h2>
      {children}
    </section>
  )
}

function EventsSection({ project }: { project: Project }) {
  const backend = useBackend()
  const { data: events } = useQuery(keys.projectEvents(project.id), () => backend.listProjectEvents(project.id))
  const [editing, setEditing] = useState<EventEditing | null>(null)
  const strip = useRef<HTMLDivElement>(null)
  const now = Date.now()
  const firstUpcoming = events?.findIndex((event) => parseDate(event.end).getTime() > now) ?? -1

  // Start at the next event, with the past to the left.
  useEffect(() => {
    if (!strip.current || firstUpcoming <= 0) return
    const card = strip.current.querySelectorAll<HTMLElement>('.event-card')[firstUpcoming]
    strip.current.scrollLeft = card ? card.offsetLeft - strip.current.offsetLeft - 8 : 0
  }, [firstUpcoming])

  const add = (anchor?: DOMRect) => {
    const at = new Date()
    at.setDate(at.getDate() + 1)
    at.setHours(10, 0, 0, 0)
    setEditing({ mode: 'create', draft: newDraft(at, { projectId: project.id, tag: project.tag }), anchor })
  }

  return (
    <Section title="Events">
      <div className="event-strip" ref={strip}>
        {events?.length === 0 && <p className="muted event-strip__empty">No events yet.</p>}
        {events?.map((event, index) => (
          <div key={event.id} className="event-strip__item">
            {index > 0 && <img src={connectorDot} width={32} height={32} alt="" className="event-strip__connector" />}
            <EventCard event={event} past={index < firstUpcoming || firstUpcoming === -1} onOpen={(anchor) => setEditing({ mode: 'edit', event, anchor })} />
          </div>
        ))}
        <div className="event-strip__add">
          <IconButton icon={AddEventIcon} label="Add an event to this project" variant="round" onClick={(e) => add(e.currentTarget.getBoundingClientRect())} />
        </div>
      </div>
      <EventDialog editing={editing} onClose={() => setEditing(null)} />
    </Section>
  )
}

function EventCard({ event, past, onOpen }: { event: CalendarEvent; past: boolean; onOpen: (anchor: DOMRect) => void }) {
  const start = parseDate(event.start)
  return (
    <button type="button" className={`event-card ${past ? 'is-past' : ''}`} onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())}>
      <EventArt event={event} compact />
      <span className="event-card__when">
        <span>{formatDay(start)}</span>
        <span className="event-card__time">
          <EventDot event={event} />
          {event.allDay ? 'all day' : formatTime(start)}
        </span>
      </span>
      <span className="event-card__title">{event.title}</span>
      {/* The card opens the event, where links can be clicked; here they're just their names. */}
      {event.location && <span className="event-card__where">{withShortLinks(event.location)}</span>}
      {event.description && <span className="event-card__notes">{withShortLinks(descriptionText(event.description))}</span>}
    </button>
  )
}

function FilesSection({ project }: { project: Project }) {
  const backend = useBackend()
  const notify = useFeedback()
  const { data: files } = useQuery(keys.files(project.id), () => backend.listFiles(project.id))
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(0)

  const openFile = useOpenFile()
  const upload = async (list: FileList | File[]) => {
    const all = [...list]
    setUploading((n) => n + all.length)
    for (const file of all) {
      try {
        await backend.uploadFile(project.id, file)
      } catch (error) {
        notify(`${file.name}: ${errorText(error)}`, { tone: 'error' })
      } finally {
        setUploading((n) => n - 1)
      }
    }
    invalidate(keys.files(project.id), keys.projects)
  }

  const open = (file: ProjectFile) =>
    openFile({
      name: file.name,
      mimeType: file.mimeType,
      url: () => (file.source === 'mail' && file.messageId && file.attachmentId ? backend.attachmentUrl(file.messageId, file.attachmentId, file.name, file.mimeType) : backend.fileUrl(file)),
    })

  const remove = async (file: ProjectFile) => {
    if (!confirm(`Delete ${file.name} from this project?`)) return
    try {
      await backend.deleteFile(file)
      invalidate(keys.files(project.id))
    } catch (error) {
      notify(errorText(error), { tone: 'error' })
    }
  }

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    if (event.dataTransfer.files.length) void upload(event.dataTransfer.files)
  }

  return (
    <Section title="Files" className={dragging ? 'is-dropping' : ''}>
      <div
        className="files"
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        {files?.map((file) => (
          <span key={file.id} className="file">
            <button type="button" className="file__open" onClick={() => open(file)} data-tooltip={`${file.name} · ${formatBytes(file.size)}${file.source === 'mail' ? ' · attached to a mail' : ''}`}>
              <AttachmentIcon size={20} />
              <span className="file__name">{file.name}</span>
            </button>
            {file.source === 'upload' && (
              <button type="button" className="file__remove" aria-label={`Delete ${file.name}`} title="Delete" onClick={() => remove(file)}>
                <CloseIcon size={14} />
              </button>
            )}
          </span>
        ))}
        {uploading > 0 && <span className="file file--pending">Uploading {uploading}…</span>}
        <IconButton icon={PlusIcon} label="Add files" variant="round" onClick={() => input.current?.click()} />
        <input
          ref={input}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) void upload(e.target.files)
            e.target.value = ''
          }}
        />
      </div>
      {dragging && <p className="files__hint">Drop to add to {project.name}</p>}
    </Section>
  )
}

function NotesSection({ project }: { project: Project }) {
  const backend = useBackend()
  // Notes are HTML since the editor; older plain-text notes open as paragraphs.
  const [initial] = useState(() => asEditorHtml(project.notes))
  const [notes, setNotes] = useState(project.notes)
  const state = useAutosave(notes, async (value) => {
    await backend.updateProject(project.id, { notes: value })
    invalidate(keys.projects)
  })
  return (
    <Section title="Overview">
      <Editor
        key={project.id}
        content={initial}
        label="Notes"
        placeholder="Anything worth remembering about this project…"
        className="notes"
        tasks
        onChange={(value) => setNotes(value.html)}
      />
      <p className="save-state muted" aria-live="polite">
        {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : state === 'error' ? 'Not saved. Check your connection.' : ' '}
      </p>
    </Section>
  )
}

/** The project's notes (the Notes screen's, in this project), as a small masonry grid. */
function StickyNotesSection({ project }: { project: Project }) {
  const backend = useBackend()
  const actions = useNoteActions()
  const { data: notes } = useQuery(keys.projectNotes(project.id), () => backend.listNotes({ projectId: project.id }))
  const [editing, setEditing] = useState<{ note: Note | null } | null>(null)
  const sorted = [...(notes ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned))
  return (
    <Section title="Notes" className="project-section--notes">
      {notes && notes.length > 0 && <NotesGrid notes={sorted} onOpen={(note) => setEditing({ note })} onPin={(note) => void actions.setPinned(note, !note.pinned)} minWidth={190} />}
      <div className="project-notes__add">
        <IconButton icon={PlusIcon} label="Add a note to this project" variant="round" onClick={() => setEditing({ note: null })} />
        {notes?.length === 0 && <span className="muted">Quick notes for this project: lists, ideas, links.</span>}
      </div>
      {editing && (
        <NoteEditor key={editing.note?.id ?? 'new'} note={editing.note} preset={{ projectId: project.id, tag: project.tag }} onClose={() => setEditing(null)} />
      )}
    </Section>
  )
}

function EmailsSection({ project, threadId }: { project: Project; threadId?: string }) {
  const backend = useBackend()
  const navigate = useNavigate()
  const mobile = useIsMobile()
  const query = { box: 'inbox' as const, projectId: project.id }
  const { data: threads } = useQuery(`${keys.threads}${JSON.stringify(query)}`, () => backend.listThreads(query))
  const selected = threadId ?? (mobile ? undefined : threads?.[0]?.id)

  return (
    <Section title="Emails" className="project-section--emails">
      {threads?.length === 0 ? (
        <EmptyState title="No mail in this project yet" icon={MailIcon}>
          Open a conversation in your inbox and use “Add to project”.
        </EmptyState>
      ) : (
        <div className="mail-box">
          <div className="mail-box__list">
            {threads ? (
              <ThreadList threads={threads} variant="compact" selectedId={selected} onOpen={(t) => navigate(`/projects/${project.id}/mail/${t.id}`, { replace: !mobile })} />
            ) : (
              <Loading />
            )}
          </div>
          {!mobile && (
            <div className="mail-box__thread">
              {selected ? <ThreadView threadId={selected} embedded markRead={!!threadId} onGone={() => navigate(`/projects/${project.id}`, { replace: true })} /> : null}
            </div>
          )}
        </div>
      )}
    </Section>
  )
}
