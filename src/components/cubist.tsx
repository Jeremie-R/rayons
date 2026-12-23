import type { ReactNode } from 'react'
import { smooth, type Point } from '../lib/strokes'
import { LINE } from './art'

// The cubist illustrations (Settings → Appearance). Same colours and grain as the drawn ones, but
// nothing is only one thing: a letter is also a face, two faces are also a vase holding the sun,
// a landscape is also someone asleep. Where two shapes cross, the crossing takes a colour of its
// own, so each plane belongs to both. Eyes always look straight out, whichever way a head turns.

type Colour = 'pink' | 'blue' | 'periwinkle' | 'coral' | 'dark' | 'paper'

export const poly = (...points: [number, number][]) => `M${points.map((p) => p.join(' ')).join(' L')} Z`
export const disc = (x: number, y: number, r: number) => `M${x - r} ${y} A${r} ${r} 0 1 1 ${x + r} ${y} A${r} ${r} 0 1 1 ${x - r} ${y} Z`
const on = (x: number, y: number, r: number, degrees: number) => [x + r * Math.cos((degrees * Math.PI) / 180), y + r * Math.sin((degrees * Math.PI) / 180)].map((n) => Math.round(n * 10) / 10).join(' ')
/** A slice of a disc, from one angle to another (0 points right, 90 down). */
export const wedge = (x: number, y: number, r: number, from: number, to: number) => `M${x} ${y} L${on(x, y, r, from)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${on(x, y, r, to)} Z`
export const rays = (x: number, y: number, inner: number, outer: number, from: number, to: number, count: number) =>
  Array.from({ length: count }, (_, i) => from + ((to - from) * (i + 0.5)) / count)
    .map((a) => `M${on(x, y, inner, a)} L${on(x, y, outer, a)}`)
    .join(' ')
/** Strokes across a plane: from the edge a–b to the edge c–d. */
export const hatch = (a: [number, number], b: [number, number], c: [number, number], d: [number, number], count: number) =>
  Array.from({ length: count }, (_, i) => (i + 0.5) / count)
    .map((t) => `M${a[0] + (b[0] - a[0]) * t} ${a[1] + (b[1] - a[1]) * t} L${c[0] + (d[0] - c[0]) * t} ${c[1] + (d[1] - c[1]) * t}`)
    .join(' ')
const mirror = (points: Point[], width: number): Point[] => points.map(([x, y, corner]) => (corner ? [width - x, y, corner] : [width - x, y]))

export function Plane({ d, c }: { d: string; c: Colour }) {
  return <path className={`art-${c}`} d={d} />
}

/** Lines on the planes. Outside a `Planes` they follow the page: dark by day, light at night. */
export function Lines({ d, width = LINE }: { d: string; width?: number }) {
  return <path className="art-ink art-line" d={d} strokeWidth={width} />
}

/** Only what falls inside a shape: how a crossing gets its own colour. */
export function Inside({ id, of, children }: { id: string; of: string; children: ReactNode }) {
  return (
    <>
      <clipPath id={id}>
        <path d={of} />
      </clipPath>
      <g clipPath={`url(#${id})`}>{children}</g>
    </>
  )
}

export function Eye({ x, y, size, angle = 0, closed = false }: { x: number; y: number; size: number; angle?: number; closed?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      {closed ? (
        <Lines d={`M${-size} 0 Q0 ${size * 0.9} ${size} 0 M${-size * 0.5} ${size * 0.42} L${-size * 0.72} ${size * 0.86} M0 ${size * 0.5} V${size} M${size * 0.5} ${size * 0.42} L${size * 0.72} ${size * 0.86}`} width={2} />
      ) : (
        <>
          <path className="art-drawn" d={`M${-size} 0 Q0 ${-size * 1.1} ${size} 0 Q0 ${size * 1.1} ${-size} 0 Z`} strokeWidth={2.2} />
          <circle className="art-ink" r={size * 0.4} />
        </>
      )}
    </g>
  )
}

