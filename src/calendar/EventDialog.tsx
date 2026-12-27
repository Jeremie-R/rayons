import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { ClockIcon, CloseIcon, ContactsIcon, EditIcon, FolderIcon, LinkIcon, LocationIcon, MailIcon, NotesIcon, TrashIcon } from '../components/icons'
import { DateField, Select, TimeField } from '../components/fields'
import { useConfirm, useFeedback } from '../components/overlays'
import { Dialog } from '../components/overlays'
import { LinkChip, LinkedText } from '../components/LinkedText'
import { ColourSwatches } from '../components/pickers'
import { Button, IconButton, tooltip } from '../components/ui'
import { invalidate, keys, useBackend, useQuery } from '../data/store'
import { addDays, dateKey, parseDate, toLocalIso } from '../lib/dates'
import { useIsMobile } from '../lib/hooks'
import { htmlToText } from '../lib/html'
import { descriptionText, isUrl, openExternal, splitLinks } from '../lib/links'
import { planJoin, planRetag, question } from '../lib/linking'
import { projectTag } from '../lib/tags'
import { ART_LABELS, ART_THEMES, ArtFor, artFor, EventArt } from './EventArt'
import { useShortcut } from '../lib/shortcuts'
import type { CalendarEvent, EventDraft, Tag } from '../lib/types'
import { errorText } from '../mail/actions'

/** What the editor shows. `anchor` is the event or slot it opens next to (desktop). */
export type EventEditing = ({ mode: 'create'; draft: EventDraft } | { mode: 'edit'; event: CalendarEvent }) & { anchor?: DOMRect | null }

const pad = (n: number) => String(n).padStart(2, '0')
const timeOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`

/** A new one-hour event starting at `at`, or a whole-day one. */
export function newDraft(
  at: Date,
  options: { allDay?: boolean; projectId?: string | null; tag?: Tag; threadId?: string | null; title?: string; description?: string; end?: Date } = {},
): EventDraft {
  const start = new Date(at)
  const common = {
    title: options.title ?? '',
    location: '',
    description: options.description ?? '',
    tag: options.tag ?? null,
    projectId: options.projectId ?? null,
    threadId: options.threadId ?? null,
  }
  if (options.allDay) return { ...common, start: dateKey(start), end: dateKey(addDays(start, 1)), allDay: true }
  // An hour, unless a range was dragged out on the calendar.
  const end = options.end && options.end > start ? options.end : new Date(start.getTime() + 60 * 60_000)
  return { ...common, start: toLocalIso(start), end: toLocalIso(end), allDay: false }
}

interface Form {
  title: string
  allDay: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  location: string
  description: string
  tag: Tag
  projectId: string | null
  threadId: string | null
  calendarId: string
  art: string | null
}

function toForm(event: EventDraft & { calendarId?: string }): Form {
  const start = parseDate(event.start)
  const end = parseDate(event.end)
  // All-day ends are exclusive in Google; the form shows the last day.
  const lastDay = event.allDay ? addDays(end, -1) : end
  return {
    title: event.title,
    allDay: event.allDay,
    startDate: dateKey(start),
    startTime: event.allDay ? '09:00' : timeOf(start),
    endDate: dateKey(lastDay < start ? start : lastDay),
    endTime: event.allDay ? '10:00' : timeOf(end),
    location: event.location,
    description: event.description,
    tag: event.tag,
    projectId: event.projectId,
    threadId: event.threadId ?? null,
    calendarId: event.calendarId ?? '',
    art: event.art ?? null,
  }
}

/** A new start time keeps the event's length (the end moves too, to the next day if needed). */
function moveStart(form: Form, startTime: string): Form {
  const start = parseDate(`${form.startDate}T${form.startTime}:00`)
  const end = parseDate(`${form.endDate}T${form.endTime}:00`)
  const length = Math.max(end.getTime() - start.getTime(), 15 * 60_000)
  const nextStart = parseDate(`${form.startDate}T${startTime}:00`)
  const nextEnd = new Date(nextStart.getTime() + length)
  return { ...form, startTime, endDate: dateKey(nextEnd), endTime: timeOf(nextEnd) }
}

function fromForm(form: Form): EventDraft | string {
  if (!form.title.trim()) return 'Give the event a title.'
  const common = {
    title: form.title.trim(),
    location: form.location.trim(),
    description: form.description,
    tag: form.tag,
    projectId: form.projectId,
    threadId: form.threadId,
    art: form.art,
    ...(form.calendarId ? { calendarId: form.calendarId } : {}),
  }
  if (form.allDay) {
    if (form.endDate < form.startDate) return 'The event ends before it starts.'
    return { ...common, allDay: true, start: form.startDate, end: dateKey(addDays(parseDate(form.endDate), 1)) }
  }
  const start = parseDate(`${form.startDate}T${form.startTime}:00`)
  const end = parseDate(`${form.endDate}T${form.endTime}:00`)
  if (end <= start) return 'The event ends before it starts.'
  return { ...common, allDay: false, start: toLocalIso(start), end: toLocalIso(end) }
}

/**
 * The event editor. Desktop: a popover next to what was clicked, two columns, the rest of the
 * screen still visible and usable. Phone: a bottom sheet.
 */
export function EventDialog({ editing, onClose, onDirtyChange }: { editing: EventEditing | null; onClose: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  if (!editing) return null
  const key = editing.mode === 'edit' ? editing.event.id : `new:${editing.draft.start}`
  return <EventPanel key={key} editing={editing} onClose={onClose} onDirtyChange={onDirtyChange} />
}

/** An existing event opens to read (view); Edit switches to the form. A new one opens in the form. */
function EventPanel({ editing, onClose, onDirtyChange }: { editing: EventEditing; onClose: () => void; onDirtyChange?: (dirty: boolean) => void }) {
  const mobile = useIsMobile()
  const [viewing, setViewing] = useState(editing.mode === 'edit')
  // The event as last saved here (a colour picked while reading it), for the form to start from.
  const [current, setCurrent] = useState(editing.mode === 'edit' ? editing.event : null)
  const title = editing.mode === 'edit' ? (viewing ? 'Event' : 'Edit event') : 'New event'
  const body = (wide: boolean, setDirty?: (dirty: boolean) => void) =>
    viewing && current ? (
      <EventView event={current} onChanged={setCurrent} onEdit={() => setViewing(false)} onClose={onClose} />
    ) : (
      <EventForm
        editing={current ? { mode: 'edit', event: current, anchor: editing.anchor } : editing}
        onClose={onClose}
        wide={wide}
        onDirtyChange={(dirty) => {
          setDirty?.(dirty)
          onDirtyChange?.(dirty)
        }}
      />
    )
  if (mobile) {
    return (
      <Dialog open onClose={onClose} title={title}>
        {body(false)}
      </Dialog>
    )
  }
  return (
    <EventPopover anchor={editing.anchor ?? null} title={title} width={viewing ? 400 : POPOVER_WIDTH} onClose={onClose}>
      {(setDirty) => body(true, setDirty)}
    </EventPopover>
  )
}

const mapsLink = (place: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`

