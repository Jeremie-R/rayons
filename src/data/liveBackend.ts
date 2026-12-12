import { api as callApi, ApiError, reportReconnectNeeded, supabase } from '../auth/cloud'
import { addDays, parseDate, toLocalIso } from '../lib/dates'
import { isAutomated } from '../lib/contacts'
import { TAGS, type Account, type AssistantKey, type CalendarEvent, type CalendarInfo, type Contact, type Note, type NoteDraft, type Project, type ProjectFile, type TagId, type Thread, type ThreadSummary, type UnchangedThread } from '../lib/types'
import type { Backend } from './backend'
import { invalidate, keys } from './store'
import { trackChange } from './sync'

// Gmail and Google Calendar through our api/ functions; projects, notes and files in Supabase.

interface ProjectRow {
  id: string
  name: string
  notes: string
  status: 'active' | 'archived'
  tag: string | null
  tags: TagId[]
  unread_count: number
  created_at: string
  updated_at: string
  archived_at: string | null
}

interface FileRow {
  id: string
  project_id: string
  name: string
  size: number
  mime_type: string
  storage_path: string
  created_at: string
}

const toProject = (row: ProjectRow): Project => ({
  id: row.id,
  name: row.name,
  notes: row.notes,
  status: row.status,
  tag: TAGS.find((tag) => tag === row.tag) ?? null,
  tags: row.tags,
  unreadCount: row.unread_count,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  archivedAt: row.archived_at,
})

interface NoteRow {
  id: string
  title: string
  body: string
  colour: string | null
  project_id: string | null
  pinned: boolean
  created_at: string
  updated_at: string
}

const toNote = (row: NoteRow): Note => ({
  id: row.id,
  title: row.title,
  body: row.body,
  tag: TAGS.find((tag) => tag === row.colour) ?? null,
  projectId: row.project_id,
  pinned: row.pinned,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
})

const noteRow = (draft: Partial<NoteDraft>) => ({
  ...(draft.title !== undefined ? { title: draft.title } : {}),
  ...(draft.body !== undefined ? { body: draft.body } : {}),
  ...(draft.tag !== undefined ? { colour: draft.tag } : {}),
  ...(draft.projectId !== undefined ? { project_id: draft.projectId } : {}),
  ...(draft.pinned !== undefined ? { pinned: draft.pinned } : {}),
})

const toFile = (row: FileRow): ProjectFile & { storagePath: string } => ({
  id: row.id,
  projectId: row.project_id,
  name: row.name,
  size: row.size,
  mimeType: row.mime_type,
  source: 'upload',
  createdAt: row.created_at,
  storagePath: row.storage_path,
})

interface ContactRow {
  email: string
  name: string
  source: 'google' | 'mail'
  photo_url: string | null
  sent_count: number
  seen_count: number
  last_seen: string
}

const toContact = (row: ContactRow): Contact => ({
  email: row.email,
  name: row.name,
  source: row.source,
  photo: row.photo_url,
  sent: row.sent_count,
  seen: row.seen_count,
  lastSeen: row.last_seen,
})

const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