/** A diamond, half filled. */
export function Facet({ x, y, r }: { x: number; y: number; r: number }) {
  const w = r * 0.7
  return (
    <>
      <path className="art-drawn" d={poly([x, y - r], [x + w, y], [x, y + r], [x - w, y])} strokeWidth={2} />
      <path className="art-ink" d={poly([x, y - r], [x + w, y], [x, y + r])} />
    </>
  )
}

/** Solid squares touching at their corners. */
export function Checks({ x, y, cells, size = 11, angle = 0 }: { x: number; y: number; cells: [number, number][]; size?: number; angle?: number }) {
  return (
    <g className="art-periwinkle" transform={`rotate(${angle} ${x} ${y})`}>
      {cells.map(([i, j]) => (
        <rect key={`${i}-${j}`} x={x + i * size} y={y + j * size} width={size} height={size} />
      ))}
    </g>
  )
}

export interface CubistProps {
  /** Unique to one drawing: names its clip paths. */
  id: string
  grain: string
}

/* A letter that is also a face, that is also someone reading. The flap is a brow, the right edge
   a profile; the left triangle has an eye of its own, for whoever turns the picture. */

const PROFILE: Point[] = [[208, 56, 'c'], [217, 78], [215, 98], [222, 110], [246, 132], [227, 139], [235, 149], [226, 155], [233, 163], [223, 171], [226, 187], [210, 200], [190, 206, 'c']]
const LETTER = {
  sun: disc(182, 102, 64),
  flap: poly([66, 88], [208, 56], [150, 142]),
  right: `${smooth(PROFILE)} L150 142 Z`,
  bottom: poly([190, 206], [92, 214], [150, 142]),
  left: poly([92, 214], [66, 88], [150, 142]),
}

export function CubistLetter({ id, grain }: CubistProps) {
  return (
    <>
      <Lines d={rays(66, 88, 9, 46, 168, 292, 11)} />
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="coral" d={wedge(30, 240, 44, 270, 360)} />
          <Plane c="dark" d={poly([112, 206], [134, 204], [124, 240], [104, 240])} />
          <Plane c="periwinkle" d={LETTER.sun} />
          <Plane c="pink" d={LETTER.flap} />
          <Plane c="coral" d={LETTER.left} />
          <Plane c="blue" d={LETTER.bottom} />
          <Inside id={`${id}-sun`} of={LETTER.sun}>
            <Plane c="coral" d={LETTER.flap} />
            <Plane c="pink" d={LETTER.bottom} />
            <Plane c="dark" d={LETTER.left} />
          </Inside>
          <Plane c="blue" d={wedge(288, 196, 18, 90, 270)} />
          <Plane c="coral" d={wedge(226, 240, 15, 180, 360)} />
        </g>
        <path className="art-drawn" d={poly([164, 209], [186, 207], [226, 240], [200, 240])} strokeWidth={LINE} />
        <Lines d={hatch([171, 212], [201, 237], [187, 212], [221, 237], 5)} width={2} />
        <Plane c="paper" d={LETTER.right} />
        <Inside id={`${id}-right`} of={LETTER.right}>
          <Lines d={[22, 30, 38, 46].map((r) => disc(150, 142, r)).join(' ')} width={2} />
          <Plane c="paper" d={poly([170, 90], [260, 60], [260, 220], [186, 220])} />
          <g filter={grain}>
            <Plane c="pink" d={disc(208, 160, 11)} />
          </g>
          <Lines d="M172 88 L186 220" />
        </Inside>
        <Lines d={`${smooth(PROFILE)} L92 214 L66 88 L208 56 L150 142 L92 214 M66 88 L150 142 L190 206 M226 155 Q216 158 207 152`} />
        <Eye x={197} y={102} size={13} angle={-8} />
        <Eye x={92} y={150} size={9} angle={78} closed />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} className="art-drawn" x={-24} y={-5} width={34} height={10} rx={5} strokeWidth={LINE} transform={`translate(${74 + i * 4.6} ${166 + i * 11}) rotate(${-14 + i * 5})`} />
        ))}
      </g>
      <path className="art-drawn" d={wedge(290, 196, 18, 270, 450)} strokeWidth={LINE} />
      <Checks x={262} y={92} cells={[[0, 0], [1, 1], [2, 0], [1, -1]]} size={10} angle={14} />
      <Facet x={286} y={46} r={10} />
      <Facet x={36} y={150} r={7} />
    </>
  )
}

