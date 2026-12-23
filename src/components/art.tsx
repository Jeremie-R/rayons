import { useId } from 'react'
import { contour, hand, smooth } from '../lib/strokes'

// Pieces for the illustrations: flat shapes with a printed grain, black hand-drawn lines,
// sunbursts, sparkles, grids of little squares, and people drawn as an outline. Colours are
// classes (art-pink, art-blue…) defined in styles/illustrations.css, so dark mode works.

/** The grain filter under an id unique to one drawing, and the <defs> that hold it. */
export function useGrain() {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const defs = (
    <defs>
      {/* Grain: punches tiny holes in a flat colour, like a risograph print. */}
      <filter id={`${id}-grain`} x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="4" stitchTiles="stitch" result="noise" />
        <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.8 3.05" result="speckles" />
        <feComposite in="SourceGraphic" in2="speckles" operator="in" />
      </filter>
    </defs>
  )
  return { id, defs, grain: `url(#${id}-grain)` }
}

export const LINE = 2.4

export function Sunburst({ cx, cy, inner, outer, count = 28, width = LINE }: { cx: number; cy: number; inner: number; outer: number; count?: number; width?: number }) {
  return (
    <g className="art-ink art-line" strokeWidth={width}>
      {Array.from({ length: count }, (_, i) => {
        const a = (Math.PI * 2 * i) / count
        // Every other ray a little shorter, as if drawn by hand.
        const end = i % 2 ? outer * 0.86 : outer
        return <line key={i} x1={cx + Math.cos(a) * inner} y1={cy + Math.sin(a) * inner} x2={cx + Math.cos(a) * end} y2={cy + Math.sin(a) * end} />
      })}
      <circle cx={cx} cy={cy} r={Math.max(2.5, inner * 0.45)} className="art-drawn" strokeWidth={width} />
    </g>
  )
}

/** A four-pointed star. */
export function Sparkle({ x, y, r, className = 'art-ink' }: { x: number; y: number; r: number; className?: string }) {
  const k = r * 0.18
  return <path className={className} d={`M${x} ${y - r} Q${x + k} ${y - k} ${x + r} ${y} Q${x + k} ${y + k} ${x} ${y + r} Q${x - k} ${y + k} ${x - r} ${y} Q${x - k} ${y - k} ${x} ${y - r} Z`} />
}

/** A loose grid of outlined squares. */
export function Squares({ x, y, cols, rows, size = 14, gap = 5, angle = 0, skip = [] }: { x: number; y: number; cols: number; rows: number; size?: number; gap?: number; angle?: number; skip?: number[] }) {
  const step = size + gap
  return (
    <g className="art-periwinkle art-line" strokeWidth={LINE} transform={`rotate(${angle} ${x} ${y})`}>
      {Array.from({ length: cols * rows }, (_, i) =>
        skip.includes(i) ? null : <rect key={i} x={x + (i % cols) * step} y={y + Math.floor(i / cols) * step} width={size} height={size} rx={1.5} />,
      )}
    </g>
  )
}

/** Short strokes, like motion or sparks. */
export function Dashes({ lines, className = 'art-coral' }: { lines: [number, number, number, number][]; className?: string }) {
  return (
    <g className={`${className} art-line`} strokeWidth={3.2}>
      {lines.map(([x1, y1, x2, y2]) => (
        <line key={`${x1}-${y1}`} x1={x1} y1={y1} x2={x2} y2={y2} />
      ))}
    </g>
  )
}

/** A line drawn by hand. */
export function Line({ d, width = LINE }: { d: string; width?: number }) {
  return <path className="art-ink art-line" d={hand(d)} strokeWidth={width} />
}

/** A leaning ladder: from the feet at (x, y) up to a height, its top shifted by `lean`. */
export function Ladder({ x, y, height, lean, width = 20, rungs = 5, stroke = LINE }: { x: number; y: number; height: number; lean: number; width?: number; rungs?: number; stroke?: number }) {
  const rail = (left: number) => `M${left} ${y} L${left + lean} ${y - height}`
  const steps = Array.from({ length: rungs }, (_, i) => {
    const t = 0.14 + (i * 0.76) / rungs
    return `M${x + lean * t} ${y - height * t} L${x + width + lean * t} ${y - height * t}`
  })
  return <Line d={[rail(x), rail(x + width), ...steps].join(' ')} width={stroke} />
}

