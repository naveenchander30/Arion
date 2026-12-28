import { cn } from '../lib/cn'

const DOLPHIN =
  'M196 78C188 73 180 71 174 66C166 48 148 34 124 28C118 16 108 8 92 5C99 14 100 21 97 27C64 32 40 52 27 82C18 83 8 90 2 102C14 97 23 97 30 98C33 107 39 114 49 118C49 106 45 97 39 90C56 69 84 59 110 63C108 74 100 84 89 91C107 90 121 82 129 69C144 73 159 82 172 84C182 86 190 84 196 78Z'

/**
 * The way from one service to the other: a row of dots along a leap, with the
 * dolphin where the songs have got to. Dots in `asks` are hollow: songs Arion
 * would ask about. `dolphin` is its length as a share of the width.
 */
export default function Crossing({ progress = 0, width = 1344, rise = 104, count = 64, asks = [], dolphin = 0.14, className }) {
  const at = Math.max(0, Math.min(1, progress))
  const pad = 10
  const length = width * dolphin
  const top = length * 0.42
  const height = top + rise + length * 0.22
  const y = (share) => top + rise * (1 - Math.sin(Math.PI * share))

  // Keep the dolphin inside the drawing at both ends.
  const x = Math.max(length / 2, Math.min(width - length / 2, pad + at * (width - 2 * pad)))
  const share = (x - pad) / (width - 2 * pad)
  const tilt = (Math.atan((-rise * Math.PI * Math.cos(Math.PI * share)) / width) * 180) / Math.PI

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={cn('block w-full overflow-visible', className)} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => {
        const dot = index / (count - 1)
        const cx = pad + dot * (width - 2 * pad)
        if (Math.abs(cx - x) < length * 0.56) return null
        const ask = asks.includes(index)
        const passed = dot < share
        return (
          <circle
            key={index}
            cx={cx}
            cy={y(dot)}
            r={ask ? 5.5 : 3.4}
            className={ask ? 'fill-canvas stroke-accent' : passed ? 'fill-fg' : 'fill-line-strong'}
            strokeWidth={ask ? 2.5 : 0}
          />
        )
      })}
      <g transform={`translate(${x} ${y(share)}) rotate(${tilt}) scale(${length / 198}) translate(-100 -62)`}>
        <path d={DOLPHIN} className="fill-accent" />
        <circle cx="163" cy="65" r="3" className="fill-canvas" />
      </g>
    </svg>
  )
}
