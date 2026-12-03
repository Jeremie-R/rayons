import { useId } from 'react'
import { Dashes, Sitting, Sparkle, Squares, Standing, Sunburst, useArtFilters } from './art'

// The home page's hero: the illustrations' sun, arch and two figures, as a wide banner (the top
// of the page on phones, beside the greeting on desktop).

export function HomeHero({ className = '' }: { className?: string }) {
  const { defs, grain, hand } = useArtFilters()
  // Everything stays inside the band (a figure's legs used to reach into the date below).
  const clip = `hero-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  return (
    <svg className={`home-hero illustration ${className}`} viewBox="0 0 400 170" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {defs}
      <clipPath id={clip}>
        <rect width={400} height={170} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
      <g filter={grain}>
        <circle className="art-pink" cx={128} cy={66} r={34} />
        <path className="art-blue" d="M236 170 A62 62 0 0 1 360 170 Z" />
        <path className="art-coral" d="M356 22 C374 32 382 52 370 66 C358 78 340 72 340 56 C340 44 348 38 356 22 Z" />
        <circle className="art-periwinkle" cx={214} cy={30} r={9} />
      </g>
      <Sunburst cx={128} cy={66} inner={42} outer={58} count={32} width={2} />
      <Squares x={20} y={26} cols={3} rows={2} size={10} gap={5} angle={-10} skip={[4]} />
      <Sitting x={58} y={156} scale={0.58} arms="read" hand={hand} />
      <Standing x={300} y={168} scale={0.66} pose="cheer" hand={hand} />
      <Sparkle x={196} y={86} r={6} />
      <Sparkle x={388} y={104} r={4.5} />
      <Dashes lines={[[176, 44, 186, 38], [178, 62, 190, 64]]} />
      </g>
    </svg>
  )
}