function whenText(event: CalendarEvent) {
  const start = parseDate(event.start)
  const end = parseDate(event.end)
  const day = (date: Date) => date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
  if (event.allDay) {
    const last = addDays(end, -1)
    return last.getTime() > start.getTime() ? `${day(start)} – ${day(last)}` : day(start)
  }
  const sameDay = dateKey(start) === dateKey(end)
  return sameDay ? `${day(start)} · ${timeOf(start)} – ${timeOf(end)}` : `${day(start)} ${timeOf(start)} – ${day(end)} ${timeOf(end)}`
}

/** Reading an event: what, when, where (opens Google Maps), notes, its tag, project and mail. */
function EventView({ event, onChanged, onEdit, onClose }: { event: CalendarEvent; onChanged: (event: CalendarEvent) => void; onEdit: () => void; onClose: () => void }) {
  const backend = useBackend()
  const notify = useFeedback()
  const askFirst = useConfirm()
  const { data: projects } = useQuery(keys.projects, () => backend.listProjects())
  const { data: thread } = useQuery(event.threadId ? keys.thread(event.threadId) : null, () => backend.getThread(event.threadId!))
  const project = projects?.find((p) => p.id === event.projectId)

  // A colour applies at once, without going through Edit. In a project it's the project's
  // colour, so changing it changes the project's (asking first when that reaches further).
  const recolour = async (tag: Tag) => {
    const before = event
    const plan = project ? planRetag(project, event.tag, tag) : { kind: 'plain' as const }
    if (project && plan.kind !== 'plain' && plan.ask && !(await askFirst(question(plan, project, 'This event', event.tag)))) return
    onChanged({ ...event, tag })
    try {
      // A birthday is coloured as a series; what comes back is its first year, so keep this one.
      if (event.birthday) await backend.updateEvent(event.birthday.seriesId, { tag })
      else onChanged(await backend.updateEvent(event.id, { tag }))
      if (project && plan.kind === 'project') {
        await backend.setProjectTag(project.id, tag)
        invalidate(keys.threads, 'thread:')
      }
      invalidate(keys.events, keys.projects)
    } catch (error) {
      onChanged(before)
      notify(errorText(error), { tone: 'error' })
    }
  }

  const remove = async () => {
    if (event.birthday) {
      const ok = await askFirst({
        title: `Remove “${event.title}”?`,
        body: `It goes from your calendar for every year, in Google Calendar too.${event.birthday.contactLink ? ' The contact keeps the date in Google Contacts.' : ''}`,
        confirm: 'Remove every year',
      })
      if (!ok) return
    } else if (!confirm(`Delete "${event.title}"? It will be removed from Google Calendar too.`)) return
    try {
      await backend.deleteEvent(event.birthday?.seriesId ?? event.id)
      invalidate(keys.events, keys.projects)
      notify('Event deleted')
      onClose()
    } catch (error) {
      notify(errorText(error), { tone: 'error' })
    }
  }

  return (
    <div
      className="event-view"
      onKeyDown={(e) => {
        if (e.key === 'e' && !event.birthday && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault()
          onEdit()
        }
      }}
    >
      <EventArt event={event} />
      <h3 className="event-view__title">{event.title || '(no title)'}</h3>
      <p className="event-view__row">
        <ClockIcon size={16} />
        <span>{whenText(event)}</span>
      </p>
      {event.location &&
        (isUrl(event.location) ? (
          // A meeting link or web page as the place: open it, not a map search for it.
          <p className="event-view__row">
            <LinkIcon size={16} />
            <LinkChip url={splitLinks(event.location.trim()).find((piece) => typeof piece !== 'string')?.url ?? event.location.trim()} />
          </p>
        ) : (
          <p className="event-view__row">
            <LocationIcon size={16} />
            {placeLinks(event.location).length > 0 ? (
              // Words and links mixed ("Room 3, https://meet…"): the words as they are, the links as chips.
              <LinkedText text={event.location} />
            ) : (
              <a href={mapsLink(event.location)} target="_blank" rel="noopener noreferrer" onClick={(e) => (e.preventDefault(), openExternal(mapsLink(event.location)))} {...tooltip('Open in Google Maps')}>
                {event.location}
              </a>
            )}
          </p>
        ))}
      {placeLinks(event.location).length === 0 && looksLikePlace(event.location) && <MapPreview place={event.location} />}
      {event.description && (
        <div className="event-view__row event-view__notes">
          <NotesIcon size={16} />
          <LinkedText text={descriptionText(event.description)} />
        </div>
      )}
      {(project || event.threadId) && (
        <div className="event-view__links">
          {project && (
            <Link to={`/projects/${project.id}`} className="event-view__chip" onClick={onClose}>
              <FolderIcon size={14} />
              {project.name}
            </Link>
          )}
          {event.threadId && (
            <Link to={`/inbox/${event.threadId}`} className="event-view__chip" onClick={onClose}>
              <MailIcon size={14} />
              {thread?.subject ?? 'Mail'}
            </Link>
          )}
        </div>
      )}
      <ColourSwatches value={event.tag} onChange={(tag) => void recolour(tag)} />
      {event.birthday && <p className="muted note">{event.birthday.contactLink ? 'Every year, from Google Contacts. Change the name or date there.' : 'Every year. Change the name or date in Google Calendar.'}</p>}
      <div className="form__actions">
        {event.canEdit && <IconButton icon={TrashIcon} label="Delete event" size={16} onClick={remove} />}
        {event.link && (
          <a className="button button--ghost button--sm" href={event.link} target="_blank" rel="noopener noreferrer">
            <LinkIcon size={16} />
            Google Calendar
          </a>
        )}
        <span className="form__spacer" />
        {!event.birthday && (
          <Button variant="accent" icon={EditIcon} shortcut="e" onClick={onEdit}>
            Edit
          </Button>
        )}
        {event.birthday?.contactLink && (
          <a className="button button--ghost button--sm" href={event.birthday.contactLink} target="_blank" rel="noopener noreferrer">
            <ContactsIcon size={16} />
            Contact
          </a>
        )}
      </div>
    </div>
  )
}

