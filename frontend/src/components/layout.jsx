import { ArrowLeft } from 'lucide-react'
import { exitDemo } from '../api'
import { cn } from '../lib/cn'
import { REPO_URL } from '../lib/constants'
import { Link } from '../lib/router'
import Logo from './Logo'
import { NAV_ITEMS, ThemeToggle } from './TopNav'

/** The column every page shares, so titles stay put as you move around. */
export const COLUMN = 'mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-10'

/**
 * Standard page frame: title, optional actions, content. `width` narrows the
 * content for reading; `quiet` shrinks the title for a page that opens with a
 * statement of its own.
 */
export function Page({ title, description, actions, back, width = 'max-w-none', quiet = false, children }) {
  return (
    <div className={cn(COLUMN, 'animate-fade-up pb-28 pt-8 md:pb-20', quiet ? 'md:pt-10' : 'md:pt-14')}>
      <div className={width}>
        {back && (
          <Link
            to={back.to}
            className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-fg-muted transition-colors hover:text-fg"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <header className={cn('flex flex-wrap items-end justify-between gap-x-6 gap-y-5', quiet ? 'mb-4' : 'mb-9 md:mb-12')}>
          <div className="min-w-0">
            <h1 className={quiet ? 'font-serif text-lg italic text-fg-subtle' : 'display text-[40px] text-fg md:text-[56px]'}>{title}</h1>
            {description && <div className="mt-3 max-w-2xl text-pretty font-serif text-lg leading-snug text-fg-muted md:text-xl">{description}</div>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
        {children}
      </div>
    </div>
  )
}

export function SectionHeading({ title, action, className }) {
  return (
    <div className={cn('mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3', className)}>
      <h2 className="text-xl font-extrabold tracking-[-0.02em] text-fg">{title}</h2>
      {action}
    </div>
  )
}

/** Shown across the top of the app while it runs on sample data. */
export function DemoBanner() {
  return (
    <div className="bg-accent text-sm text-accent-fg">
      <div className={cn(COLUMN, 'flex items-center gap-x-4 py-2')}>
        <span className="shrink-0 font-bold">Demo mode</span>
        <span className="hidden truncate md:inline">Sample library and a simulated sync. Nothing leaves your browser.</span>
        <span className="truncate md:hidden">Sample data only</span>
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          className="ml-auto hidden shrink-0 font-bold underline underline-offset-4 focus-visible:outline-current sm:inline"
        >
          Self-host the real thing
        </a>
        <button
          type="button"
          onClick={exitDemo}
          className="ml-auto shrink-0 font-bold underline underline-offset-4 focus-visible:outline-current sm:ml-0"
        >
          Exit demo
        </button>
      </div>
    </div>
  )
}

export function MobileTopBar() {
  return (
    <div className="flex h-14 shrink-0 items-center justify-between border-b-[1.5px] border-fg bg-canvas px-4 md:hidden">
      <Link to="/" aria-label="Arion home">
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
      className="fixed inset-x-0 bottom-0 z-40 border-t-[1.5px] border-fg bg-canvas pb-[env(safe-area-inset-bottom)] md:hidden"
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
                  'relative flex h-[60px] flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors',
                  active ? 'text-fg before:absolute before:inset-x-2 before:-top-[1.5px] before:h-1 before:bg-accent' : 'text-fg-subtle',
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                {item.label}
                {item.name === 'review' && reviewCount > 0 && (
                  <span className="absolute right-[calc(50%-18px)] top-2.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-canvas" aria-hidden="true" />
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
