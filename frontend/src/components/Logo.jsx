import { cn } from '../lib/cn'

/**
 * The MuSync mark: an "M" drawn as a waveform inside a hexagon.
 * It is an inline SVG that inherits the text colour, so it stays crisp at any
 * size and works on both themes.
 */
export function LogoMark({ className = 'h-7 w-7' }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4.3 13V9.25L16 2.5l11.7 6.75V13" opacity="0.4" />
      <path d="M4.3 19v3.75L16 29.5l11.7-6.75V19" opacity="0.4" />
      <path d="M2 16h5.6l2.4 4.4 3-10.8 3 12 3-12 3 10.8 2.4-4.4H30" />
    </svg>
  )
}

export default function Logo({ className, markClassName, withText = true }) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-fg', className)}>
      <LogoMark className={markClassName} />
      {withText ? (
        <span className="text-[15px] tracking-tight">
          <span className="font-normal text-fg-muted">Mu</span>
          <span className="font-semibold">Sync</span>
        </span>
      ) : (
        <span className="sr-only">MuSync</span>
      )}
    </span>
  )
}
