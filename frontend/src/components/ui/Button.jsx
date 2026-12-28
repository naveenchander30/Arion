import { forwardRef } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from '../../lib/cn'

const VARIANTS = {
  primary: 'bg-inverse text-inverse-fg hover:bg-accent hover:text-accent-fg',
  accent: 'bg-accent text-accent-fg hover:bg-fg hover:text-canvas',
  secondary: 'border-[1.5px] border-line-strong text-fg hover:border-fg hover:bg-surface-2',
  ghost: 'text-fg-muted hover:bg-surface-2 hover:text-fg',
  danger: 'border-[1.5px] border-danger text-danger hover:bg-danger hover:text-canvas',
}

const SIZES = {
  sm: 'h-9 gap-1.5 px-3 text-sm',
  md: 'h-10 gap-2 px-4 text-[15px]',
  lg: 'h-14 gap-2.5 px-6 text-[17px]',
  icon: 'h-9 w-9',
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
    'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-bold transition-[color,background-color,border-color,transform] duration-150 active:translate-y-0.5',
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