export function createLiveBackend(userId: string, account: Account): Backend {
  const db = supabase()

  async function api<T>(path: string, body: unknown, as: 'json' | 'blob' = 'json') {
    try {
      return await callApi<T>(path, body, as)
    } catch (error) {
      if (error instanceof ApiError && (error.code === 'google_reconnect' || error.code === 'google_not_connected')) reportReconnectNeeded()
      throw error
    }
  }
  const gmail = <T>(body: Record<string, unknown>) => api<T>('gmail', body)
  const calendar = <T>(body: Record<string, unknown>) => api<T>('calendar', body)

  /**
   * Re-counts tags and unread mail for these projects, then shows the new numbers. Requests
   * made close together are bundled into one, a few seconds after the last (archiving ten
   * conversations in a row shouldn't count the same project ten times).
   */
  let refreshing: Promise<void> | null = null
  const pendingStats = new Set<string>()
  let statsTimer: number | undefined
  const refreshStats = (projectIds?: (string | null | undefined)[]) => {
    if (!projectIds) {
      // Everything (the periodic refresh): its own request.
      const run = api('projects', { action: 'refresh' })
        .then(() => invalidate(keys.projects))
        .catch((error) => console.warn('Could not refresh project numbers', error))
      refreshing = run.finally(() => (refreshing = null))
      return
    }
    for (const id of projectIds) if (id) pendingStats.add(id)
    if (!pendingStats.size) return
    window.clearTimeout(statsTimer)
    statsTimer = window.setTimeout(() => {
      const ids = [...pendingStats]
      pendingStats.clear()
      void api('projects', { action: 'refresh', projectIds: ids })
        .then(() => invalidate(keys.projects))
        .catch((error) => console.warn('Could not refresh project numbers', error))
    }, 2500)
  }

  /**
   * Changes to mail go to Google one at a time, in order. If Google says "slow down", the
   * change waits and tries again (up to three times) instead of failing in front of you.
   */
  let writes: Promise<unknown> = Promise.resolve()
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  const patiently = async <T>(task: () => Promise<T>, attempt = 0): Promise<T> => {
    try {
      return await task()
    } catch (error) {
      if (error instanceof ApiError && error.code === 'google_busy' && attempt < 3) {
        await pause(1500 * 2 ** attempt)
        return patiently(task, attempt + 1)
      }
      throw error
    }
  }
  const queued = <T>(task: () => Promise<T>): Promise<T> => {
    const run = writes.then(() => patiently(task))
    writes = run.catch(() => undefined)
    // Counted for the "saving" sign; a failed change can be sent again from there.
    trackChange(run, () => queued(task))
    return run
  }

  /**
   * Conversations seen in lists, with Gmail's change number. Lists send these along, and the
   * server skips re-reading the ones that haven't changed (see listThreads in server/mail.ts).
   */
  const seen = new Map<string, ThreadSummary>()
  const remember = (summary: ThreadSummary) => {
    seen.delete(summary.id)
    seen.set(summary.id, summary)
    if (seen.size > 500) seen.delete(seen.keys().next().value!)
  }

  let refreshedAt = 0

  const unwrap = <T>({ data, error }: { data: T | null; error: { message: string } | null }) => {
    if (error) throw new Error(error.message)
    return data as T
  }

  const wide = () => ({ timeMin: toLocalIso(addDays(new Date(), -730)), timeMax: toLocalIso(addDays(new Date(), 730)) })

  return {
    kind: 'live',
    account,

    async listThreads(query) {
      const known = Object.fromEntries([...seen.values()].filter((t) => t.historyId).map((t) => [t.id, t.historyId!]))
      const rows = await patiently(() => gmail<(ThreadSummary | UnchangedThread)[]>({ action: 'listThreads', query, known }))
      // Look up the unchanged ones before remembering new ones (which may push old ones out).
      const list = rows.map((row) => ('unchanged' in row ? seen.get(row.id) : row))
      for (const summary of list) if (summary) remember(summary)
      return list.filter((summary): summary is ThreadSummary => !!summary)
    },
    getThread: (id) => patiently(() => gmail<Thread>({ action: 'getThread', id })),

    async setThreadTag(id, tag) {
      const { project } = await queued(() => gmail<{ project: string | null }>({ action: 'setTag', id, tag }))
      refreshStats([project])
    },
    async setThreadProject(id, projectId) {
      const { changed } = await queued(() => gmail<{ changed: string[] }>({ action: 'setProject', id, projectId }))
      refreshStats(changed)
    },
    async setThreadRead(id, read) {
      const { project } = await queued(() => gmail<{ project: string | null }>({ action: 'setRead', id, read }))
      refreshStats([project])
    },
    async setThreadArchived(id, archived) {
      await queued(() => gmail({ action: 'setArchived', id, archived }))
    },
    async trashThread(id) {
      await queued(() => gmail({ action: 'trash', id }))
    },
    async setThreadSpam(id, spam) {
      await queued(() => gmail({ action: 'setSpam', id, spam }))
    },
    unsubscribe: (id) => gmail({ action: 'unsubscribe', id }),
    async send(draft) {
      await patiently(() => gmail({ action: 'send', draft }))
    },
    async attachmentUrl(messageId, attachmentId, _filename, mimeType) {
      const blob = await api<Blob>('gmail', { action: 'attachment', messageId, attachmentId, mimeType }, 'blob')
      return URL.createObjectURL(blob)
    },

    async listContacts() {
      // Supabase returns at most 1000 rows at a time.
      const rows: ContactRow[] = []
      for (let from = 0; from < 10_000; from += 1000) {
        const page = unwrap(
          await db
            .from('contacts')
            .select('email, name, source, photo_url, sent_count, seen_count, last_seen')
            .eq('hidden', false)
            .order('last_seen', { ascending: false })
            .range(from, from + 999),
        ) as ContactRow[]
        rows.push(...page)
        if (page.length < 1000) break
      }
      return rows.map(toContact)
    },
    async rememberContacts(people, how) {
      const list = people
        .filter((person) => person.email.toLowerCase() !== account.email.toLowerCase() && (how === 'sent' || !isAutomated(person.email)))
        .map((person) => ({ name: person.name ?? '', email: person.email.toLowerCase() }))
      if (!list.length) return
      unwrap(await db.rpc('remember_contacts', { people: list, sent: how === 'sent' }))
    },
    importContacts: () => api<{ count: number }>('contacts', { action: 'import' }),
    async forgetContact(email) {
      unwrap(await db.from('contacts').update({ hidden: true }).eq('email', email.toLowerCase()).select('email'))
    },

    async clearContacts() {
      // Row-level security limits this to your own contacts; a filter is required to delete.
      unwrap(await db.from('contacts').delete().eq('user_id', userId).select('email'))
    },

    translate: (texts, target, format = 'text') => api<{ text: string; source: string }[]>('translate', { texts, target, format }),

    listCalendars: () => calendar<CalendarInfo[]>({ action: 'listCalendars' }),
    listEvents: (from, to, options) =>
      calendar<CalendarEvent[]>({ action: 'listEvents', timeMin: toLocalIso(parseDate(from)), timeMax: toLocalIso(parseDate(to)), projectId: options?.projectId }),
    async createEvent(draft) {
      const event = await calendar<CalendarEvent>({ action: 'createEvent', draft, timeZone })
      refreshStats([event.projectId])
      return event
    },
    async updateEvent(id, patch) {
      const { event, previousProjectId } = await calendar<{ event: CalendarEvent; previousProjectId: string | null }>({ action: 'updateEvent', id, patch, timeZone })
      refreshStats([...new Set([event.projectId, previousProjectId])])
      return event
    },
    async deleteEvent(id) {
      await calendar({ action: 'deleteEvent', id })
    },

    async listProjects() {
      const rows = unwrap(await db.from('projects').select('*').order('updated_at', { ascending: false }))
      // Numbers come from Gmail; refresh them now and then, in the background.
      if (!refreshing && Date.now() - refreshedAt > 5 * 60_000) {
        refreshedAt = Date.now()
        refreshStats()
      }
      return (rows as ProjectRow[]).map(toProject)
    },
    async getProject(id) {
      return toProject(unwrap(await db.from('projects').select('*').eq('id', id).single()) as ProjectRow)
    },
    async createProject(name, options) {
      return toProject(unwrap(await db.from('projects').insert({ name, user_id: userId, tag: options?.tag ?? null }).select('*').single()) as ProjectRow)
    },
    async updateProject(id, patch) {
      unwrap(await db.from('projects').update(patch).eq('id', id).select('id'))
      if (patch.name !== undefined) await api('projects', { action: 'renamed', projectId: id })
    },
    async setProjectTag(id, tag) {
      await patiently(() => api('projects', { action: 'setTag', projectId: id, tag }))
    },
    async setProjectArchived(id, archived) {
      unwrap(await db.from('projects').update({ status: archived ? 'archived' : 'active', archived_at: archived ? new Date().toISOString() : null }).eq('id', id).select('id'))
      if (archived) await api('projects', { action: 'archive', projectId: id })
    },
    async deleteProject(id) {
      await api('projects', { action: 'delete', projectId: id })
    },
    listProjectEvents: (projectId) => calendar<CalendarEvent[]>({ action: 'listEvents', ...wide(), projectId }),
    listThreadEvents: (threadId) => calendar<CalendarEvent[]>({ action: 'listEvents', ...wide(), threadId }),

    async listNotes(options) {
      let query = db.from('notes').select('*').order('updated_at', { ascending: false }).limit(500)
      if (options?.projectId) query = query.eq('project_id', options.projectId)
      return (unwrap(await query) as NoteRow[]).map(toNote)
    },
    async createNote(draft) {
      return toNote(unwrap(await db.from('notes').insert({ ...noteRow(draft), user_id: userId }).select('*').single()) as NoteRow)
    },
    async updateNote(id, patch) {
      unwrap(await db.from('notes').update(noteRow(patch)).eq('id', id).select('id'))
    },
    async deleteNote(id) {
      unwrap(await db.from('notes').delete().eq('id', id).select('id'))
    },

    // Keys are hashed by the server; the browser never reads the table.
    listAssistantKeys: () => api<AssistantKey[]>('assistant-keys', { action: 'list' }),
    createAssistantKey: (name, canEdit) => api<{ key: AssistantKey; secret: string }>('assistant-keys', { action: 'create', name, canEdit }),
    async updateAssistantKey(id, patch) {
      await api('assistant-keys', { action: 'update', id, ...patch })
    },
    async revokeAssistantKey(id) {
      await api('assistant-keys', { action: 'revoke', id })
    },

    async listFiles(projectId) {
      const [rows, fromMail] = await Promise.all([
        db.from('project_files').select('*').eq('project_id', projectId).order('created_at').then(unwrap),
        api<ProjectFile[]>('projects', { action: 'attachments', projectId }).catch((error) => {
          console.warn('Could not list mail attachments', error)
          return [] as ProjectFile[]
        }),
      ])
      return [...(rows as FileRow[]).map(toFile), ...fromMail]
    },
    async uploadFile(projectId, file) {
      const safeName = file.name.replace(/[^\w.\- ()]+/g, '_').slice(-120)
      const path = `${userId}/${projectId}/${crypto.randomUUID()}-${safeName}`
      const { error } = await db.storage.from('project-files').upload(path, file, { contentType: file.type || 'application/octet-stream' })
      if (error) throw new Error(error.message)
      const row = unwrap(
        await db
          .from('project_files')
          .insert({ project_id: projectId, user_id: userId, name: file.name, size: file.size, mime_type: file.type || 'application/octet-stream', storage_path: path })
          .select('*')
          .single(),
      ) as FileRow
      return toFile(row)
    },
    async deleteFile(file) {
      const row = unwrap(await db.from('project_files').select('storage_path').eq('id', file.id).single()) as Pick<FileRow, 'storage_path'>
      await db.storage.from('project-files').remove([row.storage_path])
      unwrap(await db.from('project_files').delete().eq('id', file.id).select('id'))
    },
    async fileUrl(file) {
      const row = unwrap(await db.from('project_files').select('storage_path').eq('id', file.id).single()) as Pick<FileRow, 'storage_path'>
      const { data, error } = await db.storage.from('project-files').createSignedUrl(row.storage_path, 300)
      if (error) throw new Error(error.message)
      return data.signedUrl
    },
  }
}