// People: each a few contours drawn through hand-placed points, back to front. An arm flows out
// of its shoulder and stops there, so no line crosses the body. Hair and shoes are solid.

interface FigureProps {
  x: number
  y: number
  scale: number
  stroke?: number
}

function Figure({ x, y, scale, stroke = LINE, children }: FigureProps & { children: React.ReactNode }) {
  return (
    <g className="art-person" transform={`translate(${x} ${y}) scale(${scale})`} strokeWidth={stroke / scale}>
      {children}
    </g>
  )
}

const READER = {
  farArm: contour([[26, -112], [44, -98], [70, -100]], [[70, -86], [44, -82], [28, -92]]),
  farLeg: contour([[62, -34], [88, -26], [98, 6], [99, 46], [100, 82]], [[78, 82], [76, 44], [70, 8], [54, -8]]),
  farShoe: smooth([[77, 83, 'c'], [101, 82, 'c'], [112, 89], [124, 95], [125, 102, 'c'], [77, 102, 'c']], true),
  // Chest, back, seat and the crossed leg in one line.
  body: contour(
    [[38, -58], [37, -82], [33, -106], [21, -124], [3, -127], [-14, -114], [-27, -86], [-33, -50], [-32, -18], [-17, 2], [14, 2], [50, -11], [82, -22], [98, -4], [112, 27]],
    [[131, 19], [121, -14], [109, -44], [88, -61], [46, -60], [8, -46]],
  ),
  nearShoe: smooth([[111, 27, 'c'], [131, 18, 'c'], [144, 20], [158, 24], [159, 31, 'c'], [116, 44, 'c']], true),
  letter: 'M70 -146 L116 -134 L103 -86 L57 -98 Z',
  writing: 'M79 -131 L104 -124.5 M76 -120 L101 -113.5 M73 -109 L88 -105',
  nearArm: smooth([[-12, -102], [-7, -76], [10, -58], [34, -62], [58, -78], [68, -87], [70, -97], [63, -102], [54, -94], [36, -85], [23, -86], [17, -104]]),
  neck: contour([[-3, -124], [0, -138], [2, -150]], [[24, -141], [21, -132], [22, -121]]),
  face: smooth([[26, -184], [38, -176], [41, -166], [47, -156, 'c'], [41, -152], [39, -142], [30, -135], [19, -137], [12, -146]]),
  hair: smooth([[40, -178, 'c'], [30, -194], [10, -196], [-8, -184], [-13, -164], [-7, -150], [4, -146, 'c'], [8, -154], [14, -164], [26, -170]], true),
}

/** Someone sitting with their legs crossed, reading a letter. Seated at (x, y), facing right. */
export function Reader(place: FigureProps) {
  return (
    <Figure {...place}>
      <path className="art-drawn" d={READER.farArm} />
      <path className="art-drawn" d={READER.farLeg} />
      <path className="art-hair" d={READER.farShoe} />
      <path className="art-drawn" d={READER.body} />
      <path className="art-hair" d={READER.nearShoe} />
      <path className="art-drawn" d={READER.letter} />
      <path className="art-ink art-line" d={READER.writing} />
      <path className="art-drawn" d={READER.nearArm} />
      <path className="art-drawn" d={READER.neck} />
      <path className="art-paper" d={`${READER.face} L4 -150 L4 -176 Z`} />
      <path className="art-ink art-line" d={READER.face} />
      <path className="art-hair" d={READER.hair} />
      <circle className="art-hair" cx={-15} cy={-191} r={11} />
    </Figure>
  )
}

