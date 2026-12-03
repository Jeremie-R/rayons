import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { HomeHero } from '../components/HomeHero'
import { FolderIcon, NextIcon } from '../components/icons'
import { Illustration } from '../components/Illustration'
import { Avatar, TagDot } from '../components/ui'
import { keys, updateCached, useBackend, useQuery } from '../data/store'
import { addDays, formatTime, formatWeekday, isSameDay, parseDate, startOfDay } from '../lib/dates'
import { useIsMobile } from '../lib/hooks'
import { withShortLinks } from '../lib/links'
import { usePullToRefresh } from '../lib/usePullToRefresh'
import type { CalendarEvent, Note, ThreadQuery } from '../lib/types'
import { NoteEditor } from '../notes/NoteEditor'
import { NotesGrid } from '../notes/NotesGrid'
import { useNoteActions } from '../notes/useNotes'
import { TopOfMind } from './Brief'

// Home: light and open. A hero, the greeting, "top of mind" as plain text (written on this
// device, when it can), then what's coming up, what's unread, recent projects and pinned notes,
// each opening its own screen. It reads the same lists those screens do. Pull down to refresh.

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

/** Replaces one cached list (exactly this key, not the ones it prefixes). */
const replace = <T,>(key: string, data: T) => updateCached<unknown>(key, (old, at) => (at === key ? data : old))

export function HomeScreen() {
  const backend = useBackend()
  const mobile = useIsMobile()
  const actions = useNoteActions()
  const now = new Date()
  const today = startOfDay(now)
  const account = backend.account
  const name = account.name || account.email

  const eventsKey = `${keys.events}home:${today.toISOString()}`
  const threadsKey = `${keys.threads}${JSON.stringify(INBOX)}`
  const notesKey = `${keys.notes}all`
  const loadEvents = () => backend.listEvents(today.toISOString(), addDays(today, 8).toISOString())
  const { data: events } = useQuery(eventsKey, loadEvents)
  const { data: threads } = useQuery(threadsKey, () => backend.listThreads(INBOX))
  const { data: projects } = useQuery(keys.projects, () => backend.listProjects())
  const { data: notes } = useQuery(notesKey, () => backend.listNotes())
  const [editing, setEditing] = useState<Note | null>(null)

  const pull = usePullToRefresh<HTMLDivElement>(async () => {
    const [nextEvents, nextThreads, nextProjects, nextNotes] = await Promise.all([loadEvents(), backend.listThreads(INBOX), backend.listProjects(), backend.listNotes()])
    replace(eventsKey, nextEvents)
    replace(threadsKey, nextThreads)
    replace(keys.projects, nextProjects)
    replace(notesKey, nextNotes)
  })

  /** The next seven days, without hidden calendars and what's over. */
  const week = useMemo(() => {
    const hidden = hiddenCalendars()
    return (events ?? [])
      .filter((event) => !hidden.includes(event.calendarId) && parseDate(event.end) > now)
      .sort((a, b) => parseDate(a.start).getTime() - parseDate(b.start).getTime())
  }, [events])
  const upcoming = week.slice(0, 5)
  const unread = (threads ?? []).filter((thread) => thread.unread)
  const kept = (threads ?? []).filter((thread) => !thread.unread)
  const recent = (projects ?? []).filter((project) => project.status === 'active').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6)
  const pinned = (notes ?? []).filter((note) => note.pinned)

  return (
    <div className="page home" ref={pull.ref}>
      {(pull.shown > 0 || pull.refreshing) && (
        <div className={`pull-refresh ${pull.refreshing ? 'is-refreshing' : ''}`} style={{ height: pull.shown }} role="status" aria-live="polite">
          <span className="pull-refresh__spinner" style={{ transform: pull.refreshing ? undefined : `rotate(${pull.progress * 270}deg)`, opacity: Math.max(0.3, pull.progress) }} />
          <span className="pull-refresh__label">{pull.refreshing ? 'Refreshing…' : pull.ready ? 'Release to refresh' : 'Pull to refresh'}</span>
        </div>
      )}

      <header className="home__hero">
        <HomeHero className="home__art" />
        <div className="home__hello">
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
      </header>

      <div className="home__content">
        <div className="home__main">
          <TopOfMind name={name} me={account.email} unread={unread} kept={kept} events={week} projects={recent} pinned={pinned} ready={!!threads && !!events && !!notes && !!projects} />

          <section className="home-section" aria-labelledby="home-events">
            <SectionHeading id="home-events" title="Coming up" to="/calendar" label="Calendar" />
            {!events ? (
              <p className="home-section__quiet">Loading…</p>
            ) : upcoming.length === 0 ? (
              <p className="home-section__quiet">Nothing planned this week.</p>
            ) : (
              <ul className="home-list" role="list">
                {upcoming.map((event) => (
                  <li key={event.id}>
                    <Link to={`/calendar?view=day&date=${parseDate(event.start).toISOString().slice(0, 10)}`} className="home-row" data-tag={event.tag ?? 'none'}>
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

          {threads && unread.length === 0 ? (
            <Link to="/inbox" className="home-all-read">
              <Illustration kind="clear" className="home-all-read__art" />
              <span>
                <span className="home-all-read__title">All read</span>
                <span className="home-section__quiet">{kept.length ? `${kept.length} kept in your inbox` : 'Your inbox is clear'}</span>
              </span>
            </Link>
          ) : (
            <section className="home-section" aria-labelledby="home-mail">
              <SectionHeading id="home-mail" title={unread.length ? `Unread · ${unread.length}` : 'Unread'} to="/inbox" label="Inbox" />
              {!threads ? (
                <p className="home-section__quiet">Loading…</p>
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
          )}
        </div>

        <div className="home__side">
          {recent.length > 0 && (
            <section className="home-section" aria-labelledby="home-projects">
              <SectionHeading id="home-projects" title="Projects" to="/projects" label="All" />
              <ul className="home-projects" role="list">
                {recent.map((project) => (
                  <li key={project.id}>
                    <Link to={`/projects/${project.id}`} className="home-project" data-tag={project.tag ?? project.tags[0] ?? 'none'}>
                      <FolderIcon size={16} />
                      <span className="home-project__name">{project.name}</span>
                      {project.unreadCount > 0 && <span className="home-project__count">{project.unreadCount}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {pinned.length > 0 && (
            <section className="home-section" aria-labelledby="home-notes">
              <SectionHeading id="home-notes" title="Pinned notes" to="/notes" label="Notes" />
              <NotesGrid notes={pinned} projects={projects} onOpen={setEditing} onPin={(note) => void actions.setPinned(note, false)} minWidth={160} />
            </section>
          )}
        </div>
      </div>

      {editing && <NoteEditor key={editing.id} note={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function SectionHeading({ id, title, to, label }: { id: string; title: string; to: string; label: string }) {
  return (
    <div className="home-section__heading">
      <h2 id={id}>{title}</h2>
      <Link to={to} className="home-section__more">
        {label}
        <NextIcon size={14} />
      </Link>
    </div>
  )
}