const POPOVER_WIDTH = 680
const GAP = 12
const EDGE = 12

function EventPopover({ anchor, title, width: wanted, onClose, children }: { anchor: DOMRect | null; title: string; width: number; onClose: () => void; children: (setDirty: (dirty: boolean) => void) => ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  const dirty = useRef(false)
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const place = () => {
      const el = panel.current
      if (!el) return
      const width = Math.min(wanted, window.innerWidth - EDGE * 2)
      const height = el.offsetHeight
      let left: number
      let top: number
      if (anchor) {
        // Beside the event: right if it fits, else left, else over it.
        if (anchor.right + GAP + width <= window.innerWidth - EDGE) left = anchor.right + GAP
        else if (anchor.left - GAP - width >= EDGE) left = anchor.left - GAP - width
        else left = (window.innerWidth - width) / 2
        top = anchor.top
      } else {
        left = (window.innerWidth - width) / 2
        top = window.innerHeight * 0.12
      }
      top = Math.max(EDGE, Math.min(top, window.innerHeight - height - EDGE))
      setPosition({ left: Math.round(left), top: Math.round(top) })
    }
    place()
    const observer = new ResizeObserver(place)
    if (panel.current) observer.observe(panel.current)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [anchor, wanted])

  useEffect(() => {
    // Straight into the title (a new event) or the first field.
    panel.current?.querySelector<HTMLElement>('.event-form input:not([type="checkbox"]), .event-view .button--accent, .event-form button')?.focus({ preventScroll: true })
    // A click elsewhere closes it, unless something was typed (then Cancel or Save).
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Element
      if (panel.current?.contains(target) || target.closest?.('.menu, .tooltip, dialog')) return
      if (!dirty.current) onClose()
      else panel.current?.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }], 220)
    }
    document.addEventListener('pointerdown', onPointer, true)
    return () => document.removeEventListener('pointerdown', onPointer, true)
  }, [onClose])

  useShortcut('Escape', onClose)

  return createPortal(
    <div
      ref={panel}
      className="event-popover"
      role="dialog"
      aria-label={title}
      data-blocks-shortcuts=""
      style={{ left: position?.left ?? -9999, top: position?.top ?? -9999, width: Math.min(wanted, window.innerWidth - EDGE * 2) }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <header className="event-popover__header">
        <h2 className="visually-hidden">{title}</h2>
        <IconButton icon={CloseIcon} label="Close" shortcut="Escape" size={20} onClick={onClose} />
      </header>
      {children((value) => (dirty.current = value))}
    </div>,
    document.body,
  )
}

