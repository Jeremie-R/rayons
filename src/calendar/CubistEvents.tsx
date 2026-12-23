import { Checks, disc, Eye, Facet, Inside, Lines, Plane, poly, rays, wedge, type CubistProps } from '../components/cubist'
import type { ArtTheme } from './EventArt'

// The event pictures in the cubist style, same 340 × 120 box as the drawn ones. They show small, so
// each keeps to a few big planes. As in the larger cubist pictures, none is only one thing.

type Scene = (props: CubistProps) => React.ReactNode

/* A cup from the side and from above at once: the coffee is an eye, the handle an ear. */
const Coffee: Scene = ({ id, grain }) => {
  const cup = poly([138, 46], [210, 46], [198, 108], [150, 108])
  const top = disc(174, 42, 32)
  return (
    <>
      <Lines d="M106 78 C96 66 116 58 106 46 M92 78 C82 66 102 58 92 46" />
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="blue" d={wedge(174, 116, 52, 180, 360)} />
          <Plane c="pink" d={cup} />
          <Inside id={`${id}-cup`} of={cup}>
            <Plane c="periwinkle" d={poly([174, 40], [214, 40], [214, 110], [174, 110])} />
            <Plane c="dark" d={poly([174, 110], [214, 60], [214, 110])} />
          </Inside>
          <Plane c="coral" d={top} />
          <Inside id={`${id}-top`} of={top}>
            <Plane c="dark" d={poly([174, 4], [210, 4], [210, 46], [174, 42])} />
          </Inside>
        </g>
        <Eye x={174} y={42} size={24} />
        <Lines d="M174 66 L164 86 H175 M160 97 Q174 103 186 95" />
      </g>
      <Lines d="M209 56 C232 50 234 84 203 86 M212 66 C220 64 220 76 208 77" />
      <Facet x={256} y={34} r={9} />
    </>
  )
}

/* A plate, a face seen from the front and the side, the moon; the fork is a hand. */
const Meal: Scene = ({ id, grain }) => {
  const plate = disc(176, 60, 48)
  const profile = 'M176 12 C186 24 184 34 178 42 L192 60 L180 64 C190 68 190 72 182 75 C190 79 188 84 181 86 C184 96 178 102 176 108'
  return (
    <>
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="coral" d={plate} />
          <Inside id={`${id}-plate`} of={plate}>
            <Plane c="periwinkle" d={`${profile} H240 V12 Z`} />
            <Plane c="pink" d={poly([120, 70], [176, 70], [176, 120], [120, 120])} />
          </Inside>
          <Plane c="dark" d={poly([244, 12], [262, 34], [258, 66], [244, 66])} />
        </g>
        <Lines d={profile} />
        <Eye x={154} y={48} size={15} />
        <Eye x={204} y={50} size={11} closed />
        <Lines d="M160 80 Q170 86 182 75" />
      </g>
      <Lines d="M244 12 V108 M102 108 V60 M86 14 V40 C86 54 92 60 102 60 C112 60 118 54 118 40 V14 M97 14 V42 M107 14 V42" />
    </>
  )
}

/* Two glasses touching, or a pair of eyes over a mouth. */
const Drinks: Scene = ({ id, grain }) => {
  const left = poly([102, 18], [190, 18], [146, 72])
  const right = poly([162, 18], [250, 18], [206, 72])
  return (
    <>
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="coral" d={left} />
          <Plane c="periwinkle" d={right} />
          <Inside id={`${id}-left`} of={left}>
            <Plane c="dark" d={right} />
            <Plane c="pink" d={poly([90, 18], [124, 18], [146, 72], [120, 72])} />
          </Inside>
          <Inside id={`${id}-right`} of={right}>
            <Plane c="blue" d={poly([206, 18], [260, 18], [240, 72], [206, 72])} />
            <Plane c="dark" d={left} />
          </Inside>
          <Plane c="pink" d="M156 96 C164 86 172 88 176 91 C180 88 188 86 196 96 C186 108 166 108 156 96 Z" />
          <Plane c="blue" d={wedge(146, 112, 16, 180, 270)} />
          <Plane c="coral" d={wedge(206, 112, 16, 270, 360)} />
        </g>
        <Eye x={143} y={36} size={16} />
        <Eye x={209} y={36} size={16} />
        <Lines d="M156 96 Q166 99 176 96 Q186 99 196 96" />
      </g>
      <Lines d="M146 72 V112 M206 72 V112 M130 112 H162 M190 112 H222" />
      <Facet x={262} y={78} r={9} />
      <Checks x={86} y={74} cells={[[0, 0], [1, 1]]} size={10} angle={-10} />
    </>
  )
}