/* Two faces about to touch; or a vase holding the sun; or someone with their arms up. */

const FACE: Point[] = [[104, 92, 'c'], [119, 104], [122, 122], [119, 130], [147, 151], [131, 157], [140, 166], [130, 172], [138, 180], [128, 188], [133, 204], [116, 214], [106, 222], [104, 240, 'c']]
const FACES = {
  left: `${smooth(FACE)} L56 240 L62 210 C30 196 22 158 36 128 C48 104 74 92 104 92 Z`,
  right: `${smooth(mirror(FACE, 320))} L266 240 L262 206 L296 168 L282 108 L240 84 Z`,
  sun: disc(160, 72, 44),
}

export function CubistFaces({ id, grain }: CubistProps) {
  return (
    <>
      <Lines d={`${rays(160, 72, 52, 68, 180, 360, 15)} ${rays(160, 72, 52, 60, 187, 353, 14)}`} />
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="coral" d={FACES.sun} />
          <Plane c="periwinkle" d={FACES.left} />
          <Plane c="blue" d={FACES.right} />
          <Inside id={`${id}-left`} of={FACES.left}>
            <Plane c="dark" d={poly([0, 60], [110, 60], [44, 170], [0, 170])} />
            <Plane c="pink" d={poly([122, 128], [150, 151], [128, 178], [66, 178])} />
            <Plane c="coral" d={poly([20, 240], [140, 240], [140, 214], [84, 200])} />
          </Inside>
          <Inside id={`${id}-right`} of={FACES.right}>
            <Plane c="pink" d={poly([198, 60], [330, 60], [330, 128], [254, 120])} />
            <Plane c="coral" d={disc(240, 176, 26)} />
            <Plane c="dark" d={poly([262, 176], [310, 150], [310, 240], [214, 240])} />
          </Inside>
          <Inside id={`${id}-sun`} of={FACES.sun}>
            <Plane c="pink" d={poly([160, 72], [160, 130], [100, 130], [100, 72])} />
            <Plane c="dark" d={poly([160, 72], [220, 72], [220, 20], [160, 20])} />
          </Inside>
          <Plane c="dark" d={poly([160, 190], [174, 240], [146, 240])} />
        </g>
        <Inside id={`${id}-right2`} of={FACES.right}>
          <Plane c="paper" d={poly([201, 130], [165, 151], [189, 158], [212, 150], [216, 128])} />
        </Inside>
        <Lines d={`${smooth(FACE)} ${smooth(mirror(FACE, 320))} M130 172 L112 169 M190 172 L206 166`} />
        <Lines d="M119 130 L104 126 Q92 112 76 118 M201 130 L216 128 Q230 116 250 122" />
        <Eye x={92} y={136} size={13} angle={6} />
        <Eye x={232} y={140} size={12} angle={-4} closed />
        <path className="art-drawn" d={disc(160, 72, 9)} strokeWidth={LINE} />
      </g>
      <Checks x={24} y={46} cells={[[0, 0], [1, 1], [2, 0], [3, 1]]} angle={-12} />
      <Facet x={292} y={60} r={10} />
      <Facet x={74} y={70} r={7} />
    </>
  )
}

/* A cube with legs, carrying its own head; or a house with a ladder; or a pile of boxes. Look
   at the cube long enough and it turns inside out. */

