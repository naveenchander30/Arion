import { forwardRef } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from '../../lib/cn'

const VARIANTS = {
  primary: 'bg-inverse text-inverse-fg hover:bg-inverse/90 active:bg-inverse/80',
  secondary: 'border border-line bg-surface text-fg shadow-card hover:bg-surface-2 active:bg-surface-3',
  ghost: 'text-fg-muted hover:bg-surface-2 hover:text-fg active:bg-surface-3',
  danger: 'border border-danger/25 bg-danger/10 text-danger hover:bg-danger/15 active:bg-danger/20',
}

const SIZES = {
  sm: 'h-8 gap-1.5 rounded-lg px-2.5 text-[13px]',
  md: 'h-9 gap-2 rounded-lg px-3.5 text-sm',
  lg: 'h-11 gap-2 rounded-xl px-5 text-[15px]',
  icon: 'h-8 w-8 rounded-lg',
}

/**
 * The one button. Renders an <a> when given `href`, otherwise a <button>.
 * `loading` shows a spinner and blocks clicks without changing the width much.
 */
const Button = forwardRef(function Button(
  { variant = 'secondary', size = 'md', loading = false, disabled = false, className, children, href, type, ...props },
  ref,
) {
  const classes = cn(
    'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-colors duration-150',
    'disabled:pointer-events-none disabled:opacity-50',
    VARIANTS[variant],
    SIZES[size],
    className,
  )

  if (href) {
    return (
      <a ref={ref} href={href} className={classes} {...props}>
        {children}
      </a>
    )
  }

  return (
    <button
      ref={ref}
      type={type || 'button'}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  )
})

export default Button
