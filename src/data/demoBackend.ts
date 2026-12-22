import { DAY_MS, parseDate, startOfDay } from '../lib/dates'
import { isAutomated } from '../lib/contacts'
import { TAGS, type AssistantKey, type CalendarEvent, type Contact, type Note, type Person, type Project, type ProjectFile, type TagId, type Thread, type ThreadSummary } from '../lib/types'
import type { Backend } from './backend'
import { createDemoData, DEMO_ACCOUNT, DEMO_VERSION, type DemoData, type DemoThread } from './demoSeed'

// The demo keeps its data in this browser (localStorage), so changes survive a reload.
// Every date moves forward by the days since it was first set up, to keep it looking current.

const STORAGE_KEY = 'rayons:demo'
const SEEDED_KEY = 'rayons:demo-seeded'

function load(): DemoData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const seeded = Number(localStorage.getItem(SEEDED_KEY))
    if (raw && seeded) {
      const data = JSON.parse(raw) as DemoData
      if (data.version === DEMO_VERSION) return shift(data, Math.round((startOfDay(new Date()).getTime() - seeded) / DAY_MS))
    }
  } catch {
    // Unreadable or blocked storage: start over.
  }
  return createDemoData()
}

function shift(data: DemoData, days: number): DemoData {
  if (days <= 0) return data
  const iso = (value: string) => new Date(new Date(value).getTime() + days * DAY_MS).toISOString()
  const dayOrIso = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return iso(value)
    const date = parseDate(value)
    date.setDate(date.getDate() + days)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }
  for (const thread of data.threads) for (const message of thread.messages) message.date = iso(message.date)
  for (const event of data.events) {
    event.start = event.allDay ? dayOrIso(event.start) : iso(event.start)
    event.end = event.allDay ? dayOrIso(event.end) : iso(event.end)
  }
  return data
}

export function resetDemo() {
  try {
    localStorage.removeItem(STORAGE_KEY)
    localStorage.removeItem(SEEDED_KEY)
    localStorage.removeItem(KEYS_KEY)
  } catch {
    // Nothing to clear.
  }
}

/** What "Import from Google" adds in the demo. */
const DEMO_GOOGLE_CONTACTS: Person[] = [
  { name: 'Elin Berg', email: 'elin.berg@example.com' },
  { name: 'Marco Rossi', email: 'marco@rossi.example' },
  { name: 'Priya Nair', email: 'priya.nair@example.org' },
  { name: 'Tomás Ortega', email: 'tomas@ortega.example' },
  { name: 'Mum', email: 'mum@family.example' },
]

/** The people in the demo mail, counted the way remembering works when signed in. */
function contactsFrom(data: DemoData): Contact[] {
  const byEmail = new Map<string, Contact>()
  const bump = (person: Person, how: 'seen' | 'sent', date: string) => {
    const email = person.email.toLowerCase()
    if (email === DEMO_ACCOUNT.email || (how === 'seen' && isAutomated(email))) return
    const contact = byEmail.get(email) ?? { email, name: person.name, source: 'mail' as const, sent: 0, seen: 0, lastSeen: date }
    contact[how] += 1
    if (!contact.name && person.name) contact.name = person.name
    if (date > contact.lastSeen) contact.lastSeen = date
    byEmail.set(email, contact)
  }
  for (const thread of data.threads) {
    if (thread.spam) continue
    for (const message of thread.messages) {
      if (message.from.email === DEMO_ACCOUNT.email) [...message.to, ...message.cc].forEach((p) => bump(p, 'sent', message.date))
      else bump(message.from, 'seen', message.date)
    }
  }
  return [...byEmail.values()]
}

/** Assistant keys in the demo: made up, kept in this browser, and they open nothing. */
const KEYS_KEY = 'rayons:demo-assistant-keys'
function loadKeys(): AssistantKey[] {
  try {
    return JSON.parse(localStorage.getItem(KEYS_KEY) ?? '[]') as AssistantKey[]
  } catch {
    return []
  }
}
function saveKeys(keys: AssistantKey[]) {
  try {
    localStorage.setItem(KEYS_KEY, JSON.stringify(keys))
  } catch {
    // The demo still works for this visit.
  }
}

