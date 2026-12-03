// Claude, with the person's own Anthropic API key, for "Top of mind". The key is kept on this
// device only (localStorage; in the Android app, the app's private web storage) and goes from
// here straight to Anthropic: never to Rayons' server or database, so nobody pays for anyone
// else. The SDK is loaded only when a key is there.

const KEY = 'rayons:anthropic-key'
export const CLAUDE_MODEL = 'claude-haiku-5-5'

export function claudeKey(): string | null {
  try {
    return localStorage.getItem(KEY) || null
  } catch {
    return null
  }
}

export function setClaudeKey(key: string | null) {
  try {
    if (key) localStorage.setItem(KEY, key)
    else localStorage.removeItem(KEY)
  } catch {
    // Private mode: nothing to keep.
  }
}

/** "sk-ant-…abcd": enough to recognise a key without showing it. */
export const maskKey = (key: string) => `${key.slice(0, 7)}…${key.slice(-4)}`

async function client(key: string) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  // A key the person pasted for themselves, used from their own device.
  return { Anthropic, api: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1 }) }
}

/** Why a call failed, in words for the page. */
async function explain(error: unknown): Promise<Error> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  if (error instanceof Anthropic.AuthenticationError) return new Error('Anthropic didn’t accept this key.')
  if (error instanceof Anthropic.PermissionDeniedError) return new Error('This key isn’t allowed to use Claude.')
  if (error instanceof Anthropic.RateLimitError) return new Error('Too many requests for this key just now. Try again in a minute.')
  if (error instanceof Anthropic.APIConnectionError) return new Error('Couldn’t reach Anthropic.')
  if (error instanceof Anthropic.APIError) {
    const message = (error.error as { error?: { message?: string } } | undefined)?.error?.message ?? error.message
    return new Error(/credit balance/i.test(message) ? 'The Anthropic account behind this key has no credit left.' : message)
  }
  return error instanceof Error ? error : new Error('Claude couldn’t write one.')
}

/** Checks a key without spending anything: asks Anthropic about the model. */
export async function checkClaudeKey(key: string) {
  const { api } = await client(key)
  try {
    await api.models.retrieve(CLAUDE_MODEL)
  } catch (error) {
    throw await explain(error)
  }
}

/** One note: the instructions as the system prompt, the material as the message. */
export async function askClaude(instructions: string, material: string): Promise<string> {
  const key = claudeKey()
  if (!key) throw new Error('No Anthropic key on this device.')
  const { api } = await client(key)
  try {
    const response = await api.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 8000,
      // A short note from a page of material: little thinking needed.
      output_config: { effort: 'low' },
      system: instructions,
      messages: [{ role: 'user', content: material }],
    })
    if (response.stop_reason === 'refusal') throw new Error('Claude declined to write this one.')
    return response.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('\n')
      .trim()
  } catch (error) {
    throw await explain(error)
  }
}