/* A folded paper plane, a bird, a mountain on its side; the sun is a globe. */
const Travel: Scene = ({ id, grain }) => {
  const sun = disc(134, 56, 40)
  const wing = poly([84, 46], [264, 22], [156, 72])
  return (
    <>
      <Lines d="M52 104 C84 112 104 104 118 96 M36 90 C48 96 58 98 66 97" />
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="periwinkle" d={sun} />
        </g>
        <Inside id={`${id}-globe`} of="M80 10 H190 V32 L84 46 L156 72 L162 100 H80 Z">
          <Lines d="M134 16 C106 36 106 76 134 96 C162 76 162 36 134 16 M94 62 H174" width={2} />
        </Inside>
        <g filter={grain}>
          <Plane c="coral" d={wing} />
          <Inside id={`${id}-sun`} of={sun}>
            <Plane c="pink" d={wing} />
          </Inside>
          <Plane c="dark" d={poly([264, 22], [156, 72], [162, 110])} />
          <Plane c="blue" d={poly([264, 22], [190, 86], [230, 98])} />
        </g>
        <Lines d={`${wing} M264 22 L162 110 L156 72 M264 22 L230 98 L190 86`} />
        <Eye x={194} y={44} size={13} angle={-14} />
      </g>
      <Facet x={272} y={84} r={8} />
    </>
  )
}

/* A harlequin in a party hat, a balloon on its string; the hat is a slice of cake. */
const Party: Scene = ({ id, grain }) => {
  const head = disc(176, 76, 31)
  const hat = poly([190, 20], [146, 57], [208, 57])
  return (
    <>
      <Lines d={rays(190, 20, 6, 15, -170, -10, 6)} width={2.2} />
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="pink" d={head} />
          <Inside id={`${id}-head`} of={head}>
            <Plane c="blue" d={poly([176, 30], [214, 30], [214, 110], [176, 110])} />
            <Plane c="coral" d={poly([193, 52], [207, 77], [193, 102], [179, 77])} />
            <Plane c="dark" d={poly([142, 82], [176, 82], [176, 110], [142, 110])} />
          </Inside>
          <Plane c="periwinkle" d={hat} />
          <Inside id={`${id}-hat`} of={hat}>
            <Plane c="coral" d={poly([140, 40], [215, 32], [215, 44], [140, 52])} />
          </Inside>
        </g>
        <Plane c="paper" d={poly([176, 57], [187, 87], [176, 87])} />
        <Lines d={`${hat} M176 57 L187 87 H176`} />
        <Eye x={160} y={71} size={12} />
        <Eye x={196} y={72} size={8} closed />
      </g>
      <Lines d="M176 108 L170 116 H182 Z M207 94 C236 104 236 74 252 82 C264 88 256 102 248 96" />
      <Checks x={98} y={34} cells={[[0, 0], [1, 1], [0, 2]]} size={10} angle={14} />
      <Facet x={112} y={92} r={8} />
      <Facet x={256} y={38} r={8} />
    </>
  )
}

/* A ball that grew legs, a runner, a sun crossing the hills. */
const Sport: Scene = ({ id, grain }) => {
  const ball = disc(178, 44, 36)
  return (
    <>
      <Lines d="M84 34 H128 M96 48 H126 M78 62 H130" />
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="blue" d={poly([150, 62], [176, 72], [148, 104], [104, 100], [106, 86], [136, 88])} />
          <Plane c="periwinkle" d={poly([176, 66], [204, 60], [238, 88], [222, 114], [206, 114], [216, 92])} />
          <Plane c="coral" d={ball} />
          <Inside id={`${id}-ball`} of={ball}>
            <Plane c="pink" d={disc(136, 44, 40)} />
            <Plane c="dark" d={disc(220, 44, 32)} />
          </Inside>
        </g>
        <Inside id={`${id}-seam`} of={ball}>
          <Lines d={`${disc(136, 44, 40)} ${disc(220, 44, 32)}`} />
        </Inside>
        <Eye x={179} y={34} size={13} />
        <Lines d="M172 60 Q182 66 190 56" />
      </g>
      <Lines d="M96 104 L104 84 M202 116 H232" width={3.4} />
      <Facet x={256} y={34} r={9} />
    </>
  )
}

