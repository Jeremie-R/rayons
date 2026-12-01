import type { EventDraft } from '../src/lib/types.js'
import * as calendar from '../server/calendar.js'
import { accountFor, googleClient } from '../server/google.js'
import { handle, HttpError, json, preflight, readJson } from '../server/http.js'
import { touchProjects } from '../server/projects.js'
import { requireUser } from '../server/supabase.js'

type Body =
  | { action: 'listCalendars' }
  | { action: 'listEvents'; timeMin: string; timeMax: string; projectId?: string; threadId?: string }
  | { action: 'createEvent'; draft: EventDraft; timeZone?: string }
  | { action: 'updateEvent'; id: string; patch: Partial<EventDraft>; timeZone?: string }
  | { action: 'deleteEvent'; id: string }

const validTime = (value: string) => !Number.isNaN(Date.parse(value))
const validZone = (zone?: string) => {
  if (!zone) return undefined
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return zone
  } catch {
    return undefined
  }
}

export const OPTIONS = preflight

export function POST(request: Request) {
  return handle(request, async () => {
    const user = await requireUser(request)
    const body = await readJson<Body>(request)
    const google = googleClient(await accountFor(user.id))

    switch (body.action) {
      case 'listCalendars':
        return json(await calendar.listCalendars(google))
      case 'listEvents':
        if (!validTime(body.timeMin) || !validTime(body.timeMax)) throw new HttpError(400, 'bad_request', 'Unknown dates.')
        if (body.threadId && !/^[A-Za-z0-9_-]{1,200}$/.test(body.threadId)) throw new HttpError(400, 'bad_request', 'Unknown conversation.')
        if (body.projectId && !/^[0-9a-f-]{36}$/.test(body.projectId)) throw new HttpError(400, 'bad_request', 'Unknown project.')
        return json(await calendar.listEvents(google, body.timeMin, body.timeMax, { projectId: body.projectId, threadId: body.threadId }))
      case 'createEvent': {
        const event = await calendar.createEvent(google, body.draft, validZone(body.timeZone))
        await touchProjects([event.projectId])
        return json(event)
      }
      case 'updateEvent': {
        const before = body.patch.projectId !== undefined ? await calendar.getEvent(google, body.id) : null
        const event = await calendar.updateEvent(google, body.id, body.patch, validZone(body.timeZone))
        if (before && before.projectId !== event.projectId) await touchProjects([event.projectId])
        return json({ event, previousProjectId: before?.projectId ?? event.projectId })
      }
      case 'deleteEvent':
        await calendar.deleteEvent(google, body.id)
        return json({})
      default:
        throw new HttpError(400, 'bad_request', 'Unknown action.')
    }
  })
}
