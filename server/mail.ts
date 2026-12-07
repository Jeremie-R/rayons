import { randomUUID } from 'node:crypto'
import type { Attachment, Draft, Message, OutgoingFile, Person, ProjectFile, TagId, Thread, ThreadQuery, ThreadSummary, UnchangedThread } from '../src/lib/types.js'
import { GMAIL, inParallel, type Google } from './google.js'
import { HttpError } from './http.js'
import { isPublicHttps } from './net.js'
import { timed } from './timing.js'
import { adminClient } from './supabase.js'

// Gmail ↔ Rayons. Colours are Gmail labels "Rayons/Pink"…; a project is a label
// "Rayons/Projects/<name>". Read/unread, archived and spam are Gmail's own labels.

const TAGS: TagId[] = ['pink', 'blue', 'coral', 'mint', 'yellow', 'red', 'purple', 'sky']
const TAG_NAMES: Record<TagId, string> = { pink: 'Pink', blue: 'Blue', coral: 'Coral', mint: 'Mint', yellow: 'Yellow', red: 'Red', purple: 'Purple', sky: 'Light blue' }
// Before colours, the first four were named tags. Their labels are renamed, not replaced, so
// the mail on them (and any Gmail filter that adds them) stays.
const LEGACY: Partial<Record<TagId, string>> = { pink: 'admin', blue: 'event', coral: 'buy', mint: 'knowledge' }

interface GHeader {
  name: string
  value: string
}
interface GPart {
  partId?: string
  mimeType: string
  filename?: string
  headers?: GHeader[]
  body?: { size: number; data?: string; attachmentId?: string }
  parts?: GPart[]
}
interface GMessage {
  id: string
  threadId: string
  labelIds?: string[]
  snippet?: string
  internalDate: string
  payload: GPart
}
interface GThread {
  id: string
  historyId?: string
  messages?: GMessage[]
}
interface GLabel {
  id: string
  name: string
}

export interface ProjectRow {
  id: string
  name: string
  status: 'active' | 'archived'
  gmail_label_id: string | null
}

export async function projectsOf(userId: string): Promise<ProjectRow[]> {
  const { data, error } = await adminClient().from('projects').select('id, name, status, gmail_label_id').eq('user_id', userId)
  if (error) throw error
  return data as ProjectRow[]
}

export async function projectOf(userId: string, projectId: string): Promise<ProjectRow> {
  const { data, error } = await adminClient().from('projects').select('id, name, status, gmail_label_id').eq('user_id', userId).eq('id', projectId).maybeSingle()
  if (error) throw error
  if (!data) throw new HttpError(404, 'not_found', 'That project does not exist any more.')
  return data as ProjectRow
}

// Labels ------------------------------------------------------------------------------------------

const labelName = (projectName: string) => `Rayons/Projects/${projectName.replace(/\//g, '∕').trim()}`

async function findOrCreateLabel(google: Google, name: string, existing?: GLabel[]): Promise<string> {
  const labels = existing ?? (await google.request<{ labels: GLabel[] }>(`${GMAIL}/labels`)).labels
  const found = labels.find((label) => label.name.toLowerCase() === name.toLowerCase())
  if (found) return found.id
  // Gmail shows "A/B" nested only when "A" exists.
  const parent = name.split('/').slice(0, -1).join('/')
  if (parent && !labels.some((label) => label.name.toLowerCase() === parent.toLowerCase())) await findOrCreateLabel(google, parent, labels)
  try {
    const created = await google.request<GLabel>(`${GMAIL}/labels`, {
      method: 'POST',
      body: JSON.stringify({ name, labelListVisibility: 'labelShow', messageListVisibility: 'show' }),
    })
    labels.push(created)
    return created.id
  } catch (error) {
    // Another request created it a moment ago (two screens loading at once): use that one.
    if (!(error instanceof HttpError && error.status === 409)) throw error
    const fresh = (await google.request<{ labels: GLabel[] }>(`${GMAIL}/labels`)).labels
    const found = fresh.find((label) => label.name.toLowerCase() === name.toLowerCase())
    if (!found) throw error
    labels.push(found)
    return found.id
  }
}

