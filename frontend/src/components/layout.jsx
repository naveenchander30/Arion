import { ArrowLeft, FlaskConical } from 'lucide-react'
import { exitDemo } from '../api'
import { cn } from '../lib/cn'
import { REPO_URL } from '../lib/constants'
import { Link } from '../lib/router'
import Logo from './Logo'
import { NAV_ITEMS, ThemeToggle } from './Sidebar'

/**
 * Standard page frame: title row, optional actions, content.
 * Every page shares the same outer column, so the title sits in the same place
 * as you move around; `width` narrows the content inside it for reading-width pages.
 */
export function Page({ title, description, actions, back, width = 'max-w-none', children }) {
  return (
    <div className="mx-auto w-full max-w-[1080px] animate-fade-up px-4 pb-28 pt-6 sm:px-6 md:px-10 md:pb-16 md:pt-10">
      <div className={width}>
        {back && (
          <Link
            to={back.to}
            className="mb-4 inline-flex items-center gap-1.5 rounded-md text-[13px] font-medium text-fg-muted transition-colors hover:text-fg"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <header className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-fg sm:text-2xl">{title}</h1>
            {description && <p className="mt-1.5 max-w-2xl text-sm text-fg-muted">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
        {children}
      </div>
    </div>
  )
}

export function SectionHeading({ title, description, action, className }) {
  return (
    <div className={cn('mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2', className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold tracking-tight text-fg">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-fg-muted">{description}</p>}
      </div>
      {action}
    </div>
  )
}

/** Shown across the top of the app while it runs on sample data. */
export function DemoBanner() {
  return (
    <div className="flex items-center justify-center gap-x-3 border-b border-accent/20 bg-accent/10 px-4 py-2 text-[13px] text-fg">
      <span className="inline-flex shrink-0 items-center gap-1.5 font-medium">
        <FlaskConical className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
        Demo mode
      </span>
      <span className="hidden truncate text-fg-muted md:inline">Sample library and a simulated sync. Nothing leaves your browser.</span>
      <span className="truncate text-fg-muted md:hidden">Sample data only</span>
      <a
        href={REPO_URL}
        target="_blank"
        rel="noreferrer"
        className="hidden shrink-0 font-medium text-accent underline-offset-4 hover:underline sm:inline"
      >
        Self-host the real thing
      </a>
      <button
        type="button"
        onClick={exitDemo}
        className="shrink-0 font-medium text-fg-muted underline-offset-4 hover:text-fg hover:underline"
      >
        Exit demo
      </button>
    </div>
  )
}

export function MobileTopBar() {
  return (
    <div className="flex h-12 shrink-0 items-center justify-between border-b border-line bg-canvas px-4 md:hidden">
      <Link to="/" aria-label="MuSync home" className="rounded-md">
        <Logo markClassName="h-6 w-6" />
      </Link>
      <ThemeToggle />
    </div>
  )
}

export function MobileNav({ currentPage, reviewCount = 0 }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto flex max-w-md items-stretch justify-between px-2">
        {NAV_ITEMS.map((item) => {
          const active = currentPage === item.name
          const Icon = item.icon
          return (
            <li key={item.name} className="flex-1">
              <Link
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex h-14 flex-col items-center justify-center gap-1 rounded-lg text-2xs font-medium transition-colors',
                  active ? 'text-fg' : 'text-fg-subtle hover:text-fg-muted',
                )}
              >
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                {item.label}
                {item.name === 'review' && reviewCount > 0 && (
                  <span className="absolute right-[calc(50%-18px)] top-2 h-2 w-2 rounded-full bg-warning ring-2 ring-canvas" aria-hidden="true" />
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
