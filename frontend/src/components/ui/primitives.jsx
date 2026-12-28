import { useId } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'

/** A framed box for one self-contained thing. `as` lets it be a <section>, <li>, etc. */
export function Card({ as: Tag = 'div', className, children, ...props }) {
  return (
    <Tag className={cn('border-[1.5px] border-line-strong', className)} {...props}>
      {children}
    </Tag>
  )
}

/** Rows between rules: a heavy one above and below, light ones between. */
export function Rows({ as: Tag = 'ul', className, children, ...props }) {
  return (
    <Tag className={cn('divide-y divide-line border-y-[1.5px] border-y-fg', className)} {...props}>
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
        'inline-flex h-6 items-center gap-1.5 whitespace-nowrap px-2 text-[13px] font-semibold',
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
    <span className={cn('relative inline-flex h-2 w-2 shrink-0', className)} aria-hidden="true">
      {live && <span className={cn('absolute inset-0 animate-pulse-ring rounded-full', colors[tone])} />}
      <span className={cn('relative h-2 w-2 rounded-full', colors[tone])} />
    </span>
  )
}

const JOB_STATUS = {
  success: { label: 'Completed', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  running: { label: 'Syncing', tone: 'accent', live: true },
  pending: { label: 'Queued', tone: 'neutral', live: true },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
}

export function jobStatusMeta(status) {
  return JOB_STATUS[status] || { label: status || 'Unknown', tone: 'neutral' }
}

export function StatusBadge({ status, className }) {
  const meta = jobStatusMeta(status)
  return (
    <span className={cn('inline-flex items-center gap-2 whitespace-nowrap text-sm font-semibold text-fg', className)}>
      <Dot tone={meta.tone} live={meta.live} />
      {meta.label}
    </span>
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
        'relative inline-flex h-6 w-11 shrink-0 items-center border-[1.5px] transition-colors duration-200',
        'disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'border-accent bg-accent' : 'border-line-strong',
        className,
      )}
    >
      <span
        className={cn(
          'inline-block h-4 w-4 transition-transform duration-200',
          checked ? 'translate-x-[22px] bg-accent-fg' : 'translate-x-[3px] bg-line-strong',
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
      className={cn('inline-flex max-w-full overflow-x-auto border-[1.5px] border-line-strong', className)}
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
              'inline-flex items-center gap-1.5 whitespace-nowrap font-semibold transition-colors duration-150 focus-visible:-outline-offset-2',
              size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-3.5 text-sm',
              selected ? 'bg-inverse text-inverse-fg' : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
            )}
          >
            {option.icon}
            {option.label}
            {option.count != null && (
              <>
                {' '}
                <span className={cn('tnum font-normal', !selected && 'text-fg-subtle')}>{option.count}</span>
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
    <div className={cn('border-y-[1.5px] border-fg py-12', className)}>
      {Icon && <Icon className="mb-5 h-7 w-7 text-accent" strokeWidth={2.25} aria-hidden="true" />}
      <p className="display text-3xl text-fg">{title}</p>
      {description && <p className="mt-3 max-w-md font-serif text-lg text-fg-muted">{description}</p>}
      {action && <div className="mt-7">{action}</div>}
    </div>
  )
}

/** Inline message box for errors and notices that belong next to the thing they describe. */
export function Callout({ tone = 'neutral', icon: Icon, title, children, action, className }) {
  const tones = {
    neutral: 'border-line-strong bg-surface-2 text-fg-muted',
    accent: 'border-accent bg-accent/10 text-fg',
    warning: 'border-warning bg-warning/10 text-fg',
    danger: 'border-danger bg-danger/10 text-fg',
  }
  const iconTones = { neutral: 'text-fg-muted', accent: 'text-accent', warning: 'text-warning', danger: 'text-danger' }
  return (
    <div
      role={tone === 'danger' ? 'alert' : undefined}
      className={cn('flex items-start gap-3 border-l-4 px-4 py-3.5 text-[15px]', tones[tone], className)}
    >
      {Icon && <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', iconTones[tone])} aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        {title && <p className="font-bold text-fg">{title}</p>}
        {children && <div className={cn('text-fg-muted', title && 'mt-0.5')}>{children}</div>}
      </div>
      {action}
    </div>
  )
}

const INPUT_CLASSES =
  'w-full border-[1.5px] border-line-strong bg-surface px-3 text-[15px] text-fg placeholder:text-fg-subtle ' +
  'transition-colors hover:border-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 ' +
  'disabled:cursor-not-allowed disabled:opacity-60'

export function Input({ className, mono = false, ...props }) {
  return <input className={cn(INPUT_CLASSES, 'h-10', mono && 'font-mono text-[13px]', className)} {...props} />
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
          'w-full appearance-none border-[1.5px] border-line-strong bg-surface pl-3 pr-8 text-fg transition-colors',
          'hover:border-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25',
          'disabled:cursor-not-allowed disabled:opacity-60',
          size === 'sm' ? 'h-9 text-sm' : 'h-10 text-[15px]',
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
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold text-fg">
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
    <kbd className="inline-flex h-6 min-w-6 items-center justify-center border border-line-strong px-1 font-mono text-xs font-medium text-fg-muted">
      {children}
    </kbd>
  )
}

/** Small label above the thing it names. */
export function Eyebrow({ className, children }) {
  return <p className={cn('font-serif text-base italic leading-tight text-fg-subtle', className)}>{children}</p>
}
