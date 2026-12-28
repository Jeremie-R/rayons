import { useEffect, useRef, useState } from 'react'
import { RetryIcon } from '../components/icons'
import { Button, IconButton } from '../components/ui'
import { useBackend } from '../data/store'
import { htmlToText } from '../lib/html'
import { briefEngine, briefStatus, lastBrief, prepareBrief, readAnswer, saveBrief, savedBrief, writeBrief, type BriefStatus } from '../lib/brief'
import { addDays, formatTime, formatWeekday, isSameDay, parseDate, startOfDay } from '../lib/dates'
import { withShortLinks } from '../lib/links'
import type { CalendarEvent, Note, Project, ThreadSummary } from '../lib/types'
import { splitQuoted } from '../mail/MessageBody'

// "Top of mind" on the home page: what's going on, written by Claude (with your own key) or a
// model on this device (lib/brief). It reads, most important first: unread mail (its text, not
// just the subject) and today's events; mail you read but kept in the inbox (to think about,
// maybe to follow up); the week ahead; recent projects; pinned notes. With no model, nothing
// shows; a device model not downloaded yet gets a one-tap offer (and a "not now" that sticks).

const DISMISSED = 'rayons:brief-dismissed'
const dismissed = () => {
  try {
    return localStorage.getItem(DISMISSED) === '1'
  } catch {
    return false
  }
}

/** What a mail says, without the quoted history: fetched once per message, kept for the visit. */
const excerpts = new Map<string, string>()

interface Inputs {
  name: string
  /** Your address: mail from it reads "From you". */
  me: string
  unread: ThreadSummary[]
  /** Read but still in the inbox: things to think about, maybe to follow up. */
  kept: ThreadSummary[]
  /** The next seven days. */
  events: CalendarEvent[]
  projects: Project[]
  pinned: Note[]
}

const when = (event: CalendarEvent, now: Date) => {
  const start = parseDate(event.start)
  const day = isSameDay(start, now) ? 'Today' : isSameDay(start, addDays(now, 1)) ? 'Tomorrow' : formatWeekday(start)
  return event.allDay ? `${day}, all day` : `${day} ${formatTime(start)}`
}

/** The few plain lines shown when the model has too little to work with, or can't write. */
export function digest({ unread, kept, events, pinned }: Inputs): string[] {
  const now = new Date()
  const lines: string[] = []
  if (unread.length) {
    const senders = [...new Set(unread.map((t) => t.from.name || t.from.email))].slice(0, 3).join(', ')
    lines.push(`${unread.length} unread, from ${senders}${unread.length > 3 ? ' and others' : ''}.`)
  }
  const today = events.filter((e) => isSameDay(parseDate(e.start), now) || e.allDay)
  if (today.length) lines.push(`Today: ${today.slice(0, 3).map((e) => e.title || '(no title)').join(', ')}.`)
  else if (events[0]) lines.push(`Next: ${events[0].title || '(no title)'}, ${when(events[0], now).toLowerCase()}.`)
  if (kept.length) lines.push(`${kept.length} kept in the inbox to think about, the latest: “${kept[0].subject || '(no subject)'}”.`)
  if (pinned.length) lines.push(`Pinned: ${pinned.slice(0, 3).map((n) => n.title || htmlToText(n.body).split('\n')[0]).join(', ')}.`)
  return lines
}

