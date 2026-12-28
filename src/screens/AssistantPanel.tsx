import { useState, type FormEvent } from 'react'
import { CopyIcon } from '../components/icons'
import { useConfirm, useFeedback } from '../components/overlays'
import { Button, ErrorNote, Spinner } from '../components/ui'
import { invalidate, keys, updateCached, useBackend, useQuery } from '../data/store'
import { formatListDate } from '../lib/dates'
import { isNative, PUBLIC_ORIGIN } from '../lib/native'
import type { AssistantKey } from '../lib/types'
import { errorText } from '../mail/actions'

// Settings → Assistant: keys that let an outside AI (the person's own assistant) read their
// projects and notes over api/assistant, described by an OpenAPI document it can import.
// Editing is a toggle per key, off by default. A new key is shown once; the server keeps a hash.

/** For the assistant's own instructions: some skip the finer points of an API description. */
const INSTRUCTION = 'When you write projects or notes in Rayons, use Markdown, never HTML: # headings, **bold**, - lists, and - [ ] for checkboxes.'

const specUrl = () => `${isNative ? PUBLIC_ORIGIN : location.origin}/api/assistant/openapi.json`

export function AssistantPanel() {
  const backend = useBackend()
  const notify = useFeedback()
  const confirm = useConfirm()
  const list = useQuery(keys.assistantKeys, () => backend.listAssistantKeys())
  const [name, setName] = useState('')
  const [canEdit, setCanEdit] = useState(false)
  const [creating, setCreating] = useState(false)
  const [fresh, setFresh] = useState<{ key: AssistantKey; secret: string } | null>(null)
  const url = specUrl()

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify(`${what} copied`)
    } catch {
      // Where the Clipboard API is refused (some web views), the older way still works.
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.append(area)
      area.select()
      const done = document.execCommand('copy')
      area.remove()
      notify(done ? `${what} copied` : 'Couldn’t copy. Select the text and copy it instead.', done ? undefined : { tone: 'error' })
    }
  }

  const create = async (event: FormEvent) => {
    event.preventDefault()
    setCreating(true)
    try {
      const made = await backend.createAssistantKey(name.trim() || 'Assistant', canEdit)
      setFresh(made)
      setName('')
      setCanEdit(false)
      invalidate(keys.assistantKeys)
    } catch (error) {
      notify(errorText(error), { tone: 'error' })
    } finally {
      setCreating(false)
    }
  }

  const change = async (key: AssistantKey, patch: { name?: string; canEdit?: boolean }) => {
    updateCached<AssistantKey[]>(keys.assistantKeys, (data) => data.map((k) => (k.id === key.id ? { ...k, ...patch } : k)))
    try {
      await backend.updateAssistantKey(key.id, patch)
      if (patch.canEdit !== undefined) notify(patch.canEdit ? `${key.name} can now edit` : `${key.name} can only read now`)
    } catch (error) {
      notify(errorText(error), { tone: 'error' })
    } finally {
      invalidate(keys.assistantKeys)
    }
  }

  const revoke = async (key: AssistantKey) => {
    const ok = await confirm({
      title: `Revoke ${key.name}?`,
      body: 'The assistant using this key loses access at once. You can make a new key any time.',
      confirm: 'Revoke',
    })
    if (!ok) return
    updateCached<AssistantKey[]>(keys.assistantKeys, (data) => data.filter((k) => k.id !== key.id))
    if (fresh?.key.id === key.id) setFresh(null)
    try {
      await backend.revokeAssistantKey(key.id)
      notify(`${key.name} revoked`)
    } catch (error) {
      notify(errorText(error), { tone: 'error' })
    } finally {
      invalidate(keys.assistantKeys)
    }
  }

  return (
    <div className="assistant-settings">
      <section className="panel">
        <p className="muted">
          Let your own AI assistant read your projects and notes, and, if you allow it, add and change them. Mail and events stay out of it. Each key can be revoked at any
          time.
        </p>
        <div className="field">
          <span className="field__label">API description (OpenAPI)</span>
          <div className="assistant-settings__copy">
            <code>{url}</code>
            <Button icon={CopyIcon} onClick={() => void copy(url, 'Address')}>
              Copy
            </Button>
          </div>
        </div>
        <ol className="assistant-settings__steps">
          <li>Make a key below and copy it.</li>
          <li>In your assistant, add a tool or action from an OpenAPI address, and paste the one above.</li>
          <li>
            For authentication choose a bearer token (or API key, sent as <code>Authorization: Bearer …</code>) and paste the key.
          </li>
          <li>Add this to its instructions, so lists, bold and checkboxes look right:</li>
        </ol>
        <div className="assistant-settings__copy">
          <code>{INSTRUCTION}</code>
          <Button icon={CopyIcon} onClick={() => void copy(INSTRUCTION, 'Instruction')}>
            Copy
          </Button>
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">New key</h2>
        {fresh ? (
          <div className="assistant-settings__fresh" role="status">
            <p>
              <span className="medium">{fresh.key.name}</span>
              <span className="muted"> · {(list.data?.find((k) => k.id === fresh.key.id) ?? fresh.key).canEdit ? 'can read and edit' : 'read only'}</span>
            </p>
            <div className="assistant-settings__copy">
              <code className="assistant-settings__secret">{fresh.secret}</code>
              <Button icon={CopyIcon} variant="accent" onClick={() => void copy(fresh.secret, 'Key')}>
                Copy
              </Button>
            </div>
            <p className="muted">Copy it now: Rayons keeps only a fingerprint of it and can’t show it again.</p>
            <div className="panel__actions">
              <Button onClick={() => setFresh(null)}>Done</Button>
            </div>
          </div>
        ) : (
          <form className="assistant-settings__form" onSubmit={(event) => void create(event)}>
            <label className="field">
              <span className="field__label">Name</span>
              <input className="field__input" maxLength={80} placeholder="muse.ai" value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="checkbox">
              <input type="checkbox" checked={canEdit} onChange={(event) => setCanEdit(event.target.checked)} />
              Allow editing (add and change projects and notes)
            </label>
            <div>
              <Button type="submit" variant="accent" disabled={creating}>
                {creating ? 'Making a key…' : 'Generate key'}
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className="panel">
        <h2 className="panel__title">Keys</h2>
        {list.error ? (
          <ErrorNote error={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <Spinner />
        ) : !list.data.length ? (
          <p className="muted">No keys yet. Nothing outside Rayons can read your projects and notes.</p>
        ) : (
          <ul className="assistant-keys" role="list">
            {list.data.map((key) => (
              <KeyRow key={key.id} item={key} onChange={(patch) => void change(key, patch)} onRevoke={() => void revoke(key)} />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function KeyRow({ item, onChange, onRevoke }: { item: AssistantKey; onChange: (patch: { name?: string; canEdit?: boolean }) => void; onRevoke: () => void }) {
  const [name, setName] = useState(item.name)
  const save = () => {
    const next = name.trim()
    if (!next) setName(item.name)
    else if (next !== item.name) onChange({ name: next })
  }
  return (
    <li className="assistant-key">
      <div className="assistant-key__main">
        <input
          className="assistant-key__name"
          aria-label="Key name"
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
            if (event.key === 'Escape') {
              setName(item.name)
              requestAnimationFrame(() => (event.target as HTMLInputElement).blur())
            }
          }}
        />
        <span className="muted assistant-key__meta">
          <code>{item.hint}…</code> · made {formatListDate(item.createdAt)} · {item.lastUsed ? `last used ${formatListDate(item.lastUsed)}` : 'never used'}
        </span>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={item.canEdit} onChange={(event) => onChange({ canEdit: event.target.checked })} />
        Allow editing
      </label>
      <Button variant="ghost" onClick={onRevoke}>
        Revoke
      </Button>
    </li>
  )
}
