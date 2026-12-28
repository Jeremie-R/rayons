import { createHash, randomBytes } from 'node:crypto'
import type { TagId } from '../src/lib/types.js'
import { accountFor, googleClient } from './google.js'
import { HttpError } from './http.js'
import { renameProjectLabel } from './mail.js'
import { htmlTo, toEditorHtml } from './markdown.js'
import { adminClient } from './supabase.js'

// An outside assistant (the person's own AI) reads their projects and notes, and writes them
// when its key allows: api/assistant. Projects and notes only; never mail, events or Google
// tokens. Keys are made in Settings → Assistant (api/assistant-keys); only a SHA-256 is kept.

export const KEY_PREFIX = 'ray_'
export const hashKey = (key: string) => createHash('sha256').update(key).digest('hex')
export const newKey = () => KEY_PREFIX + randomBytes(24).toString('base64url')
export const keyHint = (key: string) => key.slice(0, KEY_PREFIX.length + 4)

const COLOURS: TagId[] = ['pink', 'blue', 'coral', 'mint', 'yellow', 'red', 'purple', 'sky']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface Caller {
  userId: string
  keyId: string
  keyName: string
  canEdit: boolean
}

/** The person behind `Authorization: Bearer ray_…`. */
export async function assistantCaller(request: Request): Promise<Caller> {
  const header = request.headers.get('authorization') ?? ''
  const key = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim() ?? ''
  if (!key.startsWith(KEY_PREFIX)) throw new HttpError(401, 'unauthorized', 'Send your Rayons key as "Authorization: Bearer ray_…". Make one in Rayons → Settings → Assistant.')
  const db = adminClient()
  const { data, error } = await db.from('assistant_keys').select('id, user_id, name, can_edit, last_used').eq('key_hash', hashKey(key)).maybeSingle()
  if (error) throw error
  if (!data) throw new HttpError(401, 'unauthorized', 'This key is not valid any more. Make a new one in Rayons → Settings → Assistant.')
  // "Last used" to the minute is enough; skip the write otherwise.
  if (!data.last_used || Date.now() - Date.parse(data.last_used) > 60_000) {
    await db.from('assistant_keys').update({ last_used: new Date().toISOString() }).eq('id', data.id)
  }
  return { userId: data.user_id, keyId: data.id, keyName: data.name, canEdit: data.can_edit }
}

const requireEdit = (caller: Caller) => {
  if (!caller.canEdit) throw new HttpError(403, 'read_only', 'This key can only read. Turn on “Allow editing” for it in Rayons → Settings → Assistant.')
}

// Shapes ------------------------------------------------------------------------------------------

export type Format = 'markdown' | 'text' | 'html'

interface ProjectRow {
  id: string
  name: string
  notes: string
  status: 'active' | 'archived'
  tag: string | null
  created_at: string
  updated_at: string
  archived_at: string | null
}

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

const PROJECT_COLUMNS = 'id, name, notes, status, tag, created_at, updated_at, archived_at'
const NOTE_COLUMNS = 'id, title, body, colour, project_id, pinned, created_at, updated_at'

const asFormat = (html: string, format: Format) => (format === 'html' ? html : htmlTo(html, format))

const project = (row: ProjectRow, format: Format) => ({
  id: row.id,
  name: row.name,
  notes: asFormat(row.notes, format),
  colour: row.tag,
  status: row.status,
  created_at: row.created_at,
  updated_at: row.updated_at,
  archived_at: row.archived_at,
})

const note = (row: NoteRow, format: Format) => ({
  id: row.id,
  title: row.title,
  body: asFormat(row.body, format),
  colour: row.colour,
  project_id: row.project_id,
  pinned: row.pinned,
  created_at: row.created_at,
  updated_at: row.updated_at,
})

export const parseFormat = (value: string | null): Format => {
  if (!value || value === 'markdown') return 'markdown'
  if (value === 'text' || value === 'html') return value
  throw new HttpError(400, 'bad_request', 'format is markdown, text or html.')
}

// Input -------------------------------------------------------------------------------------------

type Input = Record<string, unknown>

