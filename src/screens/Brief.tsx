import { useEffect, useRef, useState } from 'react'
import { RetryIcon } from '../components/icons'
import { Button, IconButton } from '../components/ui'
import { briefStatus, lastBrief, prepareBrief, saveBrief, savedBrief, writeBrief, type BriefStatus } from '../lib/brief'

// "Today, in brief" on the home page: bullet points written on this device (lib/brief). With
// no model here, nothing shows. A model not downloaded yet gets a one-tap offer (and a "not
// now" that sticks).

const DISMISSED = 'rayons:brief-dismissed'
const dismissed = () => {
  try {
    return localStorage.getItem(DISMISSED) === '1'
  } catch {
    return false
  }
}

/** `text` is what's unread, coming up and pinned; empty while it loads. */
export function BriefCard({ text, context }: { text: string; context: string }) {
  const [status, setStatus] = useState<BriefStatus | null>(null)
  const [list, setList] = useState<string[] | null>(() => lastBrief())
  const [writing, setWriting] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [hidden, setHidden] = useState(dismissed)
  const [failed, setFailed] = useState(false)
  const written = useRef('')

  useEffect(() => {
    void briefStatus().then(setStatus)
  }, [])

  const write = async (force = false) => {
    if (!text) return
    const saved = force ? null : savedBrief(text)
    if (saved) {
      setList(saved)
      return
    }
    setWriting(true)
    setFailed(false)
    try {
      const next = await writeBrief(text, context)
      saveBrief(text, next)
      setList(next)
    } catch (error) {
      console.warn('No brief', error)
      setFailed(true)
    } finally {
      setWriting(false)
    }
  }

  // A new brief when what's unread, coming up or pinned changed.
  useEffect(() => {
    if (status !== 'available' || !text || written.current === text) return
    written.current = text
    void write()
  }, [status, text])

  if (!status || status === 'unsupported') return null
  if (status !== 'available' && hidden) return null

  const turnOn = async () => {
    setProgress(0)
    try {
      await prepareBrief(setProgress)
      setStatus('available')
    } catch (error) {
      console.warn('Model not downloaded', error)
      setFailed(true)
    } finally {
      setProgress(null)
    }
  }

  return (
    <section className="home-card home-card--brief" aria-labelledby="home-brief" aria-busy={writing}>
      <div className="home-card__heading">
        <h2 id="home-brief">Today, in brief</h2>
        {status === 'available' && <IconButton icon={RetryIcon} label="Write it again" disabled={writing || !text} onClick={() => void write(true)} />}
      </div>
      {status === 'available' ? (
        <>
          {list && list.length > 0 ? (
            <ul className={`brief ${writing ? 'is-writing' : ''}`}>
              {list.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">{writing ? 'Writing…' : failed ? 'Couldn’t write a brief this time.' : 'Nothing to sum up yet.'}</p>
          )}
          <p className="brief__note">Written on this device; nothing is sent anywhere.</p>
        </>
      ) : progress !== null || status === 'downloading' ? (
        <div className="brief__download">
          <p className="muted">Downloading the model to this device… {progress !== null ? `${Math.round(progress * 100)}%` : ''}</p>
          <div className="brief__bar">
            <span style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
          </div>
        </div>
      ) : (
        <div className="brief__offer">
          <p className="muted">A few lines on what needs you today, written by a model on this device. It downloads once; after that, nothing leaves the device.</p>
          <div className="brief__actions">
            <Button variant="accent" onClick={() => void turnOn()}>
              Turn on
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                try {
                  localStorage.setItem(DISMISSED, '1')
                } catch {
                  // Hidden for this visit.
                }
                setHidden(true)
              }}
            >
              Not now
            </Button>
          </div>
          {failed && <p className="muted">The download didn’t finish. Try again later.</p>}
        </div>
      )}
    </section>
  )
}
