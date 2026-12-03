import { registerPlugin } from '@capacitor/core'
import { isNative } from './native'

// "Today, in brief": a few bullet points about what needs you, written on this device and
// nowhere else. Desktop Chrome has a built-in model (the Summarizer API, Chrome 138+); the
// Android app asks Gemini Nano through ML Kit (android/…/BriefPlugin.java). Anywhere else
// there is no model, and the home page shows no brief at all.

export type BriefStatus = 'unsupported' | 'downloadable' | 'downloading' | 'available'

// Chrome's Summarizer API (not in TypeScript's DOM types yet).
interface ChromeSummarizer {
  summarize(text: string, options?: { context?: string }): Promise<string>
  destroy?(): void
}
interface ChromeSummarizerStatic {
  availability(options?: Record<string, unknown>): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>
  create(options?: Record<string, unknown> & { monitor?: (m: EventTarget) => void }): Promise<ChromeSummarizer>
}
const chrome = () => (globalThis as { Summarizer?: ChromeSummarizerStatic }).Summarizer

/** The phone's model (ML Kit GenAI Summarization, Gemini Nano). */
interface BriefPlugin {
  availability(): Promise<{ status: BriefStatus }>
  download(): Promise<void>
  summarize(options: { text: string }): Promise<{ summary: string; reason?: 'short' | 'empty' }>
  addListener(event: 'progress', listener: (data: { fraction: number }) => void): Promise<{ remove: () => Promise<void> }>
}
const Phone = registerPlugin<BriefPlugin>('RayonsBrief')

const OPTIONS = {
  type: 'key-points',
  format: 'plain-text',
  length: 'long',
  sharedContext:
    'Top of mind: what is on this person’s plate, from their unread mail, mail they kept in the inbox to follow up, the coming week and their notes. What needs attention now comes first.',
  expectedInputLanguages: ['en', 'fr', 'de', 'es'],
  outputLanguage: 'en',
}

export async function briefStatus(): Promise<BriefStatus> {
  try {
    if (isNative) return (await Phone.availability()).status
    const api = chrome()
    if (!api) return 'unsupported'
    const status = await api.availability(OPTIONS)
    return status === 'unavailable' ? 'unsupported' : status
  } catch {
    return 'unsupported'
  }
}

/** Downloads the model (once). Call from a tap: Chrome only downloads after one. */
export async function prepareBrief(onProgress: (fraction: number) => void) {
  if (isNative) {
    const listener = await Phone.addListener('progress', ({ fraction }) => onProgress(fraction))
    try {
      await Phone.download()
    } finally {
      await listener.remove()
    }
    return
  }
  const api = chrome()
  if (!api) throw new Error('No model on this device.')
  const summarizer = await api.create({
    ...OPTIONS,
    monitor: (m) => m.addEventListener('downloadprogress', (event) => onProgress((event as unknown as { loaded: number }).loaded)),
  })
  summarizer.destroy?.()
}

/** "- one\n• two" → ["one", "two"]. */
const bullets = (text: string) =>
  text
    .split('\n')
    .map((line) => line.replace(/^\s*([-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 7)

/** Writes the brief for `text` (what's unread, coming up and pinned); [] when there's too little for the model. */
export async function writeBrief(text: string, context: string): Promise<string[]> {
  if (isNative) return bullets((await Phone.summarize({ text: `${context}\n\n${text}` })).summary)
  const api = chrome()
  if (!api) throw new Error('No model on this device.')
  const summarizer = await api.create(OPTIONS).catch(() => api.create({ ...OPTIONS, expectedInputLanguages: undefined, outputLanguage: undefined }))
  try {
    return bullets(await summarizer.summarize(text, { context }))
  } finally {
    summarizer.destroy?.()
  }
}

// The last brief, kept on this device so the home page doesn't rewrite the same one.
const KEY = 'rayons:brief'

const fingerprint = (text: string) => {
  let hash = 5381
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
  return String(hash)
}

export function savedBrief(text: string): string[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { key: string; bullets: string[] } | null
    return saved && saved.key === fingerprint(text) ? saved.bullets : null
  } catch {
    return null
  }
}

export function lastBrief(): string[] | null {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as { bullets: string[] } | null)?.bullets ?? null
  } catch {
    return null
  }
}

export function saveBrief(text: string, list: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ key: fingerprint(text), bullets: list }))
  } catch {
    // Written again next time.
  }
}