const CUBE = { top: [150, 74], topRight: [194, 99], right: [194, 149], bottom: [150, 174], left: [106, 149], topLeft: [106, 99], middle: [150, 124] } satisfies Record<string, [number, number]>

export function CubistCube({ id, grain }: CubistProps) {
  const { top, topRight, right, bottom, left, topLeft, middle } = CUBE
  const head = poly([140, 34], [186, 20], [200, 66], [154, 80])
  const leg = poly([150, 174], [194, 149], [238, 240], [186, 240])
  return (
    <>
      <Lines d={`M112 156 L74 240 M140 170 L104 240 ${[0.18, 0.38, 0.58, 0.78].map((t) => `M${112 - 38 * t} ${156 + 84 * t} L${140 - 36 * t} ${170 + 70 * t}`).join(' ')}`} />
      <Lines d="M194 124 H250 V74 M239 86 L250 74 L261 86" />
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="coral" d={wedge(38, 240, 30, 180, 360)} />
          <Plane c="blue" d={leg} />
          <Plane c="pink" d={poly(top, topRight, middle, topLeft)} />
          <Plane c="coral" d={poly(topLeft, middle, bottom, left)} />
          <Plane c="dark" d={poly(topLeft, middle, left)} />
          <Plane c="periwinkle" d={poly(middle, topRight, right)} />
          <Plane c="periwinkle" d={head} />
          <Inside id={`${id}-head`} of={head}>
            <Plane c="dark" d={poly([130, 20], [190, 16], [150, 90], [130, 90])} />
            <Plane c="pink" d={poly(top, topRight, middle, topLeft)} />
          </Inside>
          <Inside id={`${id}-leg`} of={leg}>
            <Plane c="pink" d={disc(150, 174, 34)} />
          </Inside>
          <Plane c="dark" d={wedge(230, 240, 17, 180, 360)} />
          <Plane c="coral" d={poly([250, 28], [268, 38], [250, 48], [232, 38])} />
          <Plane c="blue" d={poly([232, 38], [250, 48], [250, 68], [232, 58])} />
          <Plane c="periwinkle" d={wedge(294, 240, 40, 180, 270)} />
        </g>
        <Plane c="paper" d={poly(middle, right, bottom)} />
        <Lines d={`M${top} L${topRight} L${right} L${bottom} L${left} L${topLeft} Z M${topLeft} L${middle} L${topRight} M${middle} L${bottom} M${left} L${middle} L${right}`} />
        <Lines d={hatch([153, 134], [153, 168], [160, 134], [188, 152], 6)} width={2} />
        <path className="art-drawn" d={poly([193, 42], [216, 56], [199, 62])} strokeWidth={LINE} />
        <Eye x={176} y={42} size={11} angle={-16} />
        <Eye x={150} y={124} size={15} angle={90} />
        <path className="art-drawn" d={poly([250, 48], [268, 38], [268, 58], [250, 68])} strokeWidth={LINE} />
      </g>
      <path className="art-drawn" d={poly([294, 200], [294, 240], [312, 240])} strokeWidth={LINE} />
      <Checks x={60} y={62} cells={[[0, 0], [1, 1], [2, 0]]} angle={-14} />
      <Facet x={294} y={96} r={10} />
      <Facet x={46} y={128} r={7} />
    </>
  )
}

/* Hills, a pond and the sun; or someone asleep on their back, one knee up. */

const SLEEPER: Point[] = [[40, 170, 'c'], [38, 128], [66, 104], [92, 112], [103, 126], [118, 98], [133, 68, 'c'], [142, 94], [148, 117], [158, 108], [168, 117], [177, 109], [186, 118], [190, 126], [203, 116], [215, 128], [224, 148], [242, 120], [268, 106], [290, 126], [302, 150, 'c'], [338, 54, 'c'], [354, 112], [370, 170, 'c']]

