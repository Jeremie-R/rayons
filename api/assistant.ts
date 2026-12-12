import * as assistant from '../server/assistant.js'
import { handle, HttpError, json, readJson } from '../server/http.js'

// The assistant API: an outside AI reads (and, when its key allows, writes) projects and notes.
// /api/assistant/openapi.json describes it (no key needed); everything else wants
// "Authorization: Bearer ray_…". See server/assistant.ts.
//
// One function serves every path under /api/assistant/: vercel.json rewrites them here (with
// the path in `__path`), and the dev server falls back to this file.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
}

/** Keys are sent as a header, never as cookies, so any site may call this. */
const withCors = (response: Response) => {
  for (const [name, value] of Object.entries(CORS)) response.headers.set(name, value)
  return response
}

function route(request: Request) {
  const url = new URL(request.url)
  // The dev server passes paths without "/api" (where its middleware is mounted).
  const rewritten = url.searchParams.get('__path')
  url.searchParams.delete('__path')
  const path = (rewritten ?? url.pathname.replace(/^(\/api)?\/assistant\/?/, '')).replace(/^\/+|\/+$/g, '')
  return { url, segments: path ? path.split('/') : [] }
}

/** The public address of this API, for the OpenAPI document's `servers`. */
function baseUrl(request: Request, url: URL) {
  const host = request.headers.get('x-forwarded-host') ?? url.host
  const proto = request.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '')
  return `${proto}://${host}/api/assistant`
}

async function serve(request: Request) {
  const { url, segments } = route(request)
  const [resource, id, ...rest] = segments
  const method = request.method

  if (resource === 'openapi.json' && segments.length === 1 && method === 'GET') {
    return json(assistant.openApi(baseUrl(request, url)))
  }

  const caller = await assistant.assistantCaller(request)
  const format = assistant.parseFormat(url.searchParams.get('format'))
  const input = async () => {
    const body = await readJson<unknown>(request, 100_000)
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'bad_request', 'Send a JSON object.')
    return body as Record<string, unknown>
  }
  const notAllowed = () => {
    throw new HttpError(405, 'method_not_allowed', `${method} is not allowed here.`)
  }
  if (rest.length) throw new HttpError(404, 'not_found', `Unknown path “/${segments.join('/')}”. See /api/assistant/openapi.json.`)

  switch (resource) {
    case 'key':
      if (id || method !== 'GET') return notAllowed()
      return json({ name: caller.keyName, can_edit: caller.canEdit })
    case 'projects':
      if (!id) {
        if (method === 'GET') return json(await assistant.listProjects(caller, url.searchParams.get('status'), format))
        if (method === 'POST') return json(await assistant.createProject(caller, await input(), format), 201)
        return notAllowed()
      }
      if (method === 'GET') return json(await assistant.getProject(caller, id, format))
      if (method === 'PATCH') return json(await assistant.updateProject(caller, id, await input(), format))
      return notAllowed()
    case 'notes':
      if (!id) {
        if (method === 'GET') return json(await assistant.listNotes(caller, url.searchParams, format))
        if (method === 'POST') return json(await assistant.createNote(caller, await input(), format), 201)
        return notAllowed()
      }
      if (method === 'GET') return json(await assistant.getNote(caller, id, format))
      if (method === 'PATCH') return json(await assistant.updateNote(caller, id, await input(), format))
      return notAllowed()
    default:
      throw new HttpError(404, 'not_found', `Unknown path “/${segments.join('/')}”. See /api/assistant/openapi.json.`)
  }
}

const run = (request: Request) => handle(request, serve).then((r) => { r.headers.set('X-Debug-Url', request.url); return withCors(r) })

export const GET = run
export const POST = run
export const PATCH = run
export const OPTIONS = () => withCors(new Response(null, { status: 204 }))
