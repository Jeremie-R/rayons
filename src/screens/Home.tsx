import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { FolderIcon, NextIcon } from '../components/icons'
import { Illustration } from '../components/Illustration'
import { Avatar, TagDot } from '../components/ui'
import { keys, useBackend, useQuery } from '../data/store'
import { addDays, formatTime, formatWeekday, isSameDay, parseDate, startOfDay } from '../lib/dates'
import { useIsMobile } from '../lib/hooks'
import { withShortLinks } from '../lib/links'
import type { CalendarEvent, Note, ThreadQuery } from '../lib/types'
import { NoteEditor } from '../notes/NoteEditor'
import { NotesGrid } from '../notes/NotesGrid'
import { useNoteActions } from '../notes/useNotes'
import { BriefCard } from './Brief'

// Home: what's next, what's unread, what you're working on, and the notes you pinned. Each
// part opens the screen it comes from. It reads the same lists those screens do, so going
// there after is instant.

const INBOX: ThreadQuery = { box: 'inbox', tag: 'all', search: '' }
const HIDDEN_CALENDARS_KEY = 'rayons:hidden-calendars'

const hiddenCalendars = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN_CALENDARS_KEY) ?? '[]')
  } catch {
    return []
  }
}

const greeting = (now: Date) => (now.getHours() < 5 ? 'Good evening' : now.getHours() < 12 ? 'Good morning' : now.getHours() < 18 ? 'Good afternoon' : 'Good evening')

/** "Now", "14:10", "Tomorrow 09:00", "Sat 19:00", "All day", "Tomorrow, all day". */
function when(event: CalendarEvent, now: Date) {
  const start = parseDate(event.start)
  const day = isSameDay(start, now) ? '' : isSameDay(start, addDays(now, 1)) ? 'Tomorrow' : formatWeekday(start)
  if (event.allDay) return day ? `${day}, all day` : 'All day'
  if (start <= now && parseDate(event.end) > now) return 'Now'
  return day ? `${day} ${formatTime(start)}` : formatTime(start)
}