const placeholder = (name: string) => {
  const words = [`This is a demo file (${name}).`, 'Connect your Google account to see real attachments.']
  return URL.createObjectURL(/\.pdf$/i.test(name) ? demoPdf(words) : new Blob([words.join(' ')], { type: 'text/plain' }))
}

/** A real two-page PDF with a few words on it, so the demo's PDFs open like yours would. */
function demoPdf(words: string[]) {
  const page = (number: number) => {
    const lines = [...words, `Page ${number} of 2`].map((line) => `(${line.replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, '\\$&')}) Tj T*`)
    const text = `BT /F1 16 Tf 28 TL 56 760 Td ${lines.join(' ')} ET`
    return `<< /Length ${text.length} >>\nstream\n${text}\nendstream`
  }
  const leaf = (contents: number) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 7 0 R >> >> /Contents ${contents} 0 R >>`
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>', leaf(5), leaf(6), page(1), page(2), '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((object, i) => {
    const offset = pdf.length
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`
    return `${String(offset).padStart(10, '0')} 00000 n \n`
  })
  const start = pdf.length
  pdf += `xref\n0 8\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`
  return new Blob([pdf], { type: 'application/pdf' })
}

export function createDemoBackend(): Backend {
  const data = load()
  const uploads = new Map<string, Blob>()
  // Files attached to mail sent in the demo, for this visit (after a reload they become placeholders).
  const sentFiles = new Map<string, string>()

  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
      localStorage.setItem(SEEDED_KEY, String(startOfDay(new Date()).getTime()))
    } catch {
      // Private mode or full storage: the demo still works for this visit.
    }
  }
  save()

  const findThread = (id: string) => {
    const thread = data.threads.find((t) => t.id === id)
    if (!thread) throw new Error('Thread not found')
    return thread
  }
  const findEvent = (id: string) => {
    const event = data.events.find((e) => e.id === id)
    if (!event) throw new Error('Event not found')
    return event
  }
  const findProject = (id: string) => {
    const project = data.projects.find((p) => p.id === id)
    if (!project) throw new Error('Project not found')
    return project
  }

  const summary = (thread: DemoThread): ThreadSummary => {
    const last = thread.messages[thread.messages.length - 1]
    return {
      id: thread.id,
      subject: thread.subject,
      snippet: last.snippet,
      from: last.from,
      to: [...thread.messages].reverse().find((m) => m.from.email === DEMO_ACCOUNT.email)?.to ?? last.to,
      date: last.date,
      unread: thread.unread,
      archived: thread.archived,
      spam: thread.spam,
      tag: thread.tag,
      projectId: thread.projectId,
      messageCount: thread.messages.length,
      hasAttachments: thread.messages.some((m) => m.attachments.length > 0),
      canUnsubscribe: thread.canUnsubscribe,
    }
  }

  const live = (thread: DemoThread) => !thread.trashed && !thread.spam

  const withRollup = (project: DemoData['projects'][number]): Project => {
    const tags = new Set<TagId>()
    let unreadCount = 0
    for (const thread of data.threads) {
      if (thread.projectId !== project.id || !live(thread)) continue
      if (thread.tag) tags.add(thread.tag)
      if (thread.unread) unreadCount++
    }
    for (const event of data.events) if (event.projectId === project.id && event.tag) tags.add(event.tag)
    return { ...project, tag: project.tag ?? null, tags: TAGS.filter((tag) => tags.has(tag)), unreadCount }
  }

  const byDateDesc = (a: ThreadSummary, b: ThreadSummary) => b.date.localeCompare(a.date)
  const touch = (projectId: string | null) => {
    if (projectId) findProject(projectId).updatedAt = new Date().toISOString()
  }

  const mailFiles = (projectId: string): ProjectFile[] =>
    data.threads
      .filter((thread) => thread.projectId === projectId && live(thread))
      .flatMap((thread) =>
        thread.messages.flatMap((message) =>
          message.attachments.map((attachment) => ({
            id: `${message.id}:${attachment.id}`,
            projectId,
            name: attachment.filename,
            size: attachment.size,
            mimeType: attachment.mimeType,
            source: 'mail' as const,
            createdAt: message.date,
            messageId: message.id,
            attachmentId: attachment.id,
          })),
        ),
      )

  const overlaps = (event: CalendarEvent, from: Date, to: Date) => parseDate(event.start) < to && parseDate(event.end) > from

  const done = <T,>(value: T) => {
    save()
    return Promise.resolve(value)
  }

  return {
    kind: 'demo',
    account: DEMO_ACCOUNT,

    async listThreads(query) {
      const search = query.search?.trim().toLowerCase()
      return data.threads
        .filter((thread) => {
          if (thread.trashed) return false
          if (query.projectId) {
            if (thread.projectId !== query.projectId || thread.spam) return false
          } else if (query.box === 'spam') {
            if (!thread.spam) return false
          } else if (query.box === 'sent') {
            // Like Gmail's Sent: any conversation with a message from you.
            if (thread.spam || !thread.messages.some((m) => m.from.email === DEMO_ACCOUNT.email)) return false
          } else if (thread.spam || thread.archived !== (query.box === 'archived')) {
            return false
          }
          if (query.tag && query.tag !== 'all' && thread.tag !== query.tag) return false
          if (search) {
            const haystack = [thread.subject, ...thread.messages.flatMap((m) => [m.from.name, m.from.email, m.text])].join(' ').toLowerCase()
            if (!haystack.includes(search)) return false
          }
          return true
        })
        .map(summary)
        .sort(byDateDesc)
    },

    async getThread(id) {
      const thread = findThread(id)
      return { ...summary(thread), messages: thread.messages } satisfies Thread
    },

    async setThreadTag(id, tag) {
      findThread(id).tag = tag
      return done(undefined)
    },

    async setThreadProject(id, projectId) {
      const thread = findThread(id)
      const previous = thread.projectId
      touch(previous)
      thread.projectId = projectId
      touch(projectId)
      // Events made from this mail move with it, unless one was put elsewhere on purpose.
      for (const event of data.events) {
        if (event.threadId === id && event.projectId !== projectId && (!event.projectId || event.projectId === previous)) event.projectId = projectId
      }
      return done(undefined)
    },

    async setThreadRead(id, read) {
      findThread(id).unread = !read
      return done(undefined)
    },

    async setThreadArchived(id, archived) {
      findThread(id).archived = archived
      return done(undefined)
    },

    async trashThread(id) {
      findThread(id).trashed = true
      return done(undefined)
    },

    async setThreadSpam(id, spam) {
      const thread = findThread(id)
      thread.spam = spam
      if (spam) thread.archived = false
      return done(undefined)
    },

    async unsubscribe(id) {
      findThread(id).canUnsubscribe = false
      return done({ done: true as const })
    },

    async send(draft) {
      const id = `m${Date.now()}`
      const attachments = (draft.attachments ?? []).map((file, index) => {
        const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0))
        sentFiles.set(`${id}:a${index}`, URL.createObjectURL(new Blob([bytes], { type: file.mimeType })))
        return { id: `a${index}`, messageId: id, filename: file.filename, mimeType: file.mimeType, size: file.size }
      })
      const message = {
        id,
        threadId: draft.threadId ?? `t${Date.now()}`,
        from: { name: DEMO_ACCOUNT.name, email: DEMO_ACCOUNT.email },
        to: draft.to,
        cc: draft.cc,
        date: new Date().toISOString(),
        snippet: draft.text.slice(0, 140),
        text: draft.text,
        html: draft.html || undefined,
        attachments,
      }
      if (draft.threadId) {
        findThread(draft.threadId).messages.push(message)
      } else {
        // Like Gmail, a new conversation you start isn't in your inbox until someone answers.
        data.threads.push({
          id: message.threadId,
          subject: draft.subject || '(no subject)',
          tag: null,
          projectId: null,
          unread: false,
          archived: true,
          spam: false,
          trashed: false,
          canUnsubscribe: false,
          messages: [message],
        })
      }
      return done(undefined)
    },

    async attachmentUrl(messageId, attachmentId, filename) {
      return sentFiles.get(`${messageId}:${attachmentId}`) ?? placeholder(filename)
    },

    async listContacts() {
      data.contacts ??= contactsFrom(data)
      return done(data.contacts.map((contact) => ({ ...contact })))
    },

    async rememberContacts(people, how) {
      data.contacts ??= contactsFrom(data)
      const now = new Date().toISOString()
      for (const person of people) {
        const email = person.email.toLowerCase()
        if (email === DEMO_ACCOUNT.email || (how === 'seen' && isAutomated(email))) continue
        let contact = data.contacts.find((c) => c.email === email)
        if (!contact) {
          contact = { email, name: person.name, source: 'mail', sent: 0, seen: 0, lastSeen: now }
          data.contacts.push(contact)
        }
        contact[how] += 1
        contact.lastSeen = now
        if (person.name && contact.source === 'mail') contact.name = person.name
      }
      return done(undefined)
    },

    async importContacts() {
      data.contacts ??= contactsFrom(data)
      const now = new Date().toISOString()
      for (const person of DEMO_GOOGLE_CONTACTS) {
        const existing = data.contacts.find((c) => c.email === person.email)
        if (existing) Object.assign(existing, { name: person.name, source: 'google' })
        else data.contacts.push({ ...person, source: 'google', sent: 0, seen: 0, lastSeen: now })
      }
      return done({ count: DEMO_GOOGLE_CONTACTS.length })
    },

    async forgetContact(email) {
      data.contacts = (data.contacts ?? contactsFrom(data)).filter((contact) => contact.email !== email.toLowerCase())
      return done(undefined)
    },

    async clearContacts() {
      data.contacts = []
      return done(undefined)
    },

    async translate() {
      throw new Error('In the demo, translation only works in Google Chrome (on the device). Signed in, a translation service covers other browsers.')
    },

    async listCalendars() {
      return [{ id: 'primary', name: DEMO_ACCOUNT.email, color: '#2b3ae0', primary: true, canEdit: true }]
    },

    async listEvents(from, to, options) {
      const start = parseDate(from)
      const end = parseDate(to)
      return data.events
        .filter((event) => overlaps(event, start, end) && (!options?.projectId || event.projectId === options.projectId))
        .sort((a, b) => parseDate(a.start).getTime() - parseDate(b.start).getTime())
    },

    async listThreadEvents(threadId) {
      return data.events
        .filter((event) => event.threadId === threadId)
        .sort((a, b) => parseDate(a.start).getTime() - parseDate(b.start).getTime())
    },

    async createEvent(draft) {
      const id = `primary|e${Date.now()}`
      const event: CalendarEvent = { calendarId: 'primary', ...draft, id, canEdit: true }
      data.events.push(event)
      touch(event.projectId)
      return done(event)
    },

    async updateEvent(id, patch) {
      const event = findEvent(id)
      touch(event.projectId)
      Object.assign(event, patch)
      touch(event.projectId)
      return done({ ...event })
    },

    async deleteEvent(id) {
      data.events = data.events.filter((event) => event.id !== id)
      return done(undefined)
    },

    async listProjects() {
      return data.projects.map(withRollup).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    },

    async getProject(id) {
      return withRollup(findProject(id))
    },

    async createProject(name, options) {
      const now = new Date().toISOString()
      const project = { id: `p${Date.now()}`, name, notes: '', tag: options?.tag ?? null, status: 'active' as const, createdAt: now, updatedAt: now, archivedAt: null }
      data.projects.push(project)
      return done(withRollup(project))
    },

    async updateProject(id, patch) {
      Object.assign(findProject(id), patch, { updatedAt: new Date().toISOString() })
      return done(undefined)
    },

    async setProjectTag(id, tag) {
      findProject(id).tag = tag
      for (const thread of data.threads) if (thread.projectId === id) thread.tag = tag
      for (const event of data.events) {
        if (event.projectId !== id) continue
        event.tag = tag
      }
      for (const note of data.notes) if (note.projectId === id) note.tag = tag
      return done(undefined)
    },

    async listNotes(options) {
      return data.notes
        .filter((note) => !options?.projectId || note.projectId === options.projectId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((note) => ({ ...note }))
    },

    async createNote(draft) {
      const now = new Date().toISOString()
      const note: Note = { id: `n${Date.now()}`, ...draft, createdAt: now, updatedAt: now }
      data.notes.push(note)
      return done({ ...note })
    },

    async updateNote(id, patch) {
      const note = data.notes.find((n) => n.id === id)
      if (!note) throw new Error('Note not found')
      Object.assign(note, patch, { updatedAt: new Date().toISOString() })
      return done(undefined)
    },

    async deleteNote(id) {
      data.notes = data.notes.filter((note) => note.id !== id)
      return done(undefined)
    },

    async listAssistantKeys() {
      return loadKeys()
    },
    async createAssistantKey(name, canEdit) {
      const bytes = crypto.getRandomValues(new Uint8Array(24))
      const secret = 'ray_demo_' + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
      const key: AssistantKey = { id: `k${Date.now()}`, name: name.trim() || 'Assistant', hint: secret.slice(0, 8), canEdit, createdAt: new Date().toISOString(), lastUsed: null }
      saveKeys([...loadKeys(), key])
      return { key, secret }
    },
    async updateAssistantKey(id, patch) {
      saveKeys(loadKeys().map((key) => (key.id === id ? { ...key, ...patch, name: patch.name?.trim() || key.name } : key)))
    },
    async revokeAssistantKey(id) {
      saveKeys(loadKeys().filter((key) => key.id !== id))
    },

    async setProjectArchived(id, archived) {
      const project = findProject(id)
      project.status = archived ? 'archived' : 'active'
      project.archivedAt = archived ? new Date().toISOString() : null
      if (archived) {
        for (const thread of data.threads) if (thread.projectId === id) thread.archived = true
      }
      return done(undefined)
    },

    async deleteProject(id) {
      data.projects = data.projects.filter((project) => project.id !== id)
      for (const thread of data.threads) if (thread.projectId === id) thread.projectId = null
      for (const event of data.events) if (event.projectId === id) event.projectId = null
      data.files = data.files.filter((file) => file.projectId !== id)
      for (const note of data.notes) if (note.projectId === id) note.projectId = null
      return done(undefined)
    },

    async listProjectEvents(projectId) {
      return data.events
        .filter((event) => event.projectId === projectId)
        .sort((a, b) => parseDate(a.start).getTime() - parseDate(b.start).getTime())
    },

    async listFiles(projectId) {
      const uploaded = data.files.filter((file) => file.projectId === projectId)
      return [...uploaded, ...mailFiles(projectId)]
    },

    async uploadFile(projectId, file) {
      const entry: ProjectFile = {
        id: `f${Date.now()}`,
        projectId,
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        source: 'upload',
        createdAt: new Date().toISOString(),
      }
      uploads.set(entry.id, file)
      data.files.push(entry)
      touch(projectId)
      return done(entry)
    },

    async deleteFile(file) {
      data.files = data.files.filter((entry) => entry.id !== file.id)
      uploads.delete(file.id)
      return done(undefined)
    },

    async fileUrl(file) {
      const blob = uploads.get(file.id)
      return blob ? URL.createObjectURL(blob) : placeholder(file.name)
    },
  }
}