const text = (input: Input, name: string, max: number, options: { required?: boolean; min?: number } = {}) => {
  const value = input[name]
  if (value === undefined || value === null) {
    if (options.required) throw new HttpError(400, 'bad_request', `${name} is required.`)
    return undefined
  }
  if (typeof value !== 'string') throw new HttpError(400, 'bad_request', `${name} must be a string.`)
  if (value.length > max) throw new HttpError(400, 'bad_request', `${name} is too long (at most ${max} characters).`)
  if (options.min && value.trim().length < options.min) throw new HttpError(400, 'bad_request', `${name} can’t be empty.`)
  return value
}

const colourOf = (input: Input): TagId | null | undefined => {
  if (!('colour' in input)) return undefined
  if (input.colour === null) return null
  if (COLOURS.includes(input.colour as TagId)) return input.colour as TagId
  throw new HttpError(400, 'bad_request', `colour is one of ${COLOURS.join(', ')}, or null.`)
}

/** Markdown, plain text or simple HTML in, the editor's HTML out. */
const richText = (input: Input, name: string, max: number) => {
  const value = text(input, name, max)
  if (value === undefined) return undefined
  const html = toEditorHtml(value)
  if (html.length > 20_000) throw new HttpError(400, 'bad_request', `${name} is too long.`)
  return html
}

const only = (input: Input, allowed: string[]) => {
  const unknown = Object.keys(input).filter((key) => !allowed.includes(key))
  if (unknown.length) throw new HttpError(400, 'bad_request', `Unknown field: ${unknown.join(', ')}. Allowed: ${allowed.join(', ')}.`)
}

// Projects ----------------------------------------------------------------------------------------

async function projectRow(caller: Caller, id: string) {
  if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'No such project.')
  const { data, error } = await adminClient().from('projects').select(PROJECT_COLUMNS).eq('user_id', caller.userId).eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new HttpError(404, 'not_found', 'No such project.')
  return data as ProjectRow
}

export async function listProjects(caller: Caller, status: string | null, format: Format) {
  let query = adminClient().from('projects').select(PROJECT_COLUMNS).eq('user_id', caller.userId).order('updated_at', { ascending: false })
  if (status === 'active' || status === 'archived') query = query.eq('status', status)
  else if (status && status !== 'all') throw new HttpError(400, 'bad_request', 'status is active, archived or all.')
  const { data, error } = await query
  if (error) throw error
  return { projects: (data as ProjectRow[]).map((row) => project(row, format)) }
}

export async function getProject(caller: Caller, id: string, format: Format) {
  const row = await projectRow(caller, id)
  const { data, error } = await adminClient().from('notes').select(NOTE_COLUMNS).eq('user_id', caller.userId).eq('project_id', id).order('updated_at', { ascending: false })
  if (error) throw error
  return { ...project(row, format), sticky_notes: (data as NoteRow[]).map((n) => note(n, format)) }
}

export async function createProject(caller: Caller, input: Input, format: Format) {
  requireEdit(caller)
  only(input, ['name', 'notes', 'colour'])
  const name = text(input, 'name', 200, { required: true, min: 1 })!.trim()
  const notes = richText(input, 'notes', 20_000) ?? ''
  const { data, error } = await adminClient()
    .from('projects')
    .insert({ user_id: caller.userId, name, notes, tag: colourOf(input) ?? null })
    .select(PROJECT_COLUMNS)
    .single()
  if (error) throw error
  return project(data as ProjectRow, format)
}

export async function updateProject(caller: Caller, id: string, input: Input, format: Format) {
  requireEdit(caller)
  only(input, ['name', 'notes'])
  const before = await projectRow(caller, id)
  const patch: Partial<ProjectRow> = {}
  const name = text(input, 'name', 200, { min: 1 })
  if (name !== undefined) patch.name = name.trim()
  const notes = richText(input, 'notes', 20_000)
  if (notes !== undefined) patch.notes = notes
  if (!Object.keys(patch).length) return project(before, format)
  const { data, error } = await adminClient().from('projects').update(patch).eq('user_id', caller.userId).eq('id', id).select(`${PROJECT_COLUMNS}, gmail_label_id`).single()
  if (error) throw error
  // A project is also a Gmail label ("Rayons/Projects/<name>"): keep its name in step.
  if (patch.name && patch.name !== before.name && data.gmail_label_id) {
    try {
      await renameProjectLabel(googleClient(await accountFor(caller.userId)), { id, name: patch.name, status: data.status, gmail_label_id: data.gmail_label_id })
    } catch (failure) {
      console.warn('Could not rename the Gmail label of a project renamed by an assistant', failure)
    }
  }
  return project(data as ProjectRow, format)
}

