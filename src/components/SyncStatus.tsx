import { useEffect, useState } from 'react'
import { dismissFailed, retryFailed, useSyncState } from '../data/sync'
import { CloseIcon, RetryIcon, SyncIcon, WarningIcon } from './icons'
import { Menu, MenuItem } from './overlays'
import { tooltip } from './ui'

// A quiet sign that changes are still on their way to Gmail. It only appears when something
// has waited a little (a single archive never shows it), and turns into a warning, with "Try
// again", if a change didn't make it.

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function SyncStatus({ placement }: { placement: 'rail' | 'float' }) {
  const { pending, failed } = useSyncState()
  const [visible, setVisible] = useState(false)
  const busy = pending > 0

  useEffect(() => {
    if (!busy) {
      setVisible(false)
      return
    }
    const timer = window.setTimeout(() => setVisible(true), 600)
    return () => window.clearTimeout(timer)
  }, [busy])

  if (failed.length) {
    const last = failed[failed.length - 1]
    return (
      <Menu
        label="Changes not saved"
        align="start"
        trigger={(props) => (
          <button type="button" {...props} className={`sync sync--${placement} is-failed`} {...tooltip(`${plural(failed.length, 'change')} didn’t reach Gmail`)}>
            <WarningIcon size={18} />
            <span className="visually-hidden">{plural(failed.length, 'change')} didn’t reach Gmail</span>
          </button>
        )}
      >
        {(close) => (
          <>
            <p className="menu__note sync__note">
              {plural(failed.length, 'change')} didn’t reach Gmail. {last.message}
            </p>
            <MenuItem
              icon={RetryIcon}
              onSelect={() => {
                retryFailed()
                close()
              }}
            >
              Try again
            </MenuItem>
            <MenuItem
              icon={CloseIcon}
              onSelect={() => {
                dismissFailed()
                close()
              }}
            >
              Dismiss
            </MenuItem>
          </>
        )}
      </Menu>
    )
  }

  if (!visible || !busy) return null
  return (
    <span className={`sync sync--${placement}`} role="status" {...tooltip(`Saving ${plural(pending, 'change')} to Gmail…`)}>
      <SyncIcon size={18} />
      <span className="visually-hidden">Saving {plural(pending, 'change')} to Gmail</span>
    </span>
  )
}