function EventForm({ editing, onClose, wide, onDirtyChange }: { editing: EventEditing; onClose: () => void; wide?: boolean; onDirtyChange?: (dirty: boolean) => void }) {
  const backend = useBackend()
  const notify = useFeedback()
  const askFirst = useConfirm()
  const original = editing.mode === 'edit' ? editing.event : null
  const [initial] = useState<Form>(() => toForm(editing.mode === 'edit' ? editing.event : editing.draft))
  const [form, setForm] = useState<Form>(initial)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { data: projects } = useQuery(keys.projects, () => backend.listProjects())
  const { data: calendars } = useQuery(keys.calendars, () => backend.listCalendars())
  const { data: thread } = useQuery(form.threadId ? keys.thread(form.threadId) : null, () => backend.getThread(form.threadId!))
  const readOnly = original ? !original.canEdit : false
  const set = <K extends keyof Form>(name: K, value: Form[K]) => setForm((f) => ({ ...f, [name]: value }))

  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange])

  const refresh = () => invalidate(keys.events, keys.projects)

  const save = async () => {
    const draft = fromForm(form)
    if (typeof draft === 'string') {
      setProblem(draft)
      return
    }
    // Everything in a project shares its tag (lib/linking): joining one takes its tag, or gives
    // it this one; re-tagging an event in one re-tags the project.
    const inProject = projects?.find((p) => p.id === form.projectId) ?? null
    let projectTag: { id: string; tag: Tag } | null = null
    if (inProject) {
      const joining = form.projectId !== (original?.projectId ?? null)
      const plan = joining ? planJoin(inProject, form.tag) : planRetag(inProject, initial.tag, form.tag)
      const ownTag = joining ? form.tag : initial.tag
      if (plan.kind !== 'plain' && plan.ask && !(await askFirst(question(plan, inProject, 'This event', ownTag)))) return
      if (plan.kind === 'item') draft.tag = plan.tag
      if (plan.kind === 'project') projectTag = { id: inProject.id, tag: plan.tag }
    }
    setBusy(true)
    try {
      if (original) {
        const { calendarId: _, tag, ...rest } = draft
        // Only send a colour that changed: one picked in Google that Rayons doesn't show (grey) stays.
        const colour = tag === initial.tag ? {} : { tag }
        await backend.updateEvent(original.id, readOnly ? { projectId: draft.projectId, threadId: draft.threadId, art: draft.art, ...colour } : { ...rest, ...colour })
      } else {
        await backend.createEvent(draft)
      }
      if (projectTag) {
        await backend.setProjectTag(projectTag.id, projectTag.tag)
        invalidate(keys.threads, 'thread:')
      }
      refresh()
      notify(original ? 'Event saved' : 'Event added')
      onDirtyChange?.(false)
      onClose()
    } catch (error) {
      setProblem(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!original || !confirm(`Delete "${original.title}"? It will be removed from Google Calendar too.`)) return
    setBusy(true)
    try {
      await backend.deleteEvent(original.id)
      refresh()
      notify('Event deleted')
      onDirtyChange?.(false)
      onClose()
    } catch (error) {
      setProblem(errorText(error))
      setBusy(false)
    }
  }

  const project = projects?.find((p) => p.id === form.projectId)
  const projectOptions = (projects ?? []).filter((p) => p.status === 'active' || p.id === form.projectId)
  const writableCalendars = (calendars ?? []).filter((c) => c.canEdit)

  const main = (
    <div className="event-form__main">
      <label className="field">
        <span className="field__label visually-hidden">Title</span>
        <input className="field__input field__input--title" value={form.title} onChange={(e) => set('title', e.target.value)} readOnly={readOnly} placeholder="Add a title" autoFocus />
      </label>

      <div className="event-form__when">
        <div className="field-row">
          <div className="field">
            <span className="field__label">Starts</span>
            <DateField
              label="Start date"
              value={form.startDate}
              disabled={readOnly}
              onChange={(startDate) =>
                // Keep the same length when the start moves.
                setForm((f) => {
                  const shift = parseDate(startDate).getTime() - parseDate(f.startDate).getTime()
                  return { ...f, startDate, endDate: dateKey(new Date(parseDate(f.endDate).getTime() + shift)) }
                })
              }
            />
          </div>
          {!form.allDay && (
            <div className="field field--time">
              <span className="field__label visually-hidden">Start time</span>
              <TimeField label="Start time" value={form.startTime} disabled={readOnly} onChange={(startTime) => setForm((f) => moveStart(f, startTime))} />
            </div>
          )}
        </div>
        <div className="field-row">
          <div className="field">
            <span className="field__label">Ends</span>
            <DateField label="End date" value={form.endDate} min={form.startDate} disabled={readOnly} onChange={(endDate) => set('endDate', endDate)} />
          </div>
          {!form.allDay && (
            <div className="field field--time">
              <span className="field__label visually-hidden">End time</span>
              <TimeField
                label="End time"
                value={form.endTime}
                after={form.endDate === form.startDate ? form.startTime : undefined}
                disabled={readOnly}
                onChange={(endTime) => set('endTime', endTime)}
              />
            </div>
          )}
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={form.allDay} onChange={(e) => set('allDay', e.target.checked)} disabled={readOnly} />
          All day
        </label>
      </div>

      <label className="field">
        <span className="field__label">Where</span>
        <input className="field__input" value={form.location} onChange={(e) => set('location', e.target.value)} readOnly={readOnly} placeholder="Address or place" />
      </label>

      <label className="field">
        <span className="field__label">Notes</span>
        <textarea className="field__input field__textarea" rows={wide ? 4 : 3} value={form.description} onChange={(e) => set('description', e.target.value)} readOnly={readOnly} />
      </label>
    </div>
  )

  const autoArt = artFor({ title: form.title, art: null })
  const side = (
    <div className="event-form__side">
      <div className="field">
        <span className="field__label">Picture</span>
        {artFor({ title: form.title, art: form.art }) ? <EventArt event={{ title: form.title, art: form.art }} /> : <div className="event-art event-art--empty" />}
        <Select
          label="Picture"
          value={form.art ?? ''}
          onChange={(art) => set('art', art || null)}
          options={[
            { value: '', label: autoArt ? `From the title: ${ART_LABELS[autoArt].toLowerCase()}` : 'From the title (none found)', icon: autoArt ? <ArtFor theme={autoArt} compact /> : undefined },
            { value: 'none', label: 'No picture' },
            ...ART_THEMES.map((theme) => ({ value: theme, label: ART_LABELS[theme], icon: <ArtFor theme={theme} compact />, group: 'Choose one' })),
          ]}
        />
      </div>

      {project && (
        <Link to={`/projects/${project.id}`} className="project-card" data-tag={projectTag(project) ?? 'none'} onClick={onClose}>
          <FolderIcon size={20} />
          <span className="project-card__text">
            <span className="medium">{project.name}</span>
            {project.notes && <span className="project-card__notes muted">{htmlToText(project.notes)}</span>}
          </span>
        </Link>
      )}

      <div className="field">
        <span className="field__label">Colour</span>
        <ColourSwatches value={form.tag} onChange={(tag) => set('tag', tag)} />
      </div>

      <div className="field">
        <span className="field__label">Project</span>
        <Select
          label="Project"
          value={form.projectId ?? ''}
          onChange={(projectId) => {
            // A tagged project's tag (and colour) comes with it, so you see it before saving.
            const chosen = projects?.find((p) => p.id === projectId)
            setForm((f) => ({ ...f, projectId: projectId || null, ...(chosen?.tag ? { tag: chosen.tag } : {}) }))
          }}
          options={[
            { value: '', label: 'No project' },
            ...projectOptions.map((p) => ({ value: p.id, label: p.name, hint: p.status === 'archived' ? 'Archived' : undefined, icon: <FolderIcon size={16} /> })),
          ]}
        />
      </div>

      {form.threadId && (
        <div className="field">
          <span className="field__label">From mail</span>
          <span className="linked-mail">
            <Link to={`/inbox/${form.threadId}`} className="linked-mail__link" onClick={onClose}>
              <MailIcon size={16} />
              <span className="linked-mail__subject">{thread?.subject ?? 'Conversation'}</span>
            </Link>
            <IconButton icon={CloseIcon} label="Unlink from this mail" size={16} onClick={() => set('threadId', null)} />
          </span>
        </div>
      )}

      {!original && writableCalendars.length > 1 && (
        <div className="field">
          <span className="field__label">Calendar</span>
          <Select
            label="Calendar"
            value={form.calendarId || writableCalendars.find((c) => c.primary)?.id || ''}
            onChange={(calendarId) => set('calendarId', calendarId)}
            options={writableCalendars.map((c) => ({ value: c.id, label: c.name, icon: <span className="calendar-swatch" style={{ background: c.color }} /> }))}
          />
        </div>
      )}

      {readOnly && <p className="muted note">You were invited to this event, so only its colour, project and mail link can change here.</p>}
    </div>
  )

  return (
    <form
      className={`form event-form ${wide ? 'event-form--wide' : ''}`}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <div className="event-form__columns">
        {main}
        {side}
      </div>
      {problem && (
        <p className="form__problem" role="alert">
          {problem}
        </p>
      )}
      <div className="form__actions">
        {original && !readOnly && (
          <Button variant="danger" icon={TrashIcon} onClick={remove} disabled={busy}>
            Delete
          </Button>
        )}
        {original?.link && (
          <a className="button button--ghost button--sm" href={original.link} target="_blank" rel="noopener noreferrer">
            <LinkIcon size={16} />
            Google Calendar
          </a>
        )}
        <span className="form__spacer" />
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="accent" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  )
}

/** Links written into a place ("Room 3 https://meet.google.com/…"): shown as chips beside it. */
const placeLinks = (location: string) => splitLinks(location).flatMap((piece) => (typeof piece === 'string' ? [] : [piece.url]))
/** "Rosengatan 12", "Café Saturnus, Malmö": worth a map. "Home", a meeting link: not. */
const looksLikePlace = (location: string) => {
  const text = location.trim()
  if (text.length < 6 || /^https?:\/\//i.test(text) || /\b(zoom|meet\.google|teams|online|phone|call)\b/i.test(text)) return false
  return /\d/.test(text) || text.includes(',') || text.split(/\s+/).length >= 2
}

/** A small map of the place, from Google Maps' embeddable page (no key needed). */
function MapPreview({ place }: { place: string }) {
  return (
    <iframe
      className="event-map"
      title={`Map of ${place}`}
      src={`https://maps.google.com/maps?q=${encodeURIComponent(place)}&z=15&output=embed`}
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
    />
  )
}
