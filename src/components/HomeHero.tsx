import { useArtStyle } from '../lib/artStyle'
import { Cheerer, Dashes, Reader, Sparkle, Squares, Sunburst, useGrain } from './art'
import { CubistSleeper } from './cubist'

// The home page's hero: the illustrations' sun, two arches and two people, as a wide banner (the
// top of the page on phones, beside the greeting on desktop). The cubist one is a landscape,
// or someone asleep.

export function HomeHero({ className = '' }: { className?: string }) {
  const { defs, grain, id } = useGrain()
  const cubist = useArtStyle() === 'cubist'
  // Everything stays inside the band (a figure's legs used to reach into the date below).
  const clip = `hero-clip-${id}`
  return (
    <svg className={`home-hero illustration ${className}`} viewBox="0 0 400 170" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {defs}
      <clipPath id={clip}>
        <rect width={400} height={170} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        {cubist ? <CubistSleeper id={id} grain={grain} /> : <Arches grain={grain} />}
      </g>
    </svg>
  )
}

function Arches({ grain }: { grain: string }) {
  return (
    <>
      <g filter={grain}>
        <circle className="art-pink" cx={178} cy={62} r={32} />
        <path className="art-periwinkle" d="M30 170 A42 42 0 0 1 114 170 Z" />
        <path className="art-blue" d="M236 170 A62 62 0 0 1 360 170 Z" />
        <path className="art-coral" d="M356 22 C374 32 382 52 370 66 C358 78 340 72 340 56 C340 44 348 38 356 22 Z" />
        <circle className="art-periwinkle" cx={236} cy={28} r={8} />
      </g>
      <Sunburst cx={178} cy={62} inner={40} outer={56} count={32} width={2} />
      <Squares x={14} y={34} cols={2} rows={2} size={10} gap={5} angle={-10} skip={[3]} />
      <Reader x={66} y={129} scale={0.4} />
      <Cheerer x={298} y={169} scale={0.42} />
      <Sparkle x={214} y={122} r={6} />
      <Sparkle x={388} y={104} r={4.5} />
      <Dashes lines={[[136, 116, 148, 120], [140, 128, 152, 128]]} />
    </>
  )
}
