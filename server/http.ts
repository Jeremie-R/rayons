import { timingHeader, withTiming } from './timing.js'

// Small helpers shared by the api/ functions.

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code)
  }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

/**
 * The Android app runs the web app from https://localhost and calls these functions across
 * origins. Answers carry the CORS headers for it; `preflight` answers the browser's check first.
 * (Requests are authorised by their bearer token, never by cookies.)
 */
export const APP_ORIGIN = 'https://localhost'

function allowApp(request: Request, response: Response) {
  if (request.headers.get('origin') !== APP_ORIGIN) return response
  response.headers.set('Access-Control-Allow-Origin', APP_ORIGIN)
  response.headers.set('Vary', 'Origin')
  return response
}

export function preflight(request: Request) {
  if (request.headers.get('origin') !== APP_ORIGIN) return new Response(null, { status: 403 })
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': APP_ORIGIN,
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    },
  })
}

/** Turns thrown errors into JSON answers the app understands: { error, message }, and adds Server-Timing. */
export function handle(request: Request, run: (request: Request) => Promise<Response>) {
  return withTiming(async () => {
    const start = performance.now()
    let response: Response
    try {
      response = await run(request)
    } catch (error) {
      if (error instanceof HttpError) response = json({ error: error.code, message: error.message }, error.status)
      else {
        console.error(error)
        response = json({ error: 'server_error', message: 'Something went wrong on our side. Please try again.' }, 500)
      }
    }
    response.headers.set('Server-Timing', timingHeader(performance.now() - start))
    return allowApp(request, response)
  })
}

/** Reads a JSON body (POST only, JSON only, at most 2 MB unless said otherwise). */
export async function readJson<T>(request: Request, max = 2_000_000): Promise<T> {
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) throw new HttpError(415, 'bad_request', 'Expected JSON.')
  const text = await request.text()
  if (text.length > max) throw new HttpError(413, 'too_large', max > 2_000_000 ? 'That is too large to send. Try smaller or fewer pictures.' : 'That request is too large.')
  try {
    return JSON.parse(text) as T
  } catch {
    throw new HttpError(400, 'bad_request', 'Malformed JSON.')
  }
}

export function env(name: string) {
  const value = process.env[name]
  if (!value) throw new HttpError(500, 'not_configured', `The server is missing ${name}. See docs/SETUP.md.`)
  return value
}