// Notes -------------------------------------------------------------------------------------------

async function noteRow(caller: Caller, id: string) {
  if (!UUID.test(id)) throw new HttpError(404, 'not_found', 'No such note.')
  const { data, error } = await adminClient().from('notes').select(NOTE_COLUMNS).eq('user_id', caller.userId).eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new HttpError(404, 'not_found', 'No such note.')
  return data as NoteRow
}

export async function listNotes(caller: Caller, params: URLSearchParams, format: Format) {
  const projectId = params.get('project_id')
  const pinned = params.get('pinned')
  const q = params.get('q')?.trim().toLowerCase()
  const limit = Math.min(Math.max(Number(params.get('limit')) || 100, 1), 500)
  let query = adminClient().from('notes').select(NOTE_COLUMNS).eq('user_id', caller.userId).order('updated_at', { ascending: false })
  if (projectId) {
    if (!UUID.test(projectId)) throw new HttpError(400, 'bad_request', 'Unknown project_id.')
    query = query.eq('project_id', projectId)
  }
  if (pinned === 'true' || pinned === 'false') query = query.eq('pinned', pinned === 'true')
  // Searching reads the words, not the HTML around them, so it filters after converting.
  const { data, error } = await query.limit(q ? 2000 : limit)
  if (error) throw error
  let rows = data as NoteRow[]
  if (q) {
    const words = q.split(/\s+/)
    rows = rows.filter((row) => {
      const haystack = `${row.title}\n${htmlTo(row.body, 'text')}`.toLowerCase()
      return words.every((word) => haystack.includes(word))
    })
  }
  return { notes: rows.slice(0, limit).map((row) => note(row, format)) }
}

export async function getNote(caller: Caller, id: string, format: Format) {
  return note(await noteRow(caller, id), format)
}

/** In a project, a note takes the project's colour (src/lib/linking.ts). */
async function projectColour(caller: Caller, projectId: string | null | undefined) {
  if (!projectId) return undefined
  return (await projectRow(caller, projectId)).tag
}

const projectIdOf = (input: Input): string | null | undefined => {
  if (!('project_id' in input)) return undefined
  if (input.project_id === null) return null
  if (typeof input.project_id === 'string' && UUID.test(input.project_id)) return input.project_id
  throw new HttpError(400, 'bad_request', 'project_id must be a project id, or null.')
}

const pinnedOf = (input: Input) => {
  if (!('pinned' in input)) return undefined
  if (typeof input.pinned !== 'boolean') throw new HttpError(400, 'bad_request', 'pinned must be true or false.')
  return input.pinned
}

const NOTE_FIELDS = ['title', 'body', 'colour', 'project_id', 'pinned']

export async function createNote(caller: Caller, input: Input, format: Format) {
  requireEdit(caller)
  only(input, NOTE_FIELDS)
  const title = (text(input, 'title', 500) ?? '').trim()
  const body = richText(input, 'body', 20_000) ?? ''
  if (!title && !body) throw new HttpError(400, 'bad_request', 'A note needs a title or a body.')
  const projectId = projectIdOf(input) ?? null
  const fromProject = await projectColour(caller, projectId)
  const { data, error } = await adminClient()
    .from('notes')
    .insert({ user_id: caller.userId, title, body, colour: fromProject ?? colourOf(input) ?? null, project_id: projectId, pinned: pinnedOf(input) ?? false })
    .select(NOTE_COLUMNS)
    .single()
  if (error) throw error
  return note(data as NoteRow, format)
}

