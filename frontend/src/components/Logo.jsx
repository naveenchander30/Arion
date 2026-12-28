import { cn } from '../lib/cn'

/** The Arion mark: an A whose arch is the dolphin's leap and whose crossbar is a wave. */
export function LogoMark({ className = 'h-7 w-7' }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="8" className={className} aria-hidden="true">
      <path d="M8 60V32a24 24 0 0 1 48 0v28" />
      <path d="M8 44c8-9 16-9 24 0s16 9 24 0" />
    </svg>
  )
}

export default function Logo({ className, markClassName, withText = true }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 text-fg', className)}>
      <LogoMark className={cn('text-accent', markClassName || 'h-7 w-7')} />
      {withText ? <span className="text-xl font-extrabold leading-none tracking-[-0.03em]">Arion</span> : <span className="sr-only">Arion</span>}
    </span>
  )
}