export async function tagLabels(google: Google): Promise<Record<TagId, string>> {
  const cached = (google.account.tag_labels ?? {}) as Record<string, string>
  if (TAGS.every((tag) => cached[tag])) return cached as Record<TagId, string>
  const { labels } = await google.request<{ labels: GLabel[] }>(`${GMAIL}/labels`)
  const map = {} as Record<TagId, string>
  for (const tag of TAGS) {
    const name = `Rayons/${TAG_NAMES[tag]}`
    const legacy = LEGACY[tag]
    const legacyId = legacy && (labels.find((l) => l.id === cached[legacy]) ?? labels.find((l) => l.name.toLowerCase() === `rayons/${legacy}`))?.id
    if (legacyId && !labels.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      // "Rayons/admin" becomes "Rayons/Pink": same label, same mail.
      await google.request(`${GMAIL}/labels/${legacyId}`, { method: 'PATCH', body: JSON.stringify({ name }) })
      const label = labels.find((l) => l.id === legacyId)
      if (label) label.name = name
      map[tag] = legacyId
      continue
    }
    map[tag] = await findOrCreateLabel(google, name, labels)
  }
  await adminClient().from('google_accounts').update({ tag_labels: map }).eq('id', google.account.id)
  google.account.tag_labels = map
  return map
}

export async function projectLabel(google: Google, project: ProjectRow): Promise<string> {
  if (project.gmail_label_id) return project.gmail_label_id
  const id = await findOrCreateLabel(google, labelName(project.name))
  await adminClient().from('projects').update({ gmail_label_id: id }).eq('id', project.id)
  project.gmail_label_id = id
  return id
}

export async function renameProjectLabel(google: Google, project: ProjectRow) {
  if (!project.gmail_label_id) return
  await google.request(`${GMAIL}/labels/${project.gmail_label_id}`, { method: 'PATCH', body: JSON.stringify({ name: labelName(project.name) }) })
}

export async function deleteProjectLabel(google: Google, project: ProjectRow) {
  if (!project.gmail_label_id) return
  await google.request(`${GMAIL}/labels/${project.gmail_label_id}`, { method: 'DELETE' }).catch((error) => {
    if (!(error instanceof HttpError && error.status === 404)) throw error
  })
}

// Reading -----------------------------------------------------------------------------------------

const header = (part: GPart | undefined, name: string) => part?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? ''

function decodeEntities(text: string) {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}

/** `"Last, First" <a@b.c>, d@e.f` → people. */
export function parseAddresses(value: string): Person[] {
  const people: Person[] = []
  let current = ''
  let quoted = false
  let angle = false
  for (const char of value) {
    if (char === '"') quoted = !quoted
    if (char === '<') angle = true
    if (char === '>') angle = false
    if (char === ',' && !quoted && !angle) {
      people.push(parseAddress(current))
      current = ''
    } else current += char
  }
  if (current.trim()) people.push(parseAddress(current))
  return people.filter((p) => p.email)
}

