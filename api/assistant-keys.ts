import { hashKey, keyHint, newKey } from '../server/assistant.js'
import { handle, HttpError, json, preflight, readJson } from '../server/http.js'
import { adminClient, requireUser } from '../server/supabase.js'

// Settings → Assistant: the signed-in person makes, names, limits and revokes the keys an
// outside assistant uses on api/assistant. A new key is shown once; only its SHA-256 is kept.

type Body =
  | { action: 'list' }
  | { action: 'create'; name: string; canEdit: boolean }
  | { action: 'update'; id: string; name?: string; canEdit?: boolean }
  | { action: 'revoke'; id: string }

interface KeyRow {
  id: string
  name: string
  hint: string
  can_edit: boolean
  created_at: string
  last_used: string | null
}

const COLUMNS = 'id, name, hint, can_edit, created_at, last_used'
const UUID = /^[0-9a-f-]{36}$/
const MAX_KEYS = 20

const toKey = (row: KeyRow) => ({ id: row.id, name: row.name, hint: row.hint, canEdit: row.can_edit, createdAt: row.created_at, lastUsed: row.last_used })

const cleanName = (name: unknown) => {
  const value = typeof name === 'string' ? name.trim().slice(0, 80) : ''
  return value || 'Assistant'
}

export const OPTIONS = preflight

export function POST(request: Request) {
  return handle(request, async () => {
    const user = await requireUser(request)
    const body = await readJson<Body>(request)
    const db = adminClient()
    if ('id' in body && !UUID.test(body.id)) throw new HttpError(400, 'bad_request', 'Unknown key.')

    switch (body.action) {
      case 'list': {
        const { data, error } = await db.from('assistant_keys').select(COLUMNS).eq('user_id', user.id).order('created_at')
        if (error) throw error
        return json((data as KeyRow[]).map(toKey))
      }
      case 'create': {
        const { count } = await db.from('assistant_keys').select('id', { count: 'exact', head: true }).eq('user_id', user.id)
        if ((count ?? 0) >= MAX_KEYS) throw new HttpError(400, 'too_many', `You have ${MAX_KEYS} keys. Revoke one first.`)
        const secret = newKey()
        const { data, error } = await db
          .from('assistant_keys')
          .insert({ user_id: user.id, name: cleanName(body.name), key_hash: hashKey(secret), hint: keyHint(secret), can_edit: body.canEdit === true })
          .select(COLUMNS)
          .single()
        if (error) throw error
        return json({ key: toKey(data as KeyRow), secret })
      }
      case 'update': {
        const patch: Partial<KeyRow> = {}
        if (body.name !== undefined) patch.name = cleanName(body.name)
        if (typeof body.canEdit === 'boolean') patch.can_edit = body.canEdit
        const { data, error } = await db.from('assistant_keys').update(patch).eq('user_id', user.id).eq('id', body.id).select('id')
        if (error) throw error
        if (!data.length) throw new HttpError(404, 'not_found', 'That key was revoked.')
        return json({})
      }
      case 'revoke': {
        const { error } = await db.from('assistant_keys').delete().eq('user_id', user.id).eq('id', body.id)
        if (error) throw error
        return json({})
      }
      default:
        throw new HttpError(400, 'bad_request', 'Unknown action.')
    }
  })
}
