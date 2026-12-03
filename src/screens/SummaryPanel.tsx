import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '../components/ui'
import { deviceStatus, type BriefStatus } from '../lib/brief'
import { checkClaudeKey, claudeKey, maskKey, setClaudeKey } from '../lib/claude'
import { openExternal } from '../lib/links'
import { isNative } from '../lib/native'

const CONSOLE = 'https://console.anthropic.com/settings/keys'

// Settings → Summary: who writes "Top of mind" on the home page. Claude with your own Anthropic
// key when there is one (kept on this device, sent only to Anthropic), else a model on this
// device, else nobody (the home page shows no summary).

const DEVICE: Record<BriefStatus, string> = {
  available: 'ready',
  downloadable: 'available, not downloaded yet (the home page offers it)',
  downloading: 'downloading',
  unsupported: 'not available',
}

export function SummaryPanel() {
  const [key, setKey] = useState(claudeKey)
  const [draft, setDraft] = useState('')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [device, setDevice] = useState<BriefStatus | null>(null)

  useEffect(() => {
    void deviceStatus().then(setDevice)
  }, [])

  const add = async (event: FormEvent) => {
    event.preventDefault()
    const next = draft.trim()
    if (!next) return
    setChecking(true)
    setError(null)
    try {
      await checkClaudeKey(next)
      setClaudeKey(next)
      setKey(next)
      setDraft('')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'This key didn’t work.')
    } finally {
      setChecking(false)
    }
  }

  const deviceName = isNative ? 'Gemini Nano on this phone' : 'The model built into this browser'
  const writer = key ? 'Claude, with your key' : device === 'available' || device === 'downloadable' || device === 'downloading' ? deviceName : null

  return (
    <div className="summary-settings">
      <section className="panel">
        <p>
          <span className="muted">Top of mind is written by </span>
          {writer ?? <span className="muted">nobody yet, so the home page doesn’t show it</span>}
          <span className="muted">.</span>
        </p>
        <p className="muted">
          {deviceName}: {device ? DEVICE[device] : 'checking…'}.
        </p>
      </section>

      <section className="panel">
        <h2 className="panel__title">Claude</h2>
        {key ? (
          <>
            <div className="panel__row">
              <span>
                Key <code>{maskKey(key)}</code>
              </span>
              <Button
                variant="ghost"
                onClick={() => {
                  setClaudeKey(null)
                  setKey(null)
                }}
              >
                Remove
              </Button>
            </div>
            <p className="muted">Claude writes Top of mind (Haiku 5.5, the smallest model). Remove the key to go back to the model on this device.</p>
          </>
        ) : (
          <form className="summary-settings__form" onSubmit={(event) => void add(event)}>
            <label className="field">
              <span className="field__label">Anthropic API key</span>
              <input
                className="field__input"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="sk-ant-…"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <Button type="submit" variant="accent" disabled={!draft.trim() || checking}>
              {checking ? 'Checking…' : 'Add key'}
            </Button>
          </form>
        )}
        {error && (
          <p className="summary-settings__error" role="alert">
            {error}
          </p>
        )}
        <p className="muted">
          Use your own key from{' '}
          <a
            href={CONSOLE}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => {
              event.preventDefault()
              openExternal(CONSOLE)
            }}
          >
            the Claude Console
          </a>
          . Anthropic bills that account, at about $0.0003 a note; a Claude Pro or Max plan doesn’t cover it.
        </p>
        <p className="muted">
          The key stays on this device and goes only to Anthropic, never to Rayons. With a key, the text of your recent mail, your week, projects and pinned notes is sent to
          Anthropic each time a note is written. Without one, nothing leaves the device.
        </p>
      </section>
    </div>
  )
}