function parseAddress(value: string): Person {
  const match = value.trim().match(/^(.*?)\s*<([^>]+)>$/)
  if (match) return { name: match[1].trim().replace(/^"|"$/g, '').replace(/\\"/g, '"'), email: match[2].trim() }
  return { name: '', email: value.trim() }
}

function summarize(thread: GThread, tags: Record<TagId, string>, projects: ProjectRow[]): ThreadSummary {
  const messages = (thread.messages ?? []).filter((m) => !m.labelIds?.includes('DRAFT'))
  const all = messages.length ? messages : (thread.messages ?? [])
  const first = all[0]
  const last = all[all.length - 1]
  const labels = new Set(all.flatMap((m) => m.labelIds ?? []))
  const tag = TAGS.find((t) => labels.has(tags[t])) ?? null
  const project = projects.find((p) => p.gmail_label_id && labels.has(p.gmail_label_id))
  return {
    id: thread.id,
    subject: header(first?.payload, 'Subject') || '(no subject)',
    snippet: decodeEntities(last?.snippet ?? ''),
    from: parseAddresses(header(last?.payload, 'From'))[0] ?? { name: '', email: '' },
    // Who you wrote to last (Gmail marks your own messages SENT), for the Sent list.
    to: parseAddresses(header([...all].reverse().find((m) => m.labelIds?.includes('SENT'))?.payload ?? last?.payload, 'To')),
    date: new Date(Number(last?.internalDate ?? 0)).toISOString(),
    unread: labels.has('UNREAD'),
    archived: !labels.has('INBOX'),
    spam: labels.has('SPAM'),
    tag,
    projectId: project?.id ?? null,
    messageCount: all.length,
    hasAttachments: all.some((m) => m.payload?.mimeType === 'multipart/mixed'),
    canUnsubscribe: all.some((m) => !!header(m.payload, 'List-Unsubscribe')),
  }
}

const METADATA = ['From', 'To', 'Subject', 'Date', 'List-Unsubscribe', 'List-Unsubscribe-Post'].map((h) => `metadataHeaders=${h}`).join('&')

/**
 * The conversations in a mailbox. `known` maps conversation ids the browser already has to
 * their change number: those that haven't changed come back as `{ unchanged: true }` without
 * being read again, so a refresh where little changed costs one list call instead of thirty reads.
 */
export async function listThreads(google: Google, userId: string, query: ThreadQuery, known: Record<string, string> = {}): Promise<(ThreadSummary | UnchangedThread)[]> {
  const [tags, projects] = await Promise.all([tagLabels(google), projectsOf(userId)])
  const labelIds: string[] = []
  const q: string[] = []
  let includeSpamTrash = false

  if (query.projectId) {
    const project = projects.find((p) => p.id === query.projectId)
    if (!project?.gmail_label_id) return []
    labelIds.push(project.gmail_label_id)
    q.push('-in:spam', '-in:trash')
  } else if (query.box === 'inbox') {
    labelIds.push('INBOX')
  } else if (query.box === 'spam') {
    labelIds.push('SPAM')
    includeSpamTrash = true
  } else if (query.box === 'sent') {
    labelIds.push('SENT')
  } else {
    q.push('-in:inbox', '-in:spam', '-in:trash', '-in:drafts', '-in:chats')
  }
  if (query.tag && query.tag !== 'all') labelIds.push(tags[query.tag])
  if (query.search?.trim()) q.push(query.search.trim().slice(0, 300))

  const params = new URLSearchParams({ maxResults: '30' })
  for (const id of labelIds) params.append('labelIds', id)
  if (q.length) params.set('q', q.join(' '))
  if (includeSpamTrash) params.set('includeSpamTrash', 'true')

  const list = await timed('list', google.request<{ threads?: { id: string; historyId?: string }[] }>(`${GMAIL}/threads?${params}`))
  const listed = list.threads ?? []
  const same = (t: { id: string; historyId?: string }) => !!t.historyId && known[t.id] === t.historyId
  const fetched = await timed('threads', threadsMetadata(google, listed.filter((t) => !same(t)).map((t) => t.id)))
  const byId = new Map(fetched.map((t) => [t.id, t]))
  return listed.flatMap((t): (ThreadSummary | UnchangedThread)[] => {
    if (same(t)) return [{ id: t.id, historyId: t.historyId!, unchanged: true }]
    const thread = byId.get(t.id)
    if (!thread?.messages?.length) return []
    return [{ ...summarize(thread, tags, projects), historyId: thread.historyId ?? t.historyId }]
  })
}

/**
 * Thread metadata for many threads, in batches of 15 (one HTTP request each). Gmail allows
 * about 25 thread reads a second per person, so bigger batches get refused; any that are,
 * are fetched again on their own after a short pause, a few at a time.
 */
const BATCH_SIZE = 15

async function threadsMetadata(google: Google, ids: string[]): Promise<GThread[]> {
  const path = (id: string) => `/gmail/v1/users/me/threads/${id}?format=metadata&${METADATA}`
  const results: (GThread | null)[] = ids.map(() => null)
  for (let start = 0; start < ids.length; start += BATCH_SIZE) {
    const chunk = ids.slice(start, start + BATCH_SIZE)
    try {
      const answers = await google.batch<GThread>('gmail/v1', chunk.map(path))
      answers.forEach((answer, i) => (results[start + i] = answer))
    } catch (error) {
      console.warn('Batch failed, falling back to single requests', error)
    }
  }
  const missing = ids.map((id, index) => (results[index] ? null : { id, index })).filter((x): x is { id: string; index: number } => x !== null)
  if (missing.length) await new Promise((resolve) => setTimeout(resolve, 600))
  await inParallel(missing, 3, async ({ id, index }) => {
    results[index] = await google.request<GThread>(`${GMAIL}/threads/${id}?format=metadata&${METADATA}`)
  })
  return results.filter((t): t is GThread => t !== null)
}

function decodeBody(part: GPart): string {
  if (!part.body?.data) return ''
  const bytes = Buffer.from(part.body.data, 'base64url')
  const charset = header(part, 'Content-Type').match(/charset="?([^";\s]+)/i)?.[1] ?? 'utf-8'
  try {
    return new TextDecoder(charset).decode(bytes)
  } catch {
    return new TextDecoder('utf-8').decode(bytes)
  }
}

