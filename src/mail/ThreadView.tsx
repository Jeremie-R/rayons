import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { EventDialog, newDraft, type EventEditing } from '../calendar/EventDialog'
import { AddEventIcon, AddToProjectIcon, ArchiveIcon, AttachmentIcon, BackIcon, CalendarIcon, DownIcon, FolderIcon, InboxIcon, LinkIcon, MailIcon, MoreIcon, PlusIcon, ReplyIcon, SpamIcon, TagIcon, TranslateIcon, TrashIcon, UnsubscribeIcon, UpIcon } from '../components/icons'
import { Menu, MenuItem, MenuSeparator, useFeedback } from '../components/overlays'
import { ProjectPicker, TagPicker } from '../components/pickers'
import { Avatar, ErrorNote, EventDot, IconButton, Loading, tooltip } from '../components/ui'
import { keys, useBackend, useQuery } from '../data/store'
import { formatDay, formatListDate, formatTime, parseDate } from '../lib/dates'
import { guessDate } from '../lib/guessDate'
import { useIsMobile } from '../lib/hooks'
import { useShortcut } from '../lib/shortcuts'
import { projectTag, tagLabel } from '../lib/tags'
import type { Attachment, CalendarEvent, Message, Thread } from '../lib/types'
import { errorText, useMailActions } from './actions'
import { replyAllRecipients, ReplyComposer } from './Composer'
import { participants } from '../lib/contacts'
import { LinkEventDialog } from './LinkEventDialog'
import { MessageBody, splitQuoted } from './MessageBody'
import { detectLanguage, languageName, targetLanguage } from '../lib/translate'

interface ThreadViewProps {
  threadId: string
  onBack?: () => void
  /** Inside a project page: smaller header, no "part of project" strip, no shortcuts. */
  embedded?: boolean
  /** Called after the thread leaves the current list (archived, trashed, spam). */
  onGone?: () => void
  /** Mark as read on open. Off when the thread was picked for you rather than opened. */
  markRead?: boolean
  /** The list beside it is hidden: arrows in the header to the conversation above or below. */
  nav?: { prev: (() => void) | null; next: (() => void) | null }
}

export function ThreadView({ threadId, onBack, embedded, onGone, markRead = true, nav }: ThreadViewProps) {
  const backend = useBackend()
  const { data: thread, error, reload } = useQuery(keys.thread(threadId), () => backend.getThread(threadId))

  if (error && !thread) return <ErrorNote error={error} onRetry={reload} />
  if (!thread || thread.id !== threadId) return <Loading label="Loading conversation" />
  return <LoadedThread key={thread.id} thread={thread} onBack={onBack} embedded={embedded} onGone={onGone} markRead={markRead} nav={nav} />
}

/** Conversations whose people were remembered during this visit. */
const remembered = new Set<string>()

const stripPrefixes = (subject: string) => subject.replace(/^((re|fwd?|sv|vs|aw|tr|antw)\s*:\s*)+/i, '').trim()