/* A heart, a face cut in two, and the line of a pulse that is also its nose. */
const Health: Scene = ({ id, grain }) => {
  const heart = 'M176 112 C136 86 120 66 122 42 C124 12 164 6 176 34 C188 6 228 12 230 42 C232 66 216 86 176 112 Z'
  return (
    <>
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="pink" d={heart} />
          <Inside id={`${id}-heart`} of={heart}>
            <Plane c="blue" d={poly([176, 0], [240, 0], [240, 116], [176, 116])} />
            <Plane c="periwinkle" d={poly([176, 116], [176, 72], [240, 72], [240, 116])} />
            <Plane c="coral" d={poly([116, 72], [176, 72], [176, 116], [116, 116])} />
          </Inside>
        </g>
        <Inside id={`${id}-cross`} of={heart}>
          <Lines d="M116 72 H163 L176 42 L189 88 L197 72 H240" />
        </Inside>
        <Eye x={148} y={46} size={15} />
        <Eye x={208} y={46} size={12} closed />
        <Lines d="M162 88 Q174 96 184 90" />
      </g>
      <Lines d="M78 72 H131 M221 72 H274" />
      <Plane c="coral" d={poly([92, 22], [102, 22], [102, 32], [112, 32], [112, 42], [102, 42], [102, 52], [92, 52], [92, 42], [82, 42], [82, 32], [92, 32])} />
      <Facet x={258} y={36} r={9} />
    </>
  )
}

/* Two voices; what they share is an eye. */
const Call: Scene = ({ id, grain }) => {
  const left = disc(146, 54, 44)
  const right = disc(206, 54, 44)
  return (
    <>
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="pink" d={poly([108, 70], [100, 114], [146, 94])} />
          <Plane c="pink" d={left} />
          <Plane c="blue" d={poly([244, 70], [252, 114], [206, 94])} />
          <Plane c="periwinkle" d={right} />
          <Inside id={`${id}-a`} of={left}>
            <Plane c="coral" d={poly([90, 54], [146, 54], [146, 4], [90, 4])} />
          </Inside>
          <Inside id={`${id}-b`} of={right}>
            <Plane c="blue" d={poly([206, 54], [260, 54], [260, 104], [206, 104])} />
          </Inside>
        </g>
        <Inside id={`${id}-both`} of={left}>
          <Plane c="paper" d={right} />
          <Lines d={right} />
        </Inside>
        <Inside id={`${id}-back`} of={right}>
          <Lines d={left} />
        </Inside>
        <circle className="art-ink" cx={176} cy={54} r={9.5} />
        <Lines d="M116 56 H142 M116 68 H134 M216 42 H238" />
      </g>
      <Lines d={rays(176, 78, 18, 30, 45, 135, 5)} width={2.2} />
    </>
  )
}

/* An open book, a bird, a mask; someone's head behind it, or the sun. */
const Learn: Scene = ({ id, grain }) => {
  const left = poly([176, 48], [98, 26], [98, 90], [176, 112])
  const right = poly([176, 48], [254, 26], [254, 90], [176, 112])
  return (
    <>
      <Lines d={rays(176, 40, 27, 36, -160, -20, 8)} width={2.2} />
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="coral" d={wedge(176, 40, 22, 90, 270)} />
          <Plane c="dark" d={wedge(176, 40, 22, -90, 90)} />
          <Plane c="blue" d={left} />
          <Inside id={`${id}-left`} of={left}>
            <Plane c="pink" d={poly([98, 26], [176, 112], [98, 112])} />
          </Inside>
          <Plane c="periwinkle" d={right} />
        </g>
        <Inside id={`${id}-right`} of={right}>
          <Plane c="paper" d={poly([254, 26], [254, 112], [176, 112])} />
          <Lines d="M204 98 L262 82 M218 84 L262 71.5 M232 70 L262 61" width={2.2} />
        </Inside>
        <Lines d={`${left} ${right}`} />
        <Eye x={138} y={60} size={15} angle={14} />
        <Eye x={208} y={58} size={12} angle={-14} closed />
        <Lines d="M176 64 L186 88 L176 90" />
      </g>
      <Facet x={272} y={34} r={8} />
    </>
  )
}

/* A van carrying a house; its wheels look at you. */
const Delivery: Scene = ({ id, grain }) => {
  const box = poly([106, 36], [188, 36], [188, 96], [106, 96])
  return (
    <>
      <Lines d="M62 56 H92 M74 70 H94 M56 84 H92" />
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="periwinkle" d={poly([98, 36], [147, 6], [196, 36])} />
          <Plane c="dark" d={poly([147, 6], [196, 36], [147, 36])} />
          <Plane c="coral" d={box} />
          <Inside id={`${id}-box`} of={box}>
            <Plane c="pink" d={poly([106, 36], [147, 66], [106, 96])} />
            <Plane c="dark" d={poly([188, 36], [147, 66], [188, 96])} />
          </Inside>
          <Plane c="blue" d={poly([188, 48], [222, 48], [246, 74], [246, 96], [188, 96])} />
        </g>
        <path className="art-drawn" d={poly([200, 56], [218, 56], [232, 73], [200, 73])} strokeWidth={2.4} />
        <Lines d="M106 36 L147 66 L188 36" />
        <path className="art-drawn" d={disc(136, 97, 17)} strokeWidth={2.4} />
        <path className="art-drawn" d={disc(216, 97, 17)} strokeWidth={2.4} />
        <circle className="art-ink" cx={141} cy={95} r={7} />
        <circle className="art-ink" cx={221} cy={95} r={7} />
      </g>
      <Facet x={262} y={34} r={9} />
    </>
  )
}

