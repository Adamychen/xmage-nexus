import { useId } from 'react'
import { artCropUrl } from '../cards/cardImageUris'
import { useCardImageUrl } from '../cards/useCardImageUrl'
import { SPEED_MAX } from '../game/mechanicsState'
import Icon from '../ui/Icon'
import type { Plaque } from './plaques'

const SHIELD = 'M3 3.5Q28 8.5 53 3.5L49.5 27.5L28 37L6.5 27.5Z'
const PLATE = 'M4 2H52Q54 2 54 4V35Q54 37 52 37H4Q2 37 2 35V4Q2 2 4 2Z'

function Outline({ shape }: { shape: string }) {
  return (
    <>
      <path className="plaque-edge" d={shape} />
      <path className="plaque-rim" d={shape} />
    </>
  )
}

/** The gauge of the speed plaque: the number on a dark disc and one chevron per level. */
function SpeedGauge({ level }: { level?: number }) {
  return (
    <>
      {level != null && (
        <>
          <ellipse className="plaque-disc" cx="25" cy="19.5" rx="14" ry="13" />
          <text className="plaque-speed" fontSize="21" x="25" y="20" textAnchor="middle" dominantBaseline="central">{level}</text>
        </>
      )}
      <rect className="plaque-disc" x="42" y="3" width="11" height="33" />
      {Array.from({ length: SPEED_MAX }, (_, i) => (
        <path key={i} className={`plaque-chevron${level != null && i < level ? ' is-lit' : ''}`} d={`M44.5 ${34 - i * 8}l3-3 3 3v-3l-3-3-3 3z`} />
      ))}
    </>
  )
}

/** BRD-78: the drawing of one plaque. Its art comes from the object itself, or from its token, and covers the icon once it has loaded. */
export default function PlaqueFace({ plaque }: { plaque: Plaque }) {
  const clip = useId().replace(/\W/g, '')
  const url = useCardImageUrl(plaque.art)
  const art = artCropUrl(url) ?? url
  const shape = plaque.shape === 'shield' ? SHIELD : PLATE
  const corner = plaque.count > 1 ? `×${plaque.count}` : plaque.kind === 'ring' ? plaque.level : null
  return (
    <span className="plaque-face" data-shape={plaque.shape} aria-hidden="true">
      <svg viewBox="0 0 56 39">
        <clipPath id={clip}><path d={shape} /></clipPath>
        <g clipPath={`url(#${clip})`}>
          <rect className="plaque-ground" width="56" height="39" />
          {plaque.kind !== 'speed' && <Icon name={plaque.icon} className="plaque-glyph" size={18} x={19} y={plaque.shape === 'shield' ? 8 : 10.5} />}
          {art && <image href={art} width="56" height="39" preserveAspectRatio="xMidYMid slice" />}
          {plaque.kind === 'speed' && <SpeedGauge level={plaque.level} />}
        </g>
        <Outline shape={shape} />
      </svg>
      {corner != null && <span className="plaque-corner">{corner}</span>}
    </span>
  )
}

/** The face that stands for several plaques: the "+N" of a full column, the count of a phone seat. */
export function PlaqueCountFace({ label }: { label: string }) {
  return (
    <span className="plaque-face" data-shape="plate" aria-hidden="true">
      <svg viewBox="0 0 56 39">
        <path className="plaque-ground" d={PLATE} />
        <Outline shape={PLATE} />
      </svg>
      <span className="plaque-count">{label}</span>
    </span>
  )
}