export async function updateNote(caller: Caller, id: string, input: Input, format: Format) {
  requireEdit(caller)
  only(input, NOTE_FIELDS)
  const before = await noteRow(caller, id)
  const patch: Partial<NoteRow> = {}
  const title = text(input, 'title', 500)
  if (title !== undefined) patch.title = title.trim()
  const body = richText(input, 'body', 20_000)
  if (body !== undefined) patch.body = body
  const pinned = pinnedOf(input)
  if (pinned !== undefined) patch.pinned = pinned
  const projectId = projectIdOf(input)
  if (projectId !== undefined) patch.project_id = projectId
  const colour = colourOf(input)
  if (colour !== undefined) patch.colour = colour
  const fromProject = await projectColour(caller, projectId === undefined ? before.project_id : projectId)
  if (fromProject) patch.colour = fromProject
  if (!Object.keys(patch).length) return note(before, format)
  const { data, error } = await adminClient().from('notes').update(patch).eq('user_id', caller.userId).eq('id', id).select(NOTE_COLUMNS).single()
  if (error) throw error
  return note(data as NoteRow, format)
}

// The OpenAPI document ----------------------------------------------------------------------------

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
const errors = (...codes: number[]) =>
  Object.fromEntries(
    codes.map((code) => [
      String(code),
      {
        description: { 400: 'Bad request', 401: 'Missing, wrong or revoked key', 403: 'The key can only read', 404: 'Not found' }[code] ?? 'Error',
        content: { 'application/json': { schema: ref('Error') } },
      },
    ]),
  )
const ok = (description: string, schema: object, status = '200') => ({ [status]: { description, content: { 'application/json': { schema } } } })
const body = (schema: object) => ({ required: true, content: { 'application/json': { schema } } })
const formatParam = {
  name: 'format',
  in: 'query',
  description: 'How note text comes back. Rayons stores it as HTML; markdown (default) and text are converted.',
  schema: { type: 'string', enum: ['markdown', 'text', 'html'], default: 'markdown' },
}
const idParam = (what: string) => ({ name: 'id', in: 'path', required: true, description: `The ${what}'s id.`, schema: { type: 'string', format: 'uuid' } })
/** Said wherever text is written, as an assistant may read only the part it needs. */
const WRITE_MARKDOWN =
  'Write Markdown, not HTML: # headings, **bold**, *italic*, - bullets, 1. numbers, “- [ ] ” and “- [x] ” for checkboxes, > quotes, [links](https://…).'

const colour = { type: ['string', 'null'], enum: [...COLOURS, null], description: 'One of eight colours with no fixed meaning, or null for none.' }

