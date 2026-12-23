// Geometry for the drawings. `smooth` draws a contour through hand-placed points; `hand` gives
// ruled lines and arcs a slight wobble. Both only move points, so lines stay crisp at any size
// (an SVG displacement filter did this before, and left the edges jagged).

/** A point on a contour. 'c' marks a corner: the line turns there instead of flowing through. */
export type Point = [number, number] | [number, number, 'c']

const round = (n: number) => Math.round(n * 100) / 100

/** A smooth line through the points. */
export function smooth(points: Point[], closed = false): string {
  const n = points.length
  const at = (i: number) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))])
  const direction = (a: Point, b: Point) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
  }
  let d = `M${points[0][0]} ${points[0][1]}`
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p = at(i)
    const q = at(i + 1)
    const reach = Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.36
    const out = p[2] === 'c' || (!closed && i === 0) ? direction(p, q) : direction(at(i - 1), q)
    const into = q[2] === 'c' || (!closed && i === n - 2) ? direction(p, q) : direction(p, at(i + 2))
    d += ` C${round(p[0] + out[0] * reach)} ${round(p[1] + out[1] * reach)} ${round(q[0] - into[0] * reach)} ${round(q[1] - into[1] * reach)} ${q[0]} ${q[1]}`
  }
  return d + (closed ? ' Z' : '')
}

/** Several smooth lines in one contour, with a straight edge from each to the next. */
export const contour = (...runs: Point[][]) => runs.map((run, i) => (i ? smooth(run).replace('M', ' L') : smooth(run))).join('')

/** How far the hand drifts at a place on the page: slow waves, never more than about a pixel. */
function drift(x: number, y: number, amount: number): [number, number] {
  return [
    round(x + amount * (Math.sin(x * 0.041 + y * 0.029 + 1.3) * 0.6 + Math.sin(y * 0.053 - x * 0.023) * 0.4)),
    round(y + amount * (Math.sin(y * 0.037 - x * 0.031 + 4.1) * 0.6 + Math.sin(x * 0.057 + y * 0.021 + 2.2) * 0.4)),
  ]
}

const wobbled = new Map<string, string>()

/** The same path, as if drawn by hand. Takes M, L, H, V, C, Q, A and Z, absolute or relative. */
export function hand(path: string, amount = 1.1): string {
  const key = `${amount}|${path}`
  const known = wobbled.get(key)
  if (known) return known
  const tokens = path.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? []
  let i = 0
  const num = () => Number(tokens[i++])
  let [x, y, startX, startY] = [0, 0, 0, 0]
  let command = ''
  let d = ''
  const put = (...points: [number, number][]) => points.map(([px, py]) => drift(px, py, amount).join(' ')).join(' ')
  const curve = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    d += ` C${put([x1, y1], [x2, y2], [x3, y3])}`
    ;[x, y] = [x3, y3]
  }
  const line = (toX: number, toY: number) => {
    // Long lines in pieces, so they bend a little along the way.
    const pieces = Math.max(1, Math.round(Math.hypot(toX - x, toY - y) / 40))
    const [fromX, fromY] = [x, y]
    const on = (t: number): [number, number] => [fromX + (toX - fromX) * t, fromY + (toY - fromY) * t]
    for (let k = 0; k < pieces; k++) curve(...on((k + 1 / 3) / pieces), ...on((k + 2 / 3) / pieces), ...on((k + 1) / pieces))
  }
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) command = tokens[i++]
    const relative = command === command.toLowerCase()
    const [ox, oy] = relative ? [x, y] : [0, 0]
    switch (command.toUpperCase()) {
      case 'M':
        ;[x, y] = [ox + num(), oy + num()]
        ;[startX, startY] = [x, y]
        d += ` M${put([x, y])}`
        command = relative ? 'l' : 'L'
        break
      case 'L':
        line(ox + num(), oy + num())
        break
      case 'H':
        line(ox + num(), y)
        break
      case 'V':
        line(x, oy + num())
        break
      case 'C':
        curve(ox + num(), oy + num(), ox + num(), oy + num(), ox + num(), oy + num())
        break
      case 'Q': {
        const [cx, cy, toX, toY] = [ox + num(), oy + num(), ox + num(), oy + num()]
        curve(x + ((cx - x) * 2) / 3, y + ((cy - y) * 2) / 3, toX + ((cx - toX) * 2) / 3, toY + ((cy - toY) * 2) / 3, toX, toY)
        break
      }
      case 'A': {
        const [r] = [num(), num(), num()]
        const [large, sweep, toX, toY] = [num(), num(), ox + num(), oy + num()]
        for (const c of arc(x, y, r, large === 1, sweep === 1, toX, toY)) curve(...c)
        break
      }
      case 'Z':
        if (Math.hypot(x - startX, y - startY) > 0.5) line(startX, startY)
        ;[x, y] = [startX, startY]
        d += ' Z'
        break
      default:
        throw new Error(`hand() doesn't know the path command ${command}`)
    }
  }
  wobbled.set(key, d.trim())
  return d.trim()
}

/** A circle's arc as curves of a quarter turn or less. */
function arc(x1: number, y1: number, radius: number, large: boolean, sweep: boolean, x2: number, y2: number): [number, number, number, number, number, number][] {
  const half = Math.hypot(x2 - x1, y2 - y1) / 2
  const r = Math.max(radius, half)
  const away = Math.sqrt(Math.max(0, r * r - half * half)) * (large === sweep ? -1 : 1)
  const cx = (x1 + x2) / 2 - (away * (y2 - y1)) / (2 * half || 1)
  const cy = (y1 + y2) / 2 + (away * (x2 - x1)) / (2 * half || 1)
  const from = Math.atan2(y1 - cy, x1 - cx)
  let turn = Math.atan2(y2 - cy, x2 - cx) - from
  if (sweep && turn <= 0) turn += Math.PI * 2
  if (!sweep && turn >= 0) turn -= Math.PI * 2
  const pieces = Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-6)
  const step = turn / pieces
  const k = (4 / 3) * Math.tan(step / 4) * r
  return Array.from({ length: pieces }, (_, i) => {
    const [a, b] = [from + step * i, from + step * (i + 1)]
    return [cx + r * Math.cos(a) - k * Math.sin(a), cy + r * Math.sin(a) + k * Math.cos(a), cx + r * Math.cos(b) + k * Math.sin(b), cy + r * Math.sin(b) - k * Math.cos(b), cx + r * Math.cos(b), cy + r * Math.sin(b)]
  })
}
