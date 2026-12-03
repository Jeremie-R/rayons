import { registerPlugin } from '@capacitor/core'
import { askClaude, claudeKey } from './claude'
import { isNative } from './native'

// "Top of mind": what's going on, written by a model. In order:
// 1. Claude, when the person added their own Anthropic key in Settings (lib/claude).
// 2. A model on this device, asked with instructions: Chrome's Prompt API (LanguageModel) on
//    desktop, Gemini Nano's Prompt API through ML Kit in the Android app (BriefPlugin.java);
//    or, where only a summarizer is there, it sums up the same material instead.
// 3. Nothing: the home page shows no section.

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

// Chrome's Prompt API.
interface ChromeSession {
  prompt(input: string): Promise<string>
  destroy?(): void
}
interface ChromeLanguageModel {
  availability(options?: Record<string, unknown>): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>
  create(options?: Record<string, unknown> & { monitor?: (m: EventTarget) => void }): Promise<ChromeSession>
}
const chromePrompt = () => (globalThis as { LanguageModel?: ChromeLanguageModel }).LanguageModel
const PROMPT_OPTIONS = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] }

/** The phone's model (Gemini Nano through ML Kit: the Prompt API, or the summarizer). */
interface BriefPlugin {
  availability(): Promise<{ status: BriefStatus; prompt?: boolean }>
  download(): Promise<void>
  prompt(options: { text: string }): Promise<{ text: string }>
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

/** Which model writes here: Claude, one on the device asked (prompt), or one summing up. */
export type BriefEngine = 'claude' | 'prompt' | 'summary'
let mode: BriefEngine = 'summary'
export const briefEngine = () => mode

export async function briefStatus(): Promise<BriefStatus> {
  if (claudeKey()) {
    mode = 'claude'
    return 'available'
  }
  return deviceStatus()
}

/** The model on this device alone (Settings shows it next to the Claude key). */
export async function deviceStatus(): Promise<BriefStatus> {
  try {
    if (isNative) {
      const answer = await Phone.availability()
      mode = answer.prompt ? 'prompt' : 'summary'
      return answer.status
    }
    const asking = chromePrompt()
    if (asking) {
      const status = await asking.availability(PROMPT_OPTIONS).catch(() => 'unavailable' as const)
      if (status !== 'unavailable') {
        mode = 'prompt'
        return status
      }
    }
    const api = chrome()
    if (!api) return 'unsupported'
    mode = 'summary'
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
  const monitor = (m: EventTarget) => m.addEventListener('downloadprogress', (event) => onProgress((event as unknown as { loaded: number }).loaded))
  if (mode === 'prompt' && chromePrompt()) {
    const session = await chromePrompt()!.create({ ...PROMPT_OPTIONS, monitor })
    session.destroy?.()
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

/**
 * The model's answer as paragraphs, or as points when it wrote a list. Markdown emphasis is
 * dropped; a list stays a list.
 */
export function readAnswer(text: string): { points: boolean; lines: string[] } {
  const lines = text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const marker = /^([-*•]|\d+[.)])\s+/
  const points = lines.length > 1 && lines.filter((line) => marker.test(line)).length >= lines.length / 2
  return { points, lines: lines.map((line) => line.replace(marker, '').trim()).slice(0, 8) }
}

/**
 * What to say: `instructions` and `material` (unread mail, today, kept mail, the week, projects,
 * notes). Asked of the model with the instructions when it can be (Claude: as its system
 * prompt); a summarizer gets the material alone (it would sum up the instructions too).
 */
export async function writeBrief(material: string, instructions: string): Promise<string> {
  if (mode === 'claude') return askClaude(instructions, material)
  if (mode === 'prompt') {
    const text = `${instructions}\n\n<material>\n${material}\n</material>`
    if (isNative) return (await Phone.prompt({ text })).text
    const session = await chromePrompt()!.create(PROMPT_OPTIONS)
    try {
      return await session.prompt(text)
    } finally {
      session.destroy?.()
    }
  }
  if (isNative) return (await Phone.summarize({ text: material })).summary
  const api = chrome()
  if (!api) throw new Error('No model on this device.')
  const summarizer = await api.create(OPTIONS).catch(() => api.create({ ...OPTIONS, expectedInputLanguages: undefined, outputLanguage: undefined }))
  try {
    return await summarizer.summarize(material)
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

export function savedBrief(text: string): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { key: string; answer?: string } | null
    return saved && saved.key === fingerprint(mode + text) && saved.answer ? saved.answer : null
  } catch {
    return null
  }
}

export function lastBrief(): string | null {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as { answer?: string } | null)?.answer ?? null
  } catch {
    return null
  }
}

export function saveBrief(text: string, answer: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ key: fingerprint(mode + text), answer }))
  } catch {
    // Written again next time.
  }
}