export function TopOfMind(props: Inputs & { ready: boolean }) {
  const backend = useBackend()
  const [status, setStatus] = useState<BriefStatus | null>(null)
  const [answer, setAnswer] = useState<string | null>(() => lastBrief())
  const [writing, setWriting] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [hidden, setHidden] = useState(dismissed)
  const [failed, setFailed] = useState<string | null>(null)
  const written = useRef('')
  const { name, me, unread, kept, events, projects, pinned, ready } = props

  useEffect(() => {
    void briefStatus().then(setStatus)
  }, [])

  /** What the model reads, most important first. Mail text is fetched (once) only now. */
  const compose = async () => {
    const now = new Date()
    // Claude reads more and longer; Gemini Nano has about 4,000 tokens in all.
    const room = briefEngine() === 'claude' ? { unread: 10, unreadText: 1500, kept: 8, keptText: 700, events: 14, notes: 10, noteText: 400 } : { unread: 6, unreadText: 420, kept: 4, keptText: 260, events: 8, notes: 6, noteText: 200 }
    const wanted = [...unread.slice(0, room.unread), ...kept.slice(0, room.kept)]
    await Promise.all(
      wanted.map(async (thread) => {
        const key = `${thread.id}:${thread.date}`
        if (excerpts.has(key)) return
        try {
          const full = await backend.getThread(thread.id)
          const last = full.messages[full.messages.length - 1]
          excerpts.set(key, splitQuoted(last?.text ?? '')[0].replace(/\s+/g, ' ').trim())
        } catch {
          excerpts.set(key, thread.snippet)
        }
      }),
    )
    const sender = (thread: ThreadSummary) => (thread.from.email.toLowerCase() === me.toLowerCase() ? 'you' : thread.from.name || thread.from.email)
    const mail = (thread: ThreadSummary, length: number) =>
      `- From ${sender(thread)}, “${thread.subject || '(no subject)'}”: ${(excerpts.get(`${thread.id}:${thread.date}`) ?? thread.snippet).slice(0, length)}`
    const today = events.filter((e) => isSameDay(parseDate(e.start), now) || (e.allDay && parseDate(e.start) <= now))
    const later = events.filter((e) => !today.includes(e))
    const event = (e: CalendarEvent) => `- ${when(e, now)}: ${e.title || '(no title)'}${e.location ? ` (${withShortLinks(e.location)})` : ''}`
    return [
      `Today:`,
      ...(today.length ? today.map(event) : ['- Nothing planned.']),
      '',
      'Unread mail:',
      ...(unread.length ? unread.slice(0, room.unread).map((t) => mail(t, room.unreadText)) : ['- None.']),
      '',
      'Read but kept in the inbox, to think about or follow up:',
      ...(kept.length ? kept.slice(0, room.kept).map((t) => mail(t, room.keptText)) : ['- None.']),
      '',
      'The rest of the week:',
      ...(later.length ? later.slice(0, room.events).map(event) : ['- Nothing planned.']),
      '',
      `Recent projects: ${projects.length ? projects.map((p) => `${p.name}${p.unreadCount ? ` (${p.unreadCount} new)` : ''}`).join(', ') : 'none'}.`,
      '',
      'Pinned notes:',
      ...(pinned.length ? pinned.slice(0, room.notes).map((n) => `- ${n.title ? `${n.title}: ` : ''}${htmlToText(n.body).replace(/\s+/g, ' ').slice(0, room.noteText)}`) : ['- None.']),
    ].join('\n')
  }

  /**
   * What the model is asked. Plain rules, no sample sentences: a small model copies examples
   * (a made-up name in one turned up in its answers).
   */
  const instructions = () => {
    const first = name.split(' ')[0]
    const day = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())
    return [
      `Write the "Top of mind" note on ${first}'s dashboard. Today is ${day}.`,
      `The material lists ${first}'s unread mail, mail ${first} read but kept to follow up, the calendar for the next seven days, active projects and pinned notes.`,
      'Rules:',
      '- Use only the material. Never invent names, dates or details.',
      '- 2 to 4 short sentences, or a short list when there are several unrelated things.',
      '- Most urgent first: unread mail and today; then mail kept to follow up; then the rest of the week.',
      '- Be concrete: who, what they want, when, what is due. Say when a mail relates to an event or a project.',
      `- Address ${first} as "you". No greeting, no headings, no advice, no preamble.`,
      '- Write in English, whatever language the mail is in.',
      '- If nothing needs attention, say so in one sentence.',
    ].join('\n')
  }

  // What the summary reads, as a key: the same inputs give the same summary.
  const signature = ready
    ? [...unread, ...kept].map((t) => `${t.id}:${t.date}:${t.unread}`).join(',') +
      '|' +
      events.map((e) => `${e.id}:${e.start}`).join(',') +
      '|' +
      pinned.map((n) => `${n.id}:${n.updatedAt}`).join(',') +
      '|' +
      projects.map((p) => p.id).join(',')
    : ''

  const write = async (force = false) => {
    if (!signature) return
    const saved = force ? null : savedBrief(signature)
    if (saved) {
      setAnswer(saved)
      return
    }
    setWriting(true)
    setFailed(null)
    try {
      const next = (await writeBrief(await compose(), instructions())).trim()
      if (next) saveBrief(signature, next)
      setAnswer(next)
    } catch (error) {
      console.warn('No summary', error)
      setFailed(error instanceof Error && error.message ? error.message : 'The model on this device couldn’t write one.')
      setAnswer('')
    } finally {
      setWriting(false)
    }
  }

  useEffect(() => {
    if (status !== 'available' || !signature || written.current === signature) return
    written.current = signature
    void write()
  }, [status, signature])

  if (!status || status === 'unsupported') return null
  if (status !== 'available' && hidden) return null

  const turnOn = async () => {
    setProgress(0)
    try {
      await prepareBrief(setProgress)
      setStatus('available')
    } catch (error) {
      console.warn('Model not downloaded', error)
      setFailed('The download didn’t finish. Try again later.')
    } finally {
      setProgress(null)
    }
  }

  const plain = digest(props)
  const shown = answer ? readAnswer(answer) : null

  return (
    <section className="top-of-mind" aria-labelledby="top-of-mind" aria-busy={writing}>
      <div className="home-section__heading">
        <h2 id="top-of-mind">Top of mind</h2>
        {status === 'available' && <IconButton icon={RetryIcon} label="Write it again" disabled={writing || !signature} onClick={() => void write(true)} />}
      </div>
      {status === 'available' ? (
        <>
          {shown && shown.lines.length > 0 ? (
            shown.points ? (
              <ul className={`top-of-mind__list ${writing ? 'is-writing' : ''}`}>
                {shown.lines.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            ) : (
              <div className={`top-of-mind__text ${writing ? 'is-writing' : ''}`}>
                {shown.lines.map((line, index) => (
                  <p key={index}>{line}</p>
                ))}
              </div>
            )
          ) : writing ? (
            <p className="top-of-mind__quiet">Thinking it over…</p>
          ) : plain.length > 0 ? (
            <ul className="top-of-mind__list">
              {plain.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="top-of-mind__quiet">Nothing pressing: no unread mail, nothing coming up.</p>
          )}
          {failed && <p className="top-of-mind__note">Couldn’t write a summary: {failed}</p>}
        </>
      ) : progress !== null || status === 'downloading' ? (
        <div className="top-of-mind__offer">
          <p className="top-of-mind__quiet">Downloading the model to this device… {progress !== null ? `${Math.round(progress * 100)}%` : ''}</p>
          <div className="top-of-mind__bar">
            <span style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
          </div>
        </div>
      ) : (
        <div className="top-of-mind__offer">
          <p className="top-of-mind__quiet">A few lines on what’s on your plate, written by a model on this device. It downloads once; after that, nothing leaves the device.</p>
          <div className="top-of-mind__actions">
            <Button variant="accent" onClick={() => void turnOn()}>
              Turn on
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                try {
                  localStorage.setItem(DISMISSED, '1')
                } catch {
                  // Hidden for this visit.
                }
                setHidden(true)
              }}
            >
              Not now
            </Button>
          </div>
          {failed && <p className="top-of-mind__note">{failed}</p>}
        </div>
      )}
    </section>
  )
}

export const nextWeek = (now = new Date()) => ({ from: startOfDay(now), to: addDays(startOfDay(now), 8) })
