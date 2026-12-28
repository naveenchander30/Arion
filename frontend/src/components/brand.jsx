import { useEffect, useState } from 'react'
import { ArrowRight, Music2 } from 'lucide-react'
import { cn } from '../lib/cn'
import { confidenceLevel } from '../lib/format'
import { AUTO_MATCH_THRESHOLD, serviceName } from '../lib/constants'

/** Simplified service glyphs, used only to say which library something belongs to. */
export function ServiceIcon({ service, className = 'h-5 w-5', title }) {
  const label = title ?? serviceName(service)
  // Next to its own name the glyph is decoration; on its own it needs a name.
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true }
  if (service === 'spotify') {
    return (
      <svg viewBox="0 0 24 24" className={cn('shrink-0', className)} {...a11y}>
        <circle cx="12" cy="12" r="12" fill="#1ED760" />
        <path d="M6.2 9.2c3.9-1.2 8.5-.8 11.8 1.2" fill="none" stroke="#0b0b0f" strokeWidth="2.1" strokeLinecap="round" />
        <path d="M7 12.5c3.1-.9 6.8-.6 9.5 1" fill="none" stroke="#0b0b0f" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M7.8 15.5c2.4-.7 5-.4 7.1.8" fill="none" stroke="#0b0b0f" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    )
  }
  if (service === 'ytmusic') {
    return (
      <svg viewBox="0 0 24 24" className={cn('shrink-0', className)} {...a11y}>
        <circle cx="12" cy="12" r="12" fill="#FF0033" />
        <circle cx="12" cy="12" r="6.3" fill="none" stroke="#fff" strokeWidth="1.1" />
        <path d="M10.3 9v6l5-3z" fill="#fff" />
      </svg>
    )
  }
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center rounded-full bg-surface-3 text-fg-muted', className)} {...a11y}>
      <Music2 className="h-3 w-3" aria-hidden="true" />
    </span>
  )
}

/** "Spotify → YouTube Music" with icons. `compact` shows only the icons; `short` says "YT Music". */
export function Direction({ source, target, compact = false, short = false, className }) {
  if (compact) {
    return (
      <span
        className={cn('inline-flex items-center gap-1.5', className)}
        role="img"
        aria-label={`${serviceName(source)} to ${serviceName(target)}`}
      >
        <ServiceIcon service={source} title="" />
        <ArrowRight className="h-3.5 w-3.5 text-fg-subtle" aria-hidden="true" />
        <ServiceIcon service={target} title="" />
      </span>
    )
  }
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <ServiceIcon service={source} className="h-4 w-4" title="" />
      <span className="truncate">{serviceName(source, { short })}</span>
      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
      <span className="sr-only"> to </span>
      <ServiceIcon service={target} className="h-4 w-4" title="" />
      <span className="truncate">{serviceName(target, { short })}</span>
    </span>
  )
}

/** Cover image with a quiet placeholder when there is no art or it fails to load. */
export function AlbumArt({ src, alt = '', className = 'h-12 w-12' }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (!src || failed) {
    return (
      <div
        className={cn('flex shrink-0 items-center justify-center border border-line bg-surface-2 text-fg-subtle', className)}
        role={alt ? 'img' : undefined}
        aria-label={alt || undefined}
      >
        <Music2 className="h-[38%] w-[38%]" aria-hidden="true" />
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('shrink-0 bg-surface-2 object-cover', className)}
    />
  )
}

const CONFIDENCE = {
  high: { bar: 'bg-success', track: 'bg-success/20', label: 'Close' },
  medium: { bar: 'bg-warning', track: 'bg-warning/20', label: 'Possible' },
  low: { bar: 'bg-danger', track: 'bg-danger/20', label: 'Unlikely' },
}

/** The matcher's score for a candidate, as a number, a word and a bar (never colour alone). */
export function Confidence({ score, className }) {
  const value = Math.max(0, Math.min(1, Number(score) || 0))
  const percent = Math.round(value * 100)
  const meta = CONFIDENCE[confidenceLevel(value)]
  return (
    <div className={cn('w-[116px] shrink-0', className)} title={`Match score ${percent}%`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm text-fg-muted">{meta.label}</span>
        <span className="tnum text-[17px] font-extrabold tracking-tight text-fg">{percent}%</span>
      </div>
      <div className={cn('relative mt-1.5 h-1.5', meta.track)} aria-hidden="true">
        <div className={cn('h-full', meta.bar)} style={{ width: `${percent}%` }} />
        {/* The score at which Arion adds a song without asking. */}
        <span className="absolute -inset-y-1 w-0.5 bg-fg" style={{ left: `${AUTO_MATCH_THRESHOLD * 100}%` }} />
      </div>
    </div>
  )
}

export function GitHubIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.166 6.839 9.489.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.603-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.462-1.11-1.462-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.577.688.479C19.138 20.162 22 16.418 22 12c0-5.523-4.477-10-10-10z"
      />
    </svg>
  )
}

export function GoogleIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  )
}
