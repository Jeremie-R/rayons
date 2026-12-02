import { createHash, randomBytes } from 'node:crypto'
import { listEvents } from '../server/calendar.js'
import { accountFor, GMAIL, googleClient } from '../server/google.js'
import { handle, HttpError, json, preflight, readJson } from '../server/http.js'
import { adminClient, requireUser } from '../server/supabase.js'

// The Android app's home-screen widgets: the unread count and today's events.
//
// Widgets run while the app is closed, so they can't use the app's sign-in (Supabase refresh
// tokens are single-use; sharing one would sign the app out). Instead the signed-in app asks
// for a device key here ('register'), keeps it on the phone, and the widgets send it as
// "Authorization: Device <key>". Only a hash of the key is stored; signing out forgets it.

type Body =
  | { action: 'register' }
  | { action: 'unregister'; token: string }
  | { action: 'today'; from: string; to: string }

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

async function deviceUser(request: Request) {
  const header = request.headers.get('authorization') ?? ''
  const token = header.startsWith('Device ') ? header.slice('Device '.length).trim() : ''
  if (!token) throw new HttpError(401, 'signed_out', 'Open Rayons to sign in.')
  const db = adminClient()
  const { data, error } = await db.from('device_tokens').select('id, user_id').eq('token_hash', hash(token)).maybeSingle()
  if (error) throw error
  if (!data) throw new HttpError(401, 'signed_out', 'Open Rayons to sign in.')
  await db.from('device_tokens').update({ last_used: new Date().toISOString() }).eq('id', data.id)
  return data.user_id as string
}

const validTime = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value))

export const OPTIONS = preflight

export function POST(request: Request) {
  return handle(request, async () => {
    const body = await readJson<Body>(request)
    switch (body.action) {
      case 'register': {
        const user = await requireUser(request)
        const token = randomBytes(32).toString('base64url')
        const { error } = await adminClient().from('device_tokens').insert({ user_id: user.id, token_hash: hash(token) })
        if (error) throw error
        return json({ token })
      }
      case 'unregister': {
        const user = await requireUser(request)
        if (typeof body.token === 'string') await adminClient().from('device_tokens').delete().eq('user_id', user.id).eq('token_hash', hash(body.token))
        return json({})
      }
      case 'today': {
        if (!validTime(body.from) || !validTime(body.to)) throw new HttpError(400, 'bad_request', 'Unknown dates.')
        const google = googleClient(await accountFor(await deviceUser(request)))
        // Google Calendar wants full RFC 3339 times (with seconds); "…T00:00+01:00" is refused,
        // and a refused calendar reads as empty. So: the same instants, written out in full.
        const from = new Date(body.from).toISOString()
        const to = new Date(body.to).toISOString()
        const [inbox, events] = await Promise.all([google.request<{ threadsUnread?: number }>(`${GMAIL}/labels/INBOX`), listEvents(google, from, to)])
        return json({
          unread: inbox.threadsUnread ?? 0,
          events: events.map((event) => ({ title: event.title, start: event.start, end: event.end, allDay: event.allDay, colour: event.tag })),
        })
      }
      default:
        throw new HttpError(400, 'bad_request', 'Unknown action.')
    }
  })
}