/* A guitar taken apart: its sound hole is an eye, its neck a nose. */
const Show: Scene = ({ id, grain }) => {
  const body = `${disc(128, 60, 40)} ${disc(180, 60, 29)}`
  return (
    <>
      <g className="art-planes" transform="rotate(-10 176 60)">
        <g filter={grain}>
          <Inside id={`${id}-top`} of={poly([80, 10], [280, 10], [280, 60], [80, 60])}>
            <Plane c="coral" d={disc(128, 60, 40)} />
            <Plane c="pink" d={disc(180, 60, 29)} />
          </Inside>
          <g transform="translate(6 0)">
            <Inside id={`${id}-low`} of={poly([80, 60], [280, 60], [280, 110], [80, 110])}>
              <Plane c="blue" d={body} />
              <Plane c="dark" d={disc(180, 60, 29)} />
            </Inside>
          </g>
          <Plane c="periwinkle" d={poly([170, 53], [256, 53], [256, 67], [170, 67])} />
          <Plane c="dark" d={poly([256, 48], [280, 44], [280, 76], [256, 72])} />
        </g>
        <Lines d="M106 57 H256 M106 63 H256 M106 47 V73" width={2} />
        <Lines d="M206 53 V67 M222 53 V67 M238 53 V67" width={2} />
        <Eye x={154} y={60} size={18} angle={90} />
        <Lines d="M118 82 Q132 92 146 84" />
      </g>
      <Lines d="M208 10 V28 M208 10 L224 6 V24" />
      <circle className="art-ink" cx={204.5} cy={29} r={4.5} />
      <circle className="art-ink" cx={220.5} cy={25} r={4.5} />
      <Facet x={248} y={92} r={8} />
    </>
  )
}

/* A hill with trees, or a hand held up; what it holds is the sun, asleep. */
const Nature: Scene = ({ id, grain }) => {
  const hill = 'M112 118 C112 84 136 66 176 66 C216 66 236 84 240 118 Z'
  const tree = (x: number, y: number, w: number, tilt: number) => `M${x - w / 2} 92 L${x - w / 2 + tilt} ${y + w / 2} A${w / 2} ${w / 2} 0 0 1 ${x + w / 2 + tilt} ${y + w / 2} L${x + w / 2} 92 Z`
  return (
    <>
      <g className="art-planes">
        <g filter={grain}>
          <Plane c="blue" d={tree(140, 24, 19, -8)} />
          <Plane c="pink" d={tree(162, 8, 20, -3)} />
          <Plane c="dark" d={tree(185, 6, 20, 2)} />
          <Plane c="coral" d={tree(207, 18, 19, 8)} />
          <Plane c="periwinkle" d={hill} />
          <Plane c="periwinkle" d="M226 100 C232 84 240 72 252 64 C262 58 270 68 262 76 C252 86 246 100 240 118 Z" />
          <Inside id={`${id}-hill`} of={hill}>
            <Plane c="blue" d={poly([112, 118], [112, 60], [150, 60], [140, 118])} />
            <Plane c="coral" d={disc(182, 94, 20)} />
          </Inside>
        </g>
        <Eye x={182} y={92} size={12} closed />
        <Lines d="M134 48 L142 84 M160 36 L164 78 M213 44 L206 82" width={2} />
      </g>
      <Lines d="M84 118 H268" />
      <Lines d={rays(98, 42, 10, 20, 0, 360, 10)} width={2.2} />
      <Facet x={262} y={34} r={8} />
    </>
  )
}

const SCENES: Record<ArtTheme, Scene> = {
  coffee: Coffee,
  meal: Meal,
  drinks: Drinks,
  travel: Travel,
  party: Party,
  sport: Sport,
  health: Health,
  call: Call,
  learn: Learn,
  delivery: Delivery,
  show: Show,
  nature: Nature,
}

export function CubistEvent({ theme, id, grain }: { theme: ArtTheme } & CubistProps) {
  const Picture = SCENES[theme]
  return <Picture id={id} grain={grain} />
}
