import { useCallback, useEffect, useState } from 'react'
import { ColourSwatches } from '../components/pickers'
import { Button, Segmented } from '../components/ui'
import { formatTime } from '../lib/dates'
import { Widgets, type WidgetColour, type WidgetSettings, type WidgetStatus } from '../lib/native'
import type { Tag } from '../lib/types'

// Settings → Widgets (the Android app only): the home-screen widgets' colours, how often they
// refresh, and whether today's list includes all-day events. Saved on the phone, by the app
// (android/…/WidgetsPlugin.java), and applied to the widgets at once.

const REFRESH = [
  { value: '15', label: '15 min' },
  { value: '30', label: '30 min' },
  { value: '60', label: '1 hour' },
  { value: '120', label: '2 hours' },
]

const PHONE = { label: 'Phone colours (from your wallpaper)', className: 'swatch--device' }

const asTag = (colour: WidgetColour): Tag => (colour === 'phone' ? null : colour)
const asColour = (tag: Tag): WidgetColour => tag ?? 'phone'

/** The widgets' scalloped circle (the same shape as res/drawable/widget_scallop_*.xml). */
const SCALLOP = (() => {
  const points: string[] = []
  for (let i = 0; i < 216; i++) {
    const t = (2 * Math.PI * i) / 216
    const r = 21.5 * (1 + 0.075 * Math.cos(9 * t))
    points.push(`${(24 + r * Math.cos(t - Math.PI / 2)).toFixed(2)},${(24 + r * Math.sin(t - Math.PI / 2)).toFixed(2)}`)
  }
  return `M${points.join(' L')} Z`
})()

function Preview({ colour, mark, title, subtitle, arrows }: { colour: WidgetColour; mark: string; title: string; subtitle: string; arrows?: boolean }) {
  return (
    <div className={`widget-preview ${colour === 'phone' ? 'is-phone' : ''}`} data-tag={colour === 'phone' ? undefined : colour} aria-hidden="true">
      <span className="widget-preview__mark">
        <svg viewBox="0 0 48 48" width="40" height="40">
          <path d={SCALLOP} />
        </svg>
        <span>{mark}</span>
      </span>
      <span className="widget-preview__text">
        <span className="widget-preview__title">{title}</span>
        <span className="widget-preview__subtitle">{subtitle}</span>
      </span>
      {arrows && <span className="widget-preview__arrows">⌃⌄</span>}
    </div>
  )
}

export function WidgetsPanel() {
  const [status, setStatus] = useState<WidgetStatus | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const load = useCallback(() => Widgets.getSettings().then(setStatus).catch(() => setStatus(null)), [])
  useEffect(() => {
    void load()
  }, [load])

  const change = (patch: Partial<WidgetSettings>) => {
    setStatus((current) => (current ? { ...current, ...patch } : current))
    void Widgets.setSettings(patch).catch(() => load())
  }

  const refresh = async () => {
    setRefreshing(true)
    await Widgets.refresh().catch(() => undefined)
    // The phone fetches in the background; look again once it has had time to answer.
    window.setTimeout(() => {
      void load().finally(() => setRefreshing(false))
    }, 4000)
  }

  if (!status) return <p className="muted">Widget settings are not available.</p>

  const updated = status.updatedAt ? formatTime(new Date(status.updatedAt)) : null
  const state = !status.signedIn
    ? 'Sign in to Rayons to fill the widgets.'
    : status.state === 'error'
      ? `Couldn’t reach Rayons${updated ? `; last updated at ${updated}` : ''}.`
      : updated
        ? `Updated at ${updated}.`
        : 'Not updated yet.'
  const placed = status.unreadPlaced + status.todayPlaced

  return (
    <div className="widget-settings">
      <section className="panel">
        <div className="panel__row">
          <span>{state}</span>
          {status.signedIn && (
            <Button onClick={() => void refresh()} disabled={refreshing}>
              {refreshing ? 'Refreshing…' : 'Refresh now'}
            </Button>
          )}
        </div>
        {placed === 0 && <p className="muted">To add them: touch and hold an empty spot on your home screen, then Widgets → Rayons.</p>}
      </section>

      <section className="panel">
        <h2 className="panel__title">Unread mail</h2>
        <Preview colour={status.unreadColour} mark="R" title="12 unread" subtitle="Inbox" />
        <div className="field">
          <span className="field__label">Colour</span>
          <ColourSwatches value={asTag(status.unreadColour)} onChange={(tag) => change({ unreadColour: asColour(tag) })} none={PHONE} />
        </div>
      </section>

      <section className="panel">
        <h2 className="panel__title">Today</h2>
        <Preview colour={status.todayColour} mark={String(new Date().getDate())} title="Bank appointment" subtitle="09:10 – 11:00 · 1 of 3" arrows />
        <div className="field">
          <span className="field__label">Colour</span>
          <ColourSwatches value={asTag(status.todayColour)} onChange={(tag) => change({ todayColour: asColour(tag) })} none={PHONE} />
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={status.showAllDay} onChange={(e) => change({ showAllDay: e.target.checked })} />
          Show all-day events
        </label>
      </section>

      <section className="panel">
        <h2 className="panel__title">Refresh</h2>
        <Segmented label="Refresh every" value={String(status.refreshMinutes)} onChange={(value) => change({ refreshMinutes: Number(value) })} options={REFRESH} />
        <p className="muted">The widgets also refresh when you leave Rayons and just after midnight. Android may wait a little longer to save battery.</p>
      </section>
    </div>
  )
}
