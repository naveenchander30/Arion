import { useId } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'

/** A bordered surface. `as` lets it be a <section>, <li>, etc. */
export function Card({ as: Tag = 'div', className, children, ...props }) {
  return (
    <Tag className={cn('rounded-2xl border border-line bg-surface shadow-card', className)} {...props}>
      {children}
    </Tag>
  )
}

const BADGE_TONES = {
  neutral: 'bg-surface-2 text-fg-muted',
  accent: 'bg-accent/10 text-accent',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  danger: 'bg-danger/10 text-danger',
}

export function Badge({ tone = 'neutral', className, children, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-medium',
        BADGE_TONES[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  )
}

/** A small status dot; `live` adds an expanding ring to show something is in progress. */
export function Dot({ tone = 'neutral', live = false, className }) {
  const colors = {
    neutral: 'bg-fg-subtle',
    accent: 'bg-accent',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
  }
  return (
    <span className={cn('relative inline-flex h-1.5 w-1.5 shrink-0', className)} aria-hidden="true">
      {live && <span className={cn('absolute inset-0 animate-pulse-ring rounded-full', colors[tone])} />}
      <span className={cn('relative h-1.5 w-1.5 rounded-full', colors[tone])} />
    </span>
  )
}

const JOB_STATUS = {
  success: { label: 'Completed', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  running: { label: 'Syncing', tone: 'accent', live: true },
  pending: { label: 'Queued', tone: 'warning', live: true },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
}

export function jobStatusMeta(status) {
  return JOB_STATUS[status] || { label: status || 'Unknown', tone: 'neutral' }
}

export function StatusBadge({ status, className }) {
  const meta = jobStatusMeta(status)
  return (
    <Badge tone={meta.tone} className={className}>
      <Dot tone={meta.tone} live={meta.live} />
      {meta.label}
    </Badge>
  )
}

/** Determinate progress bar. Pass `indeterminate` while the amount is unknown. */
export function Progress({ value = 0, indeterminate = false, label, className, tone = 'accent' }) {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0))
  const fill = tone === 'success' ? 'bg-success' : 'bg-accent'
  const track = tone === 'success' ? 'bg-success/20' : 'bg-accent/20'
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : clamped}
      className={cn('relative h-1.5 w-full overflow-hidden rounded-full', track, className)}
    >
      {indeterminate ? (
        <div className={cn('absolute inset-y-0 w-2/5 animate-indeterminate rounded-full', fill)} />
      ) : (
        <div
          className={cn('h-full rounded-full transition-[width] duration-700 ease-out', fill)}
          style={{ width: `${clamped}%` }}
        />
      )}
    </div>
  )
}

/** Accessible on/off switch. */
export function Switch({ checked, onChange, label, disabled = false, className }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200',
        'disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-accent' : 'bg-fg/20',
        className,
      )}
    >
      <span
        className={cn(
          'inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200',
          checked ? 'translate-x-[18px]' : 'translate-x-0.5',
        )}
      />
    </button>
  )
}

/** A row of mutually exclusive options (filters, presets, theme). */
export function Segmented({ options, value, onChange, label, size = 'md', className }) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg bg-surface-2 p-0.5', className)}
    >
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors duration-150',
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-[13px]',
              selected ? 'bg-surface text-fg shadow-card' : 'text-fg-muted hover:text-fg',
            )}
          >
            {option.icon}
            {option.label}
            {option.count != null && (
              <>
                {' '}
                <span className="tnum text-fg-subtle">{option.count}</span>
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function Skeleton({ className }) {
  return <div className={cn('skeleton', className)} aria-hidden="true" />
}

export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-14 text-center', className)}>
      {Icon && (
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface-2 text-fg-muted">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
      <p className="text-[15px] font-medium text-fg">{title}</p>
      {description && <p className="mt-1.5 max-w-sm text-sm text-fg-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

/** Inline message box for errors and notices that belong next to the thing they describe. */
export function Callout({ tone = 'neutral', icon: Icon, title, children, action, className }) {
  const tones = {
    neutral: 'border-line bg-surface-2 text-fg-muted',
    accent: 'border-accent/25 bg-accent/10 text-fg',
    warning: 'border-warning/25 bg-warning/10 text-fg',
    danger: 'border-danger/25 bg-danger/10 text-fg',
  }
  const iconTones = { neutral: 'text-fg-muted', accent: 'text-accent', warning: 'text-warning', danger: 'text-danger' }
  return (
    <div
      role={tone === 'danger' ? 'alert' : undefined}
      className={cn('flex items-start gap-3 rounded-xl border px-3.5 py-3 text-sm', tones[tone], className)}
    >
      {Icon && <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', iconTones[tone])} aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium text-fg">{title}</p>}
        {children && <div className={cn('text-fg-muted', title && 'mt-0.5')}>{children}</div>}
      </div>
      {action}
    </div>
  )
}

const INPUT_CLASSES =
  'w-full rounded-lg border border-line bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle ' +
  'transition-colors hover:border-line-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 ' +
  'disabled:cursor-not-allowed disabled:opacity-60'

export function Input({ className, mono = false, ...props }) {
  return <input className={cn(INPUT_CLASSES, 'h-9', mono && 'font-mono text-[13px]', className)} {...props} />
}

export function Textarea({ className, mono = false, ...props }) {
  return <textarea className={cn(INPUT_CLASSES, 'resize-y py-2', mono && 'font-mono text-[13px]', className)} {...props} />
}

/** Native select, styled to match Input. Native keeps the platform picker on phones. */
export function Select({ className, size = 'md', children, ...props }) {
  return (
    <span className={cn('relative inline-flex', className)}>
      <select
        className={cn(
          'w-full appearance-none rounded-lg border border-line bg-surface pl-3 pr-8 text-fg transition-colors',
          'hover:border-line-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25',
          'disabled:cursor-not-allowed disabled:opacity-60',
          size === 'sm' ? 'h-8 text-[13px]' : 'h-9 text-sm',
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle"
        aria-hidden="true"
      />
    </span>
  )
}

/** Label + control + optional hint/error, wired together for screen readers. */
export function Field({ label, hint, error, children, className }) {
  const id = useId()
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-fg">
        {label}
      </label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-[13px] text-danger">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-1.5 text-[13px] text-fg-subtle">
            {hint}
          </p>
        )
      )}
    </div>
  )
}

export function Kbd({ children }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-line bg-surface-2 px-1 font-mono text-2xs font-medium text-fg-muted">
      {children}
    </kbd>
  )
}

/** Small uppercase section label. */
export function Eyebrow({ className, children }) {
  return (
    <p className={cn('text-2xs font-medium uppercase tracking-[0.08em] text-fg-subtle', className)}>{children}</p>
  )
}