function LoadedThread({ thread, onBack, embedded, onGone, markRead, nav }: { thread: Thread } & Omit<ThreadViewProps, 'threadId'>) {
  const backend = useBackend()
  const actions = useMailActions()
  const mobile = useIsMobile()
  const [replying, setReplying] = useState<false | 'all' | 'sender'>(false)
  const [editing, setEditing] = useState<EventEditing | null>(null)
  const [linking, setLinking] = useState(false)
  const me = backend.account.email.toLowerCase()
  const article = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const { data: events } = useQuery(keys.threadEvents(thread.id), () => backend.listThreadEvents(thread.id))
  const [translating, setTranslating] = useState(false)
  // The language set under You (defaults to the browser's).
  const [target] = useState(targetLanguage)
  const [detected, setDetected] = useState<string | null>(null)

  // Newest first, as in the design. The newest message and any unread ones start open.
  const messages = [...thread.messages].reverse()
  const [expanded, setExpanded] = useState(() => new Set(messages.filter((_, i) => i === 0 || thread.unread).map((m) => m.id)))

  useEffect(() => {
    if (thread.unread && markRead) void actions.setRead(thread, true)
    // Only when a thread is opened, not when it changes afterwards.
  }, [thread.id])

  // Remember the people in conversations you open, for suggestions when you write.
  useEffect(() => {
    if (!markRead || thread.spam || remembered.has(thread.id)) return
    remembered.add(thread.id)
    const people = participants(thread, me)
    if (people.length) void backend.rememberContacts(people, 'seen').catch((error) => console.warn('Could not remember contacts', error))
  }, [thread.id])

  // Notice a foreign-language mail (only if Chrome's detector is already on this computer).
  useEffect(() => {
    let cancelled = false
    const latest = thread.messages[thread.messages.length - 1]
    if (latest) void detectLanguage(splitQuoted(latest.text)[0]).then((lang) => !cancelled && setDetected(lang)).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [thread.id])
  const foreign = detected && detected !== target ? detected : null

  const leave = async (task: () => Promise<boolean>) => {
    if (await task()) onGone?.()
  }
  const archive = () => leave(() => actions.toggleArchived(thread))
  const trash = () => leave(() => actions.trash(thread))
  const spam = () => leave(() => actions.toggleSpam(thread))
  // "Reply all" when the answer would go to more than one person.
  const audience = replyAllRecipients(thread, me)
  const replyAll = audience.to.length + audience.cc.length > 1
  const reply = () => {
    setReplying(replyAll ? 'all' : 'sender')
    scroller.current?.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const openMenu = (name: string) => article.current?.querySelector<HTMLButtonElement>(`[data-menu="${name}"]`)?.click()

  // A new event, dated from the mail when it mentions a date.
  const eventFromMail = (anchor?: DOMRect) => {
    const latest = messages[0]
    const guess = guessDate(`${thread.subject}\n${latest ? splitQuoted(latest.text)[0] : ''}`)
    const at = guess?.start ?? (() => {
      const tomorrow = new Date()
      tomorrow.setDate(tomorrow.getDate() + 1)
      tomorrow.setHours(9, 0, 0, 0)
      return tomorrow
    })()
    setEditing({
      mode: 'create',
      draft: newDraft(at, { title: stripPrefixes(thread.subject), threadId: thread.id, tag: thread.tag, projectId: thread.projectId }),
      anchor,
    })
  }

  const shortcuts = !embedded
  useShortcut('e', archive, shortcuts)
  useShortcut('#', trash, shortcuts)
  useShortcut('!', spam, shortcuts)
  useShortcut('r', reply, shortcuts)
  useShortcut('U', () => void actions.setRead(thread, false).then(() => onBack?.()), shortcuts)
  useShortcut('I', () => void actions.setRead(thread, true), shortcuts)
  useShortcut('l', () => openMenu('tag'), shortcuts)
  useShortcut('p', () => openMenu('project'), shortcuts)
  useShortcut('v', () => openMenu('calendar'), shortcuts)
  useShortcut('t', () => setTranslating((on) => !on), shortcuts)
  useShortcut('u', () => onBack?.(), shortcuts && !!onBack)
  useShortcut('Escape', () => onBack?.(), shortcuts && !!onBack)

  const tagTrigger = (
    <TagPicker
      value={thread.tag}
      onChange={(tag) => actions.setTag(thread, tag)}
      label="Tag this conversation"
      trigger={(props) =>
        // No tag yet: a tag icon among the actions. Once tagged, the tag itself takes its place.
        thread.tag ? (
          <button type="button" {...props} data-menu="tag" data-tag={thread.tag} className="tag tag--button" {...tooltip('Change tag', shortcuts ? 'l' : undefined)}>
            {tagLabel(thread.tag)}
          </button>
        ) : (
          <IconButton {...props} data-menu="tag" icon={TagIcon} label="Add a tag" shortcut={shortcuts ? 'l' : undefined} size={24} />
        )
      }
    />
  )

  const projectButton = (
    <ProjectPicker
      value={thread.projectId}
      onChange={(projectId, project) => actions.setProject(thread, projectId, project)}
      trigger={(props) => (
        <IconButton {...props} data-menu="project" icon={AddToProjectIcon} label={thread.projectId ? 'Change project' : 'Add to project'} shortcut={shortcuts ? 'p' : undefined} size={24} />
      )}
    />
  )

  const calendarButton = (
    <Menu label="Add to calendar" trigger={(props) => <IconButton {...props} data-menu="calendar" icon={AddEventIcon} label="Add to calendar" shortcut={shortcuts ? 'v' : undefined} size={24} />}>
      {(close) => (
        <>
          <MenuItem
            icon={PlusIcon}
            onSelect={() => {
              close()
              eventFromMail(article.current?.querySelector('[data-menu="calendar"]')?.getBoundingClientRect())
            }}
          >
            New event from this mail
          </MenuItem>
          <MenuItem
            icon={LinkIcon}
            onSelect={() => {
              close()
              setLinking(true)
            }}
          >
            Link an existing event…
          </MenuItem>
        </>
      )}
    </Menu>
  )

  const archiveLabel = thread.archived ? 'Move to inbox' : 'Archive'
  // On phones and inside projects, the less common actions move into the ⋯ menu.
  const compact = mobile || embedded
  const secondary = (close: () => void) => (
    <>
      <MenuItem icon={MailIcon} onSelect={() => (actions.setRead(thread, false), close(), onBack?.())} hint={shortcuts ? '⇧U' : undefined}>
        Mark as unread
      </MenuItem>
      {compact && (
        <>
          <MenuItem icon={TranslateIcon} onSelect={() => (close(), setTranslating((on) => !on))}>
            {translating ? 'Hide translation' : 'Translate'}
          </MenuItem>
          <MenuItem icon={AddEventIcon} onSelect={() => (close(), eventFromMail())}>
            New event from this mail
          </MenuItem>
          <MenuItem icon={LinkIcon} onSelect={() => (close(), setLinking(true))}>
            Link an existing event…
          </MenuItem>
        </>
      )}
      <MenuSeparator />
      <MenuItem icon={TrashIcon} onSelect={() => (close(), void trash())} hint={shortcuts ? '#' : undefined}>
        Move to trash
      </MenuItem>
      <MenuItem icon={SpamIcon} onSelect={() => (close(), void spam())} hint={shortcuts ? '!' : undefined}>
        {thread.spam ? 'Not spam' : 'Report spam'}
      </MenuItem>
      {thread.canUnsubscribe && (
        <MenuItem icon={UnsubscribeIcon} onSelect={() => (close(), void actions.unsubscribe(thread))}>
          Unsubscribe
        </MenuItem>
      )}
      {embedded && (
        <>
          <MenuSeparator />
          <MenuItem icon={ArchiveIcon} onSelect={() => (close(), void archive())}>
            {archiveLabel}
          </MenuItem>
        </>
      )}
    </>
  )

  const linked = events ?? []
  const showCalendar = !embedded && linked.length > 0
  const showRail = showCalendar

  return (
    <article ref={article} className={`thread ${embedded ? 'thread--embedded' : ''}`} aria-label={thread.subject}>
      <header className="hero thread__hero">
        <div className="hero__title">
          {(onBack || nav) && (
            <span className="hero__back hero__lead">
              {/* With the list hidden there's no list to go back to: only the arrows through it. */}
              {onBack && !nav && <IconButton icon={BackIcon} label="Back to the list" shortcut={shortcuts ? 'u' : undefined} size={24} onClick={onBack} />}
              {nav && (
                <>
                  <IconButton icon={UpIcon} label="Previous conversation" shortcut="k" size={24} disabled={!nav.prev} onClick={() => nav.prev?.()} />
                  <IconButton icon={DownIcon} label="Next conversation" shortcut="j" size={24} disabled={!nav.next} onClick={() => nav.next?.()} />
                </>
              )}
            </span>
          )}
          <h1 className="hero__heading" data-tooltip={thread.subject} data-tooltip-truncated="">
            {thread.subject}
          </h1>
          {foreign && !translating && (
            <button type="button" className="language-hint" onClick={() => setTranslating(true)} {...tooltip(`Translate to ${languageName(target)}`, shortcuts ? 't' : undefined)}>
              <TranslateIcon size={14} />
              {languageName(foreign)}
            </button>
          )}
        </div>
        <div className="hero__actions" role="toolbar" aria-label="Conversation actions">
          {tagTrigger}
          {!embedded && projectButton}
          {!compact && calendarButton}
          {!compact && <IconButton icon={TranslateIcon} label={translating ? 'Hide translation' : 'Translate'} shortcut="t" size={24} active={translating} onClick={() => setTranslating((on) => !on)} />}
          {!embedded && <IconButton icon={thread.archived ? InboxIcon : ArchiveIcon} label={archiveLabel} shortcut={shortcuts ? 'e' : undefined} size={24} onClick={archive} />}
          <Menu label="More actions" trigger={(props) => <IconButton {...props} icon={MoreIcon} label="More actions" size={24} />}>
            {secondary}
          </Menu>
        </div>
      </header>

      <div className="thread__scroll" ref={scroller}>
        <div className={`thread__body ${showRail ? 'has-rail' : ''}`}>
          <div className="thread__main">
            {!embedded && thread.projectId && <ProjectStrip projectId={thread.projectId} threadId={thread.id} />}
            <div className="thread__messages">
              {replying && <ReplyComposer thread={thread} all={replying === 'all'} onDone={() => setReplying(false)} />}
              {messages.map((message, index) => (
                <MessageItem
                  key={message.id}
                  message={message}
                  self={message.from.email.toLowerCase() === me}
                  open={expanded.has(message.id)}
                  translateTo={translating ? target : null}
                  divider={index > 0 || !!replying}
                  onToggle={() =>
                    setExpanded((set) => {
                      const next = new Set(set)
                      if (next.has(message.id)) next.delete(message.id)
                      else next.add(message.id)
                      return next
                    })
                  }
                />
              ))}
            </div>
          </div>
          {showRail && (
            <div className="thread__side">
              <CalendarRail events={linked} onOpen={(event, anchor) => setEditing({ mode: 'edit', event, anchor })} onAdd={eventFromMail} />
            </div>
          )}
        </div>
        {!replying && (
          <div className="thread__reply">
            <button type="button" className="pill-button" onClick={reply} {...tooltip(replyAll ? `Reply to ${audience.to.length + audience.cc.length} people` : 'Reply', shortcuts ? 'r' : undefined)}>
              <ReplyIcon size={24} />
              {replyAll ? 'Reply all' : 'Reply'}
            </button>
          </div>
        )}
      </div>

      <EventDialog editing={editing} onClose={() => setEditing(null)} />
      <LinkEventDialog open={linking} thread={thread} onClose={() => setLinking(false)} />
    </article>
  )
}

/** Events that belong with this conversation, with or without a project. */
function CalendarRail({ events, onOpen, onAdd }: { events: CalendarEvent[]; onOpen: (event: CalendarEvent, anchor: DOMRect) => void; onAdd: (anchor?: DOMRect) => void }) {
  const now = Date.now()
  return (
    <aside className="side-card calendar-rail" aria-label="Calendar">
      <header className="side-card__header">
        <span className="side-card__title">
          <CalendarIcon size={16} />
          Calendar
        </span>
        <IconButton icon={PlusIcon} label="New event from this mail" size={16} onClick={(e) => onAdd(e.currentTarget.getBoundingClientRect())} />
      </header>
      <ul className="calendar-rail__list" role="list">
        {events.map((event) => {
          const start = parseDate(event.start)
          const past = parseDate(event.end).getTime() < now
          return (
            <li key={event.id}>
              <button type="button" className={`rail-event ${past ? 'is-past' : ''}`} onClick={(e) => onOpen(event, e.currentTarget.getBoundingClientRect())}>
                <span className="rail-event__when">
                  <EventDot event={event} />
                  {formatDay(start)}
                  {!event.allDay && <span className="muted"> · {formatTime(start)}</span>}
                </span>
                <span className="rail-event__title">{event.title}</span>
                {event.location && <span className="rail-event__where muted">{event.location}</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}

function MessageItem({
  message,
  self,
  open,
  divider,
  translateTo,
  onToggle,
}: {
  message: Message
  self: boolean
  open: boolean
  divider: boolean
  translateTo: string | null
  onToggle: () => void
}) {
  const date = parseDate(message.date)
  return (
    <section className={`message ${open ? 'is-open' : ''} ${divider ? 'has-divider' : ''}`}>
      <button type="button" className="message__header" onClick={onToggle} aria-expanded={open}>
        <Avatar person={message.from} self={self} />
        <span className="message__from">
          <span className="medium">{message.from.name || message.from.email}</span>
          {message.from.name && <span className="muted message__email">{message.from.email}</span>}
        </span>
        <time className="message__date medium" dateTime={message.date} {...tooltip(`${formatDay(date)} ${formatTime(date)}`)}>
          {open ? formatDay(date) : formatListDate(message.date)}
        </time>
      </button>
      {open ? (
        <div className="message__content">
          <MessageBody text={message.text} html={message.html} translateTo={translateTo} cacheKey={message.id} />
          {message.attachments.length > 0 && <AttachmentChips attachments={message.attachments} />}
        </div>
      ) : (
        <p className="message__snippet muted">{message.snippet}</p>
      )}
    </section>
  )
}

export function AttachmentChips({ attachments }: { attachments: Attachment[] }) {
  const backend = useBackend()
  const notify = useFeedback()
  const open = async (attachment: Attachment) => {
    try {
      const url = await backend.attachmentUrl(attachment.messageId, attachment.id, attachment.filename, attachment.mimeType)
      const link = document.createElement('a')
      link.href = url
      link.target = '_blank'
      link.rel = 'noopener'
      if (!attachment.mimeType.startsWith('image/') && attachment.mimeType !== 'application/pdf') link.download = attachment.filename
      link.click()
    } catch (error) {
      notify(errorText(error), { tone: 'error' })
    }
  }
  return (
    <div className="chips" aria-label="Attachments">
      {attachments.map((attachment) => (
        <button key={attachment.id} type="button" className="file-chip" onClick={() => open(attachment)}>
          <AttachmentIcon size={14} />
          {attachment.filename}
        </button>
      ))}
    </div>
  )
}

/** When a conversation belongs to a project: what else is in it, one tap away. */
function ProjectStrip({ projectId, threadId }: { projectId: string; threadId: string }) {
  const backend = useBackend()
  const { data: project } = useQuery(keys.project(projectId), () => backend.getProject(projectId))
  const { data: events } = useQuery(keys.projectEvents(projectId), () => backend.listProjectEvents(projectId))
  const next = useMemo(() => events?.find((event) => parseDate(event.end).getTime() > Date.now()), [events])
  if (!project) return null
  return (
    <Link to={`/projects/${project.id}/mail/${threadId}`} className="project-strip" data-tag={projectTag(project) ?? 'none'}>
      <FolderIcon size={16} />
      <span className="project-strip__text">
        <span className="medium">{project.name}</span>
        {next && (
          <span className="muted">
            {' '}
            · next: {next.title}, {next.allDay ? formatListDate(parseDate(next.start).toISOString()) : `${formatListDate(next.start)} ${formatTime(parseDate(next.start))}`}
          </span>
        )}
      </span>
      <span className="project-strip__open">Open project</span>
    </Link>
  )
}