function htmlToText(html: string) {
  return decodeEntities(
    html
      .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|tr|h\d|li)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function toMessage(message: GMessage): Message {
  let text = ''
  let html = ''
  const attachments: Attachment[] = []
  const walk = (part: GPart) => {
    const disposition = header(part, 'Content-Disposition').toLowerCase()
    if (part.filename && part.body?.attachmentId) {
      // Inline pictures referenced by the HTML (logos, signatures) aren't listed as attachments,
      // nor are forwarded mails and calendar invitations.
      const notAFile = /^(message\/rfc822|text\/calendar|application\/ics)$/i.test(part.mimeType) || /\.(eml|ics)$/i.test(part.filename)
      if (!notAFile && !(disposition.startsWith('inline') && header(part, 'Content-ID'))) {
        attachments.push({ id: part.body.attachmentId, messageId: message.id, filename: part.filename, mimeType: part.mimeType, size: part.body.size })
      }
      return
    }
    if (part.mimeType === 'text/plain' && !text && !disposition.startsWith('attachment')) text = decodeBody(part)
    else if (part.mimeType === 'text/html' && !html && !disposition.startsWith('attachment')) html = decodeBody(part)
    for (const child of part.parts ?? []) walk(child)
  }
  walk(message.payload)
  const payload = message.payload
  return {
    id: message.id,
    threadId: message.threadId,
    from: parseAddresses(header(payload, 'From'))[0] ?? { name: '', email: '' },
    to: parseAddresses(header(payload, 'To')),
    cc: parseAddresses(header(payload, 'Cc')),
    date: new Date(Number(message.internalDate)).toISOString(),
    snippet: decodeEntities(message.snippet ?? ''),
    text: text || htmlToText(html),
    html: html || undefined,
    attachments,
    messageIdHeader: header(payload, 'Message-ID') || header(payload, 'Message-Id') || undefined,
    references: header(payload, 'References') || undefined,
  }
}

export async function getThread(google: Google, userId: string, id: string): Promise<Thread> {
  const [thread, tags, projects] = await Promise.all([google.request<GThread>(`${GMAIL}/threads/${encodeURIComponent(id)}?format=full`), tagLabels(google), projectsOf(userId)])
  const messages = (thread.messages ?? []).filter((m) => !m.labelIds?.includes('DRAFT')).map(toMessage)
  return { ...summarize(thread, tags, projects), messages }
}

// Changing ----------------------------------------------------------------------------------------

export async function modifyThread(google: Google, id: string, add: string[], remove: string[]) {
  await google.request(`${GMAIL}/threads/${encodeURIComponent(id)}/modify`, {
    method: 'POST',
    body: JSON.stringify({ addLabelIds: add, removeLabelIds: remove.filter((label) => !add.includes(label)) }),
  })
}

export async function setTag(google: Google, id: string, tag: TagId | null) {
  const tags = await tagLabels(google)
  const colour = tag && TAGS.includes(tag) ? tag : null
  await modifyThread(google, id, colour ? [tags[colour]] : [], Object.values(tags))
}

/** Puts a thread in one project (or none), returning the projects whose numbers changed. */
export async function setProject(google: Google, userId: string, id: string, projectId: string | null) {
  const projects = await projectsOf(userId)
  const target = projectId ? projects.find((p) => p.id === projectId) : undefined
  if (projectId && !target) throw new HttpError(404, 'not_found', 'That project does not exist any more.')
  const add = target ? [await projectLabel(google, target)] : []
  const others = projects.filter((p) => p.gmail_label_id && p.id !== projectId)
  const thread = await google.request<GThread>(`${GMAIL}/threads/${encodeURIComponent(id)}?format=minimal`)
  const labels = new Set((thread.messages ?? []).flatMap((m) => m.labelIds ?? []))
  const previous = others.filter((p) => labels.has(p.gmail_label_id!))
  await modifyThread(google, id, add, previous.map((p) => p.gmail_label_id!))
  return [...previous.map((p) => p.id), ...(target ? [target.id] : [])]
}

export async function projectOfThread(google: Google, userId: string, id: string) {
  const projects = (await projectsOf(userId)).filter((p) => p.gmail_label_id)
  if (!projects.length) return null
  const thread = await google.request<GThread>(`${GMAIL}/threads/${encodeURIComponent(id)}?format=minimal`)
  const labels = new Set((thread.messages ?? []).flatMap((m) => m.labelIds ?? []))
  return projects.find((p) => labels.has(p.gmail_label_id!))?.id ?? null
}

async function threadIdsWithLabels(google: Google, labelIds: string[], limit = 500) {
  const ids: string[] = []
  let pageToken: string | undefined
  do {
    const params = new URLSearchParams({ maxResults: '100' })
    for (const id of labelIds) params.append('labelIds', id)
    if (pageToken) params.set('pageToken', pageToken)
    const page = await google.request<{ threads?: { id: string }[]; nextPageToken?: string }>(`${GMAIL}/threads?${params}`)
    ids.push(...(page.threads ?? []).map((t) => t.id))
    pageToken = page.nextPageToken
  } while (pageToken && ids.length < limit)
  return ids
}

/**
 * Gives every conversation in a project the project's tag (or none): a project and what's in
 * it share one tag. Only conversations that differ are changed. Returns how many changed.
 */
export async function setProjectMailTag(google: Google, project: ProjectRow, tag: TagId | null) {
  if (!project.gmail_label_id) return 0
  const tags = await tagLabels(google)
  const label = project.gmail_label_id
  let ids: string[]
  if (tag) {
    const [all, already] = await Promise.all([threadIdsWithLabels(google, [label]), threadIdsWithLabels(google, [label, tags[tag]])])
    const done = new Set(already)
    ids = all.filter((id) => !done.has(id))
  } else {
    ids = [...new Set((await inParallel(TAGS, 4, (t) => threadIdsWithLabels(google, [label, tags[t]]))).flat())]
  }
  await inParallel(ids, 5, (id) => modifyThread(google, id, tag ? [tags[tag]] : [], Object.values(tags)))
  return ids.length
}

/** Archiving a project archives its conversations too. */
export async function archiveProjectMail(google: Google, project: ProjectRow) {
  if (!project.gmail_label_id) return
  const ids = await threadIdsWithLabels(google, [project.gmail_label_id, 'INBOX'])
  await inParallel(ids, 5, (id) => modifyThread(google, id, [], ['INBOX']))
}

/** Tags in use and unread conversations in a project's mail. */
export async function projectMailStats(google: Google, project: ProjectRow) {
  if (!project.gmail_label_id) return { tags: [] as TagId[], unread: 0 }
  const tags = await tagLabels(google)
  const label = project.gmail_label_id
  const [present, unread] = await Promise.all([
    inParallel(TAGS, 4, async (tag) => {
      const page = await google.request<{ threads?: unknown[] }>(`${GMAIL}/threads?maxResults=1&labelIds=${label}&labelIds=${tags[tag]}`)
      return page.threads?.length ? tag : null
    }),
    threadIdsWithLabels(google, [label, 'UNREAD'], 100),
  ])
  return { tags: present.filter((t): t is TagId => t !== null), unread: unread.length }
}

export async function projectAttachments(google: Google, project: ProjectRow): Promise<ProjectFile[]> {
  if (!project.gmail_label_id) return []
  const list = await google.request<{ threads?: { id: string }[] }>(`${GMAIL}/threads?maxResults=30&labelIds=${project.gmail_label_id}&q=${encodeURIComponent('has:attachment -in:trash -in:spam')}`)
  const threads = await inParallel(list.threads ?? [], 5, (t) => google.request<GThread>(`${GMAIL}/threads/${t.id}?format=full`))
  return threads.flatMap((thread) =>
    (thread.messages ?? []).map(toMessage).flatMap((message) =>
      message.attachments.map((attachment) => ({
        id: `${message.id}:${attachment.id}`,
        projectId: project.id,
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
}

export async function attachment(google: Google, messageId: string, attachmentId: string) {
  const body = await google.request<{ data: string; size: number }>(`${GMAIL}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`)
  return Buffer.from(body.data, 'base64url')
}

// Sending -----------------------------------------------------------------------------------------

const encodeWord = (text: string) => (/^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`)
const address = (p: Person) => {
  if (!/^[^\s@<>,"]+@[^\s@<>,"]+$/.test(p.email)) throw new HttpError(400, 'bad_address', `"${p.email}" is not an email address.`)
  const name = p.name?.replace(/["\\\r\n]/g, '').trim()
  if (!name) return p.email
  // "Doe, Jane" needs quotes; names outside ASCII are encoded instead.
  return /^[\x20-\x7e]*$/.test(name) ? `"${name}" <${p.email}>` : `${encodeWord(name)} <${p.email}>`
}

const base64Lines = (data: string) => data.replace(/.{76}/g, '$&\r\n')
const textBase64 = (text: string) => base64Lines(Buffer.from(text, 'utf8').toString('base64'))
const boundary = (kind: string) => `rayons_${kind}_${randomUUID().replace(/-/g, '')}`

// "rapport été.pdf" → filename="rapport ete.pdf"; filename*=UTF-8''rapport%20%C3%A9t%C3%A9.pdf (RFC 2231).
function filenameParams(name: string) {
  const clean = name.replace(/[\r\n"\\/]/g, '').trim().slice(0, 200) || 'file'
  const ascii = clean.normalize('NFKD').replace(/[^\x20-\x7e]/g, '')
  if (ascii === clean) return { type: `name="${clean}"`, disposition: `filename="${clean}"` }
  const encoded = encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  return { type: `name="${ascii || 'file'}"`, disposition: `filename="${ascii || 'file'}"; filename*=UTF-8''${encoded}` }
}

/** Checks what the browser sent: at most 10 files, real base64, a plausible type. */
function outgoingFiles(files: unknown): OutgoingFile[] {
  if (files === undefined) return []
  if (!Array.isArray(files) || files.length > 10) throw new HttpError(400, 'bad_attachment', 'Attach at most 10 files.')
  return files.map((file: Partial<OutgoingFile>) => {
    if (typeof file?.filename !== 'string' || typeof file.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(file.data)) {
      throw new HttpError(400, 'bad_attachment', 'One of the files could not be read.')
    }
    const mimeType = typeof file.mimeType === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(file.mimeType) ? file.mimeType.toLowerCase() : 'application/octet-stream'
    return { filename: file.filename, mimeType, size: Math.floor((file.data.length * 3) / 4), data: file.data }
  })
}

/**
 * The message as MIME: text and HTML side by side (multipart/alternative), pictures that
 * were pasted into the editor sent along as inline parts (multipart/related), like Gmail does,
 * and attached files around it all (multipart/mixed).
 */
function mimeMessage(text: string, html: string | undefined, files: OutgoingFile[]): { headers: string[]; body: string } {
  const message = mimeBody(text, html)
  if (!files.length) return message
  const mixed = boundary('mixed')
  const parts = files.map((file) => {
    const names = filenameParams(file.filename)
    return [
      `--${mixed}`,
      `Content-Type: ${file.mimeType}; ${names.type}`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; ${names.disposition}`,
      '',
      base64Lines(file.data),
    ].join('\r\n')
  })
  return {
    headers: [`Content-Type: multipart/mixed; boundary="${mixed}"`],
    body: [`--${mixed}`, ...message.headers, '', message.body, ...parts, `--${mixed}--`, ''].join('\r\n'),
  }
}

function mimeBody(text: string, html?: string): { headers: string[]; body: string } {
  const textPart = ['Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', textBase64(text)].join('\r\n')
  if (!html) return { headers: ['Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64'], body: textBase64(text) }

  const images: { cid: string; type: string; data: string }[] = []
  const withCids = html.replace(/src="data:(image\/(?:png|jpe?g|gif|webp));base64,([A-Za-z0-9+/=\s]+)"/gi, (_match, type: string, data: string) => {
    const cid = `image${images.length + 1}.${randomUUID()}@rayons`
    images.push({ cid, type: type.toLowerCase(), data: data.replace(/\s+/g, '') })
    return `src="cid:${cid}"`
  })
  const document =
    '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
    `<div dir="ltr" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5">${withCids.replace(/<img /g, '<img style="max-width:100%;height:auto" ')}</div>` +
    '</body></html>'
  const htmlPart = ['Content-Type: text/html; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', textBase64(document)].join('\r\n')

  let rich = htmlPart
  if (images.length) {
    const related = boundary('related')
    rich = [
      `Content-Type: multipart/related; boundary="${related}"`,
      '',
      `--${related}`,
      htmlPart,
      ...images.map((image, index) =>
        [
          `--${related}`,
          `Content-Type: ${image.type}`,
          'Content-Transfer-Encoding: base64',
          `Content-ID: <${image.cid}>`,
          `Content-Disposition: inline; filename="image${index + 1}.${image.type.split('/')[1].replace('jpeg', 'jpg')}"`,
          '',
          base64Lines(image.data),
        ].join('\r\n'),
      ),
      `--${related}--`,
    ].join('\r\n')
  }
  const alternative = boundary('alt')
  return {
    headers: [`Content-Type: multipart/alternative; boundary="${alternative}"`],
    body: [`--${alternative}`, textPart, `--${alternative}`, rich, `--${alternative}--`, ''].join('\r\n'),
  }
}

export async function send(google: Google, draft: Draft) {
  const bcc = draft.bcc ?? []
  if (!draft.to.length && !draft.cc.length && !bcc.length) throw new HttpError(400, 'bad_address', 'Add at least one recipient.')
  const headers = [
    `From: ${address({ name: google.account.name ?? '', email: google.account.email })}`,
    ...(draft.to.length ? [`To: ${draft.to.map(address).join(', ')}`] : []),
    ...(draft.cc.length ? [`Cc: ${draft.cc.map(address).join(', ')}`] : []),
    // Gmail delivers to Bcc and takes the header out of what others receive.
    ...(bcc.length ? [`Bcc: ${bcc.map(address).join(', ')}`] : []),
    `Subject: ${encodeWord(draft.subject.replace(/[\r\n]+/g, ' '))}`,
    'MIME-Version: 1.0',
  ]
  let threadId: string | undefined
  if (draft.threadId) {
    // Thread the reply properly: read the ids from Gmail rather than trusting the browser.
    const thread = await google.request<GThread>(`${GMAIL}/threads/${encodeURIComponent(draft.threadId)}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References`)
    const last = thread.messages?.[thread.messages.length - 1]
    const messageId = header(last?.payload, 'Message-ID')
    if (messageId) {
      headers.push(`In-Reply-To: ${messageId}`, `References: ${[header(last?.payload, 'References'), messageId].filter(Boolean).join(' ')}`)
    }
    threadId = thread.id
  }
  const mime = mimeMessage(draft.text ?? '', draft.html, outgoingFiles(draft.attachments))
  const raw = Buffer.from(`${[...headers, ...mime.headers].join('\r\n')}\r\n\r\n${mime.body}`).toString('base64url')
  await google.request(`${GMAIL}/messages/send`, { method: 'POST', body: JSON.stringify({ raw, threadId }) })
}

// Unsubscribing -----------------------------------------------------------------------------------

/**
 * RFC 8058 one-click when the sender supports it (we POST for you). Otherwise the
 * unsubscribe page or a mailto: link for the person to finish.
 */
export async function unsubscribe(google: Google, id: string): Promise<{ done: true } | { open: string }> {
  const thread = await google.request<GThread>(`${GMAIL}/threads/${encodeURIComponent(id)}?format=metadata&metadataHeaders=List-Unsubscribe&metadataHeaders=List-Unsubscribe-Post`)
  const message = [...(thread.messages ?? [])].reverse().find((m) => header(m.payload, 'List-Unsubscribe'))
  if (!message) throw new HttpError(400, 'no_unsubscribe', 'This sender did not include a way to unsubscribe.')
  const links = [...header(message.payload, 'List-Unsubscribe').matchAll(/<([^>]+)>/g)].map((m) => m[1].trim())
  const https = links.find((link) => link.startsWith('https://'))
  const oneClick = /List-Unsubscribe=One-Click/i.test(header(message.payload, 'List-Unsubscribe-Post'))
  if (https && oneClick && (await isPublicHttps(new URL(https)))) {
    const response = await fetch(https, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    }).catch(() => null)
    if (response && response.status < 400) return { done: true }
  }
  const page = https ?? links.find((link) => link.startsWith('http://'))
  if (page) return { open: page }
  const mailto = links.find((link) => link.startsWith('mailto:'))
  if (mailto) return { open: mailto }
  throw new HttpError(400, 'no_unsubscribe', 'This sender did not include a way to unsubscribe.')
}
