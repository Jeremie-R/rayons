import { Browser } from '@capacitor/browser'
import { looksLikeHtml } from './html'
import { isNative } from './native'

// Links in event descriptions and places: found in plain text, shown as small chips with a
// readable label made from the address itself (nothing is fetched: visiting a link to read its
// title could act on it, like accepting an invitation or using a one-time sign-in).

/** http(s) addresses and bare www. ones, up to the first space or closing bracket. */
const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"'()[\]{}]+/gi
const TRAILING = /[.,;:!?…]+$/

export type Piece = string | { url: string }

/** "See https://x.org/a." → ["See ", {url: "https://x.org/a"}, "."]. */
export function splitLinks(text: string): Piece[] {
  const pieces: Piece[] = []
  let last = 0
  for (const match of text.matchAll(URL_PATTERN)) {
    let raw = match[0]
    const trailing = raw.match(TRAILING)?.[0] ?? ''
    raw = raw.slice(0, raw.length - trailing.length)
    const start = match.index ?? 0
    if (start > last) pieces.push(text.slice(last, start))
    pieces.push({ url: raw.startsWith('www.') ? `https://${raw}` : raw })
    last = start + raw.length
  }
  if (last < text.length) pieces.push(text.slice(last))
  return pieces
}

export const isUrl = (text: string) => /^(https?:\/\/|www\.)\S+$/i.test(text.trim())

/** Services whose addresses say nothing readable: their name instead. */
const KNOWN: [RegExp, string][] = [
  [/(^|\.)meet\.google\.com$/, 'Google Meet'],
  [/(^|\.)zoom\.us$/, 'Zoom'],
  [/(^|\.)teams\.(microsoft|live)\.com$/, 'Microsoft Teams'],
  [/(^|\.)whereby\.com$/, 'Whereby'],
  [/(^|\.)docs\.google\.com$/, 'Google Docs'],
  [/(^|\.)drive\.google\.com$/, 'Google Drive'],
  [/(^|\.)(maps\.google\.com|maps\.app\.goo\.gl)$/, 'Google Maps'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
  [/(^|\.)figma\.com$/, 'Figma'],
  [/(^|\.)calendly\.com$/, 'Calendly'],
]

/** Path parts that are ids, codes or languages rather than words. */
const meaningless = (part: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(part) || // uuid
  /^[0-9a-f]{12,}$/i.test(part) || // hex id
  /^\d{4,}$/.test(part) || // long number
  /^[a-z]{2}(-[a-z]{2})?$/i.test(part) || // en, en-GB, sv
  (part.length > 16 && /\d/.test(part) && !/[-_ ]/.test(part)) // token

const humanise = (part: string) => {
  const words = part
    .replace(/\.(html?|php|aspx?)$/i, '')
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return words ? words[0].toUpperCase() + words.slice(1) : ''
}

/**
 * A short, readable name for a link: the service or site, and (when the address has one) the
 * last meaningful words of its path. "https://www.pgsyd.se/aktiviteter/world-aids-day-2026/" →
 * { site: "pgsyd.se", detail: "World aids day 2026" }.
 */
export function linkLabel(href: string): { site: string; detail: string; host: string } {
  try {
    const url = new URL(href)
    const host = url.hostname.replace(/^www\./, '')
    const known = KNOWN.find(([pattern]) => pattern.test(host))
    if (known) return { site: known[1], detail: '', host }
    const parts = url.pathname
      .split('/')
      .map((part) => {
        try {
          return decodeURIComponent(part)
        } catch {
          return part
        }
      })
      .filter((part) => part && !meaningless(part))
    const detail = humanise(parts.at(-1) ?? '')
    return { site: host, detail: detail.length > 60 ? `${detail.slice(0, 58)}…` : detail, host }
  } catch {
    return { site: href, detail: '', host: '' }
  }
}

/** One line for places where a link can't be a link (inside a clickable card). */
export function linkText(href: string) {
  const { site, detail } = linkLabel(href)
  return detail ? `${site} · ${detail}` : site
}

/** Plain text, links included: Google sometimes stores descriptions as HTML. */
export function descriptionText(value: string) {
  if (!looksLikeHtml(value)) return value
  const doc = new DOMParser().parseFromString(value, 'text/html')
  // A link keeps its address (the chip shows it readably), not just its words.
  doc.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') ?? ''
    const words = (a.textContent ?? '').trim()
    a.replaceWith(/^https?:/i.test(href) ? (words && !isUrl(words) && words !== href ? `${words} ${href}` : href) : words)
  })
  doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'))
  doc.querySelectorAll('p, div, li, h1, h2, h3, h4, blockquote, pre').forEach((block) => block.append('\n'))
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}

/** Every plain-text link replaced by its readable name (for short previews). */
export const withShortLinks = (text: string) =>
  splitLinks(text)
    .map((piece) => (typeof piece === 'string' ? piece : linkText(piece.url)))
    .join('')

/** Opens a link outside Rayons: a new tab, or in the app, the phone's browser. */
export function openExternal(url: string) {
  if (isNative) void Browser.open({ url })
  else window.open(url, '_blank', 'noopener,noreferrer')
}