export function CubistSleeper({ id, grain }: CubistProps) {
  const land = `${smooth(SLEEPER)} Z`
  return (
    <>
      <Lines d={rays(226, 56, 10, 46, -90, 90, 13)} width={2.2} />
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="coral" d={wedge(226, 56, 36, 90, 270)} />
          <Plane c="periwinkle" d={land} />
          <Inside id={`${id}-land`} of={land}>
            <Plane c="dark" d={wedge(38, 170, 62, 250, 360)} />
            <Plane c="pink" d={poly([90, 170], [104, 124], [133, 60], [152, 118], [152, 170])} />
            <Plane c="coral" d={poly([152, 170], [148, 90], [179, 90], [188, 170])} />
            <Plane c="blue" d={poly([188, 170], [179, 90], [224, 90], [224, 170])} />
            <Plane c="pink" d={poly([224, 170], [224, 90], [304, 90], [304, 170])} />
            <Plane c="dark" d={poly([224, 170], [268, 104], [268, 170])} />
            <Plane c="periwinkle" d={disc(300, 170, 34)} />
            <Plane c="blue" d={poly([300, 170], [338, 50], [338, 170])} />
          </Inside>
          <Plane c="coral" d={wedge(376, 170, 14, 180, 360)} />
        </g>
        <Inside id={`${id}-shade`} of={land}>
          <Plane c="paper" d={poly([133, 66], [160, 100], [150, 119], [138, 126])} />
          <Plane c="paper" d={poly([338, 50], [376, 172], [338, 172])} />
          <Lines d={`M133 68 L138 126 L150 119 M338 54 V170 ${[82, 94, 106, 118, 130, 142, 154, 166].map((y) => `M343 ${y} H380`).join(' ')}`} width={2} />
        </Inside>
        <Lines d={smooth(SLEEPER)} />
        <Eye x={104} y={144} size={12} angle={-24} closed />
        <Lines d="M168 117 Q171 129 160 136" />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} className="art-drawn" x={-5} y={-17} width={10} height={34} rx={5} strokeWidth={LINE} transform={`translate(${247 + i * 11} ${128 - [0, 7, 9, 4][i]}) rotate(${-10 + i * 6})`} />
        ))}
      </g>
      <Checks x={30} y={40} cells={[[0, 0], [1, 1], [2, 0]]} size={10} angle={-10} />
      <Facet x={172} y={34} r={6} />
      <Facet x={300} y={40} r={8} />
    </>
  )
}

/* An eye, a fish, a leaf, a boat. */

export function CubistFish({ id, grain }: CubistProps) {
  const body = 'M64 104 Q140 34 222 104 Q140 172 64 104 Z'
  return (
    <>
      <Lines d={rays(222, 52, 8, 30, -90, 90, 10)} width={2} />
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="coral" d={wedge(222, 52, 24, 90, 270)} />
          <Plane c="blue" d={poly([214, 104], [262, 70], [250, 104], [262, 138])} />
          <Plane c="pink" d={body} />
          <Inside id={`${id}-body`} of={body}>
            <Plane c="periwinkle" d={poly([150, 30], [240, 30], [240, 104], [150, 104])} />
            <Plane c="dark" d={poly([150, 104], [190, 104], [150, 180], [100, 180])} />
          </Inside>
        </g>
        <Inside id={`${id}-scales`} of={body}>
          <Plane c="paper" d={poly([190, 104], [240, 104], [240, 180], [150, 180])} />
          <Lines d={`M150 40 V170 ${[186, 193, 200, 207, 214].map((x) => `M${x} 104 V160`).join(' ')}`} width={2} />
        </Inside>
        <Lines d={`${body} M64 104 H222`} />
        <Eye x={108} y={102} size={14} />
      </g>
      <Checks x={40} y={40} cells={[[0, 0], [1, 1], [2, 0]]} size={10} angle={-8} />
      <Facet x={40} y={140} r={7} />
    </>
  )
}