export function HomeScreen() {
  const backend = useBackend()
  const mobile = useIsMobile()
  const actions = useNoteActions()
  const now = new Date()
  const today = startOfDay(now)
  const account = backend.account
  const name = account.name || account.email

  const { data: events } = useQuery(`${keys.events}home:${today.toISOString()}`, () => backend.listEvents(today.toISOString(), addDays(today, 8).toISOString()))
  const { data: threads } = useQuery(`${keys.threads}${JSON.stringify(INBOX)}`, () => backend.listThreads(INBOX))
  const { data: projects } = useQuery(keys.projects, () => backend.listProjects())
  const { data: notes } = useQuery(`${keys.notes}all`, () => backend.listNotes())
  const [editing, setEditing] = useState<Note | null>(null)

  const upcoming = useMemo(() => {
    const hidden = hiddenCalendars()
    return (events ?? [])
      .filter((event) => !hidden.includes(event.calendarId) && parseDate(event.end) > now)
      .sort((a, b) => Number(b.allDay && isSameDay(parseDate(b.start), now)) - Number(a.allDay && isSameDay(parseDate(a.start), now)) || parseDate(a.start).getTime() - parseDate(b.start).getTime())
      .slice(0, 5)
  }, [events])
  const unread = (threads ?? []).filter((thread) => thread.unread)
  const recent = (projects ?? []).filter((project) => project.status === 'active').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4)
  const pinned = (notes ?? []).filter((note) => note.pinned)

  // What the on-device brief reads: unread mail, the next two days, pinned notes. Plain text,
  // the same each time nothing changed (so the saved brief is reused).
  const briefText = useMemo(() => {
    if (!threads || !events || !notes) return ''
    const soon = (events ?? [])
      .filter((event) => parseDate(event.end) > now && parseDate(event.start) < addDays(today, 2))
      .sort((a, b) => parseDate(a.start).getTime() - parseDate(b.start).getTime())
      .slice(0, 8)
    const lines = [
      'Unread mail:',
      ...(unread.length ? unread.slice(0, 10).map((t) => `- From ${t.from.name || t.from.email}: ${t.subject}. ${t.snippet.slice(0, 160)}`) : ['- None.']),
      '',
      'Coming up today and tomorrow:',
      ...(soon.length ? soon.map((e) => `- ${when(e, now)}: ${e.title}${e.location ? ` (${withShortLinks(e.location)})` : ''}`) : ['- Nothing planned.']),
      '',
      'Pinned notes:',
      ...(pinned.length ? pinned.slice(0, 6).map((n) => `- ${n.title ? `${n.title}: ` : ''}${n.body.replace(/\s+/g, ' ').slice(0, 160)}`) : ['- None.']),
    ]
    return lines.join('\n')
  }, [threads, events, notes])
 // The same, as a few plain lines: when the model has too little to work with.
  const briefDigest = useMemo(() => {
    const lines: string[] = []
    if (unread.length) {
      const senders = [...new Set(unread.map((t) => t.from.name || t.from.email))].slice(0, 3).join(', ')
      lines.push(`${unread.length} unread, from ${senders}${unread.length > 3 ? ' and others' : ''}.`)
    }
    const next = upcoming[0]
    if (next) lines.push(`Next: ${next.title || '(no title)'}, ${when(next, now).toLowerCase()}.`)
    if (pinned.length) lines.push(`Pinned: ${pinned.slice(0, 3).map((n) => n.title || n.body.split('\n')[0]).join(', ')}.`)
    return lines
  }, [unread.length, upcoming, pinned.length])
  const briefContext = `Briefing for ${name.split(' ')[0]} on ${new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(now)}. Mention the most urgent things first.`

  return (
    <div className="page home">
      <header className="home__header">
        <div>
          <p className="home__date">{new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(now)}</p>
          <h1 className="home__greeting">
            {greeting(now)}, {name.split(' ')[0]}
          </h1>
        </div>
        {mobile && (
          <Link to="/you" className="home__you" aria-label="Settings">
            <Avatar person={account} self photo={account.picture} />
          </Link>
        )}
        {!mobile && <Illustration kind="sidebar" className="home__art" />}
      </header>

      <div className="home__grid">
        <BriefCard text={briefText} context={briefContext} digest={briefDigest} />
        <section className="home-card" aria-labelledby="home-events">
          <CardHeading id="home-events" title="Coming up" to="/calendar" label="Calendar" />
          {!events ? (
            <p className="muted home-card__empty">Loading…</p>
          ) : upcoming.length === 0 ? (
            <p className="muted home-card__empty">Nothing planned this week.</p>
          ) : (
            <ul className="home-list" role="list">
              {upcoming.map((event) => (
                <li key={event.id}>
                  <Link to={`/calendar?view=day&date=${parseDate(event.start).toISOString().slice(0, 10)}`} className="home-row home-row--event" data-tag={event.tag ?? 'none'}>
                    <span className="home-row__bar" aria-hidden="true" />
                    <span className="home-row__main">
                      <span className="home-row__title">{event.title || '(no title)'}</span>
                      {event.location && <span className="home-row__meta">{withShortLinks(event.location)}</span>}
                    </span>
                    <span className="home-row__when">{when(event, now)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="home-card" aria-labelledby="home-mail">
          <CardHeading id="home-mail" title={unread.length ? `Unread · ${unread.length}` : 'Unread'} to="/inbox" label="Inbox" />
          {!threads ? (
            <p className="muted home-card__empty">Loading…</p>
          ) : unread.length === 0 ? (
            <p className="muted home-card__empty">All read.</p>
          ) : (
            <ul className="home-list" role="list">
              {unread.slice(0, 5).map((thread) => (
                <li key={thread.id}>
                  <Link to={`/inbox/${thread.id}`} className="home-row">
                    <Avatar person={thread.from} />
                    <span className="home-row__main">
                      <span className="home-row__title">{thread.from.name || thread.from.email}</span>
                      <span className="home-row__meta">{thread.subject || '(no subject)'}</span>
                    </span>
                    {thread.tag && <TagDot tag={thread.tag} />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="home-card" aria-labelledby="home-projects">
          <CardHeading id="home-projects" title="Projects" to="/projects" label="Projects" />
          {!projects ? (
            <p className="muted home-card__empty">Loading…</p>
          ) : recent.length === 0 ? (
            <p className="muted home-card__empty">No projects yet.</p>
          ) : (
            <ul className="home-projects" role="list">
              {recent.map((project) => (
                <li key={project.id}>
                  <Link to={`/projects/${project.id}`} className="home-project" data-tag={project.tag ?? project.tags[0] ?? 'none'}>
                    <FolderIcon size={18} />
                    <span className="home-project__name">{project.name}</span>
                    {project.unreadCount > 0 && <span className="count-badge">{project.unreadCount} new</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="home-card home-card--notes" aria-labelledby="home-notes">
          <CardHeading id="home-notes" title="Pinned notes" to="/notes" label="Notes" />
          {!notes ? (
            <p className="muted home-card__empty">Loading…</p>
          ) : pinned.length === 0 ? (
            <p className="muted home-card__empty">Pin a note to keep it here.</p>
          ) : (
            <NotesGrid notes={pinned} projects={projects} onOpen={setEditing} onPin={(note) => void actions.setPinned(note, false)} minWidth={170} />
          )}
        </section>
      </div>

      {editing && <NoteEditor key={editing.id} note={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function CardHeading({ id, title, to, label }: { id: string; title: string; to: string; label: string }) {
  return (
    <div className="home-card__heading">
      <h2 id={id}>{title}</h2>
      <Link to={to} className="home-card__more">
        {label}
        <NextIcon size={14} />
      </Link>
    </div>
  )
}