const CHEERER = {
  shoes: [
    smooth([[-34, -12, 'c'], [-11, -12, 'c'], [-11, 0, 'c'], [-42, 0, 'c'], [-42, -5]], true),
    smooth([[14, -13, 'c'], [37, -13, 'c'], [46, -5], [46, 0, 'c'], [14, 0, 'c']], true),
  ],
  legs: smooth([[-23, -108], [-29, -70], [-36, -12, 'c'], [-9, -11, 'c'], [-3, -44], [2, -72, 'c'], [6, -44], [12, -12, 'c'], [38, -14, 'c'], [31, -66], [24, -108]]),
  neck: 'M-8 -196 C-8 -186 -9 -184 -13 -180 L13 -180 C9 -184 8 -186 8 -196',
  top: smooth(
    [[-24, -98, 'c'], [-25, -128], [-29, -152], [-44, -176], [-54, -206], [-51, -238], [-47, -252], [-39, -253], [-37, -240], [-38, -208], [-27, -189], [-9, -181], [9, -181], [26, -189], [36, -208], [36, -240], [38, -254], [46, -254], [50, -240], [53, -206], [44, -177], [30, -152], [26, -128], [26, -98, 'c'], [0, -94]],
    true,
  ),
  head: smooth([[-17, -207], [-13, -223], [2, -230], [16, -223], [19, -207], [14, -193], [2, -187], [-12, -193]], true),
}

/** Someone seen from behind with their arms up. Feet at (x, y). */
export function Cheerer(place: FigureProps) {
  return (
    <Figure {...place}>
      <path className="art-hair" d={CHEERER.shoes.join(' ')} />
      <path className="art-drawn" d={CHEERER.legs} />
      <path className="art-drawn" d={CHEERER.neck} />
      <path className="art-drawn" d={CHEERER.top} />
      <path className="art-hair" d={CHEERER.head} />
    </Figure>
  )
}

const CARRIER = {
  shoes: [
    smooth([[-56, -30, 'c'], [-38, -15, 'c'], [-36, -2], [-42, 2, 'c'], [-60, -18]], true),
    smooth([[19, -12, 'c'], [43, -13, 'c'], [54, -6], [60, 0, 'c'], [19, 0, 'c']], true),
  ],
  frontLeg: smooth([[14, -104], [30, -76], [38, -50], [42, -12, 'c'], [20, -11, 'c'], [14, -44], [-2, -74]]),
  backLeg: smooth([[-18, -108], [-21, -78], [-30, -54], [-56, -28, 'c'], [-38, -13, 'c'], [-10, -42], [8, -74], [20, -104]]),
  neck: contour([[-9, -178], [-10, -188], [-8, -198]], [[10, -190], [9, -178]]),
  body: smooth([[21, -98, 'c'], [24, -130], [18, -163], [5, -179], [-9, -179], [-22, -163], [-26, -130], [-20, -98, 'c'], [0, -94]], true),
  box: 'M20 -170 L68 -178 L76 -130 L28 -122 Z',
  tape: 'M43 -174 L47 -150 L55 -152',
  arm: smooth([[-18, -156], [-20, -128], [-9, -107], [12, -105], [36, -111], [48, -118], [45, -126], [32, -124], [10, -122], [2, -134], [4, -156]]),
  face: smooth([[10, -228], [22, -220], [25, -211], [31, -202, 'c'], [25, -198], [23, -189], [13, -184], [3, -186], [-3, -195]]),
  hair: smooth([[25, -220, 'c'], [17, -236], [0, -238], [-14, -228], [-17, -210], [-12, -197], [-4, -192, 'c'], [-3, -203], [2, -211], [10, -217]], true),
}

/** Someone walking to the right with a box. Feet at (x, y). */
export function Carrier(place: FigureProps) {
  return (
    <Figure {...place}>
      <path className="art-hair" d={CARRIER.shoes.join(' ')} />
      <path className="art-drawn" d={CARRIER.frontLeg} />
      <path className="art-drawn" d={CARRIER.backLeg} />
      <path className="art-drawn" d={CARRIER.neck} />
      <path className="art-drawn" d={CARRIER.body} />
      <path className="art-drawn" d={CARRIER.box} />
      <path className="art-ink art-line" d={CARRIER.tape} />
      <path className="art-drawn" d={CARRIER.arm} />
      <path className="art-paper" d={`${CARRIER.face} L-10 -200 L-8 -222 Z`} />
      <path className="art-ink art-line" d={CARRIER.face} />
      <path className="art-hair" d={CARRIER.hair} />
    </Figure>
  )
}