export function openApi(serverUrl: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Rayons projects and notes',
      version: '1.0.0',
      description:
        'Read the projects and notes someone keeps in Rayons, and, if their key allows editing, add and change them. Mail and calendar events are not available here. ' +
        'Authenticate with "Authorization: Bearer ray_…", a key made in Rayons → Settings → Assistant. Text comes as Markdown unless `format` says otherwise. ' +
        WRITE_MARKDOWN,
    },
    servers: [{ url: serverUrl }],
    security: [{ rayonsKey: [] }],
    paths: {
      '/key': {
        get: {
          operationId: 'getKey',
          summary: 'What this key may do',
          responses: { ...ok('The key', ref('Key')), ...errors(401) },
        },
      },
      '/projects': {
        get: {
          operationId: 'listProjects',
          summary: 'List projects, most recently changed first',
          parameters: [{ name: 'status', in: 'query', schema: { type: 'string', enum: ['active', 'archived', 'all'], default: 'all' } }, formatParam],
          responses: { ...ok('Projects', { type: 'object', properties: { projects: { type: 'array', items: ref('Project') } }, required: ['projects'] }), ...errors(400, 401) },
        },
        post: {
          operationId: 'createProject',
          summary: 'Create a project (keys that allow editing)',
          parameters: [formatParam],
          requestBody: body({
            type: 'object',
            properties: { name: { type: 'string', maxLength: 200 }, notes: { type: 'string', description: WRITE_MARKDOWN }, colour },
            required: ['name'],
            additionalProperties: false,
          }),
          responses: { ...ok('The new project', ref('Project'), '201'), ...errors(400, 401, 403) },
        },
      },
      '/projects/{id}': {
        get: {
          operationId: 'getProject',
          summary: 'Get a project with its notes',
          parameters: [idParam('project'), formatParam],
          responses: { ...ok('The project', ref('ProjectWithNotes')), ...errors(401, 404) },
        },
        patch: {
          operationId: 'updateProject',
          summary: 'Rename a project or change its notes (keys that allow editing)',
          parameters: [idParam('project'), formatParam],
          requestBody: body({
            type: 'object',
            properties: { name: { type: 'string', maxLength: 200 }, notes: { type: 'string', description: `${WRITE_MARKDOWN} Replaces the project’s notes.` } },
            additionalProperties: false,
          }),
          responses: { ...ok('The project', ref('Project')), ...errors(400, 401, 403, 404) },
        },
      },
      '/notes': {
        get: {
          operationId: 'listNotes',
          summary: 'List or search notes, most recently changed first',
          parameters: [
            { name: 'q', in: 'query', description: 'Words that must all appear in the title or text.', schema: { type: 'string' } },
            { name: 'project_id', in: 'query', description: 'Only this project’s notes.', schema: { type: 'string', format: 'uuid' } },
            { name: 'pinned', in: 'query', schema: { type: 'boolean' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 500, default: 100 } },
            formatParam,
          ],
          responses: { ...ok('Notes', { type: 'object', properties: { notes: { type: 'array', items: ref('Note') } }, required: ['notes'] }), ...errors(400, 401) },
        },
        post: {
          operationId: 'createNote',
          summary: 'Add a note (keys that allow editing)',
          parameters: [formatParam],
          requestBody: body({ ...ref('NoteInput'), description: 'A title or a body is required.' }),
          responses: { ...ok('The new note', ref('Note'), '201'), ...errors(400, 401, 403, 404) },
        },
      },
      '/notes/{id}': {
        get: {
          operationId: 'getNote',
          summary: 'Get a note',
          parameters: [idParam('note'), formatParam],
          responses: { ...ok('The note', ref('Note')), ...errors(401, 404) },
        },
        patch: {
          operationId: 'updateNote',
          summary: 'Change a note (keys that allow editing). Only the fields sent change.',
          parameters: [idParam('note'), formatParam],
          requestBody: body(ref('NoteInput')),
          responses: { ...ok('The note', ref('Note')), ...errors(400, 401, 403, 404) },
        },
      },
    },
    components: {
      securitySchemes: { rayonsKey: { type: 'http', scheme: 'bearer', description: 'A Rayons key (ray_…) from Settings → Assistant.' } },
      schemas: {
        Key: {
          type: 'object',
          properties: { name: { type: 'string' }, can_edit: { type: 'boolean', description: 'False: read only; writes answer 403.' } },
          required: ['name', 'can_edit'],
        },
        Project: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            name: { type: 'string' },
            notes: { type: 'string', description: 'The project’s own notes (Markdown by default).' },
            colour,
            status: { type: 'string', enum: ['active', 'archived'] },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
            archived_at: { type: ['string', 'null'], format: 'date-time' },
          },
          required: ['id', 'name', 'notes', 'colour', 'status', 'created_at', 'updated_at', 'archived_at'],
        },
        ProjectWithNotes: {
          allOf: [ref('Project'), { type: 'object', properties: { sticky_notes: { type: 'array', items: ref('Note') } }, required: ['sticky_notes'] }],
        },
        Note: {
          type: 'object',
          description: 'A short note, like a sticky note. In a project it has the project’s colour.',
          properties: {
            id: { type: 'string', format: 'uuid' },
            title: { type: 'string' },
            body: { type: 'string', description: 'Markdown by default.' },
            colour,
            project_id: { type: ['string', 'null'], format: 'uuid' },
            pinned: { type: 'boolean' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
          },
          required: ['id', 'title', 'body', 'colour', 'project_id', 'pinned', 'created_at', 'updated_at'],
        },
        NoteInput: {
          type: 'object',
          properties: {
            title: { type: 'string', maxLength: 500 },
            body: { type: 'string', description: `${WRITE_MARKDOWN} Replaces the note’s text.` },
            colour: { ...colour, description: 'Ignored when the note is in a coloured project: it takes the project’s.' },
            project_id: { type: ['string', 'null'], format: 'uuid' },
            pinned: { type: 'boolean' },
          },
          additionalProperties: false,
        },
        Error: {
          type: 'object',
          properties: { error: { type: 'string', examples: ['unauthorized', 'read_only', 'not_found', 'bad_request'] }, message: { type: 'string' } },
          required: ['error', 'message'],
        },
      },
    },
  }
}
