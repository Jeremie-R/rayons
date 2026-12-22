import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

// The scrolling part of the file viewer: pages as wide as the screen, pinch or double-tap to zoom.
// While pinching only the CSS width changes; `children` gets the new width once it settles, to
// draw sharp pages at that size.

const MAX_ZOOM = 5
const MAX_WIDTH = 900
const MARGIN = 8

export function ZoomArea({ children }: { children: (pageWidth: number) => ReactNode }) {
  const area = useRef<HTMLDivElement>(null)
  const zoom = useRef(1)
  const fit = useRef(0)
  const [width, setWidth] = useState(0)

  // Fit the screen, also after turning the phone.
  useLayoutEffect(() => {
    const el = area.current!
    const measure = () => {
      fit.current = Math.min(MAX_WIDTH, el.clientWidth - 2 * MARGIN)
      el.style.setProperty('--page-width', `${fit.current * zoom.current}px`)
      setWidth(fit.current * zoom.current)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const el = area.current!
    let settle: number | undefined

    /** Zooms, keeping the spot at (x, y) on the screen under the fingers. */
    const zoomTo = (next: number, x: number, y: number, toX = x, toY = y) => {
      const pages = [...el.querySelectorAll<HTMLElement>('.viewer__page')]
      const page = pages.find((p) => p.getBoundingClientRect().bottom >= y) ?? pages[pages.length - 1]
      if (!page) return
      const before = page.getBoundingClientRect()
      const across = (x - before.left) / before.width
      const down = (y - before.top) / before.height
      zoom.current = Math.min(MAX_ZOOM, Math.max(1, next))
      el.style.setProperty('--page-width', `${fit.current * zoom.current}px`)
      const after = page.getBoundingClientRect()
      el.scrollLeft += after.left + across * after.width - toX
      el.scrollTop += after.top + down * after.height - toY
      window.clearTimeout(settle)
      settle = window.setTimeout(() => setWidth(fit.current * zoom.current), 180)
    }

    const between = ({ touches: [a, b] }: TouchEvent) => ({
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    })
    let pinch: ReturnType<typeof between> | null = null
    let press: { x: number; y: number } | null = null
    let lastTap = { time: 0, x: 0, y: 0 }

    const onStart = (event: TouchEvent) => {
      pinch = event.touches.length === 2 ? between(event) : null
      press = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null
    }
    const onMove = (event: TouchEvent) => {
      if (press && Math.hypot(event.touches[0].clientX - press.x, event.touches[0].clientY - press.y) > 10) press = null
      if (!pinch || event.touches.length !== 2) return
      event.preventDefault()
      const now = between(event)
      zoomTo(zoom.current * (now.distance / pinch.distance), pinch.x, pinch.y, now.x, now.y)
      pinch = now
    }
    const onEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) pinch = null
      if (!press || event.touches.length) return
      const tap = { time: event.timeStamp, ...press }
      press = null
      if (tap.time - lastTap.time < 300 && Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < 30) {
        event.preventDefault()
        zoomTo(zoom.current > 1.1 ? 1 : 2.5, tap.x, tap.y)
        lastTap = { time: 0, x: 0, y: 0 }
      } else lastTap = tap
    }

    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onEnd)
    return () => {
      window.clearTimeout(settle)
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onEnd)
    }
  }, [])

  return (
    <div ref={area} className="viewer__area" tabIndex={0}>
      <div className="viewer__pages">{width > 0 && children(width)}</div>
    </div>
  )
}
