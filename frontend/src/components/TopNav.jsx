import { ArrowLeftRight, CalendarClock, LayoutDashboard, ListChecks, LogOut, Moon, Settings, Sun } from 'lucide-react'
import { cn } from '../lib/cn'
import { SERVICE_IDS, serviceName } from '../lib/constants'
import { initials } from '../lib/format'
import { Link } from '../lib/router'
import { useTheme } from '../lib/theme'
import { ServiceIcon } from './brand'
import Logo from './Logo'

export const NAV_ITEMS = [
  { name: 'overview', to: '/', label: 'Overview', icon: LayoutDashboard },
  { name: 'sync', to: '/sync', label: 'Sync', icon: ArrowLeftRight },
  { name: 'review', to: '/review', label: 'Review', icon: ListChecks },
  { name: 'schedules', to: '/schedules', label: 'Schedules', icon: CalendarClock },
  { name: 'settings', to: '/settings', label: 'Settings', icon: Settings },
]

const ICON_BUTTON = 'flex h-9 w-9 shrink-0 items-center justify-center text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg'

export function ThemeToggle({ className }) {
  const { resolved, setTheme } = useTheme()
  const next = resolved === 'dark' ? 'light' : 'dark'
  const Icon = resolved === 'dark' ? Sun : Moon
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={cn(ICON_BUTTON, className)}
    >
      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
    </button>
  )
}

/** One service: its icon while connected, a way to connect it while not. */
function Connection({ service, connected, loaded, onConnect }) {
  const name = serviceName(service)
  if (!loaded) return <span className="skeleton h-5 w-5" aria-hidden="true" />
  if (connected) {
    return (
      <span className="flex" title={`${name} is connected`}>
        <ServiceIcon service={service} title={name} />
        <span className="sr-only">Connected</span>
      </span>
    )
  }
  return (
    <button
      type="button"
      onClick={() => onConnect(service)}
      title={`Connect ${name}`}
      className="flex h-9 items-center gap-2 border-[1.5px] border-accent px-2.5 text-sm font-bold text-fg transition-colors hover:bg-accent hover:text-accent-fg"
    >
      <ServiceIcon service={service} className="h-4 w-4" title="" />
      Connect
    </button>
  )
}

/**
 * The bar across the top on desktop: where you are, what needs attention (the
 * review count) and whether both libraries are connected.
 */
export default function TopNav({
  currentPage,
  connections,
  connectionsLoaded = true,
  reviewCount = 0,
  onConnect,
  username,
  showLogout = false,
  onLogout,
}) {
  return (
    <header className="hidden shrink-0 border-b-[1.5px] border-fg bg-canvas md:block">
      <div className="mx-auto flex h-[68px] w-full max-w-[1280px] items-center gap-6 px-6 lg:gap-9 lg:px-10">
        <Link to="/" aria-label="Arion home">
          <Logo />
        </Link>

        <nav aria-label="Main" className="h-full">
          <ul className="flex h-full gap-5 lg:gap-7">
            {NAV_ITEMS.map((item) => {
              const active = currentPage === item.name
              return (
                <li key={item.name}>
                  <Link
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative flex h-full items-center gap-2 text-[15px] font-semibold transition-colors duration-150',
                      'after:absolute after:inset-x-0 after:-bottom-[3px] after:h-1 after:origin-left after:bg-accent after:transition-transform after:duration-200',
                      active ? 'text-fg after:scale-x-100' : 'text-fg-muted after:scale-x-0 hover:text-fg hover:after:scale-x-100',
                    )}
                  >
                    {item.label}
                    {item.name === 'review' && reviewCount > 0 && (
                      <>
                        <span className="sr-only">
                          , {reviewCount} {reviewCount === 1 ? 'track' : 'tracks'} to review
                        </span>
                        <span
                          className="tnum inline-flex h-5 min-w-5 items-center justify-center bg-accent px-1.5 text-[13px] font-bold text-accent-fg"
                          aria-hidden="true"
                        >
                          {reviewCount > 99 ? '99+' : reviewCount}
                        </span>
                      </>
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-2.5">
          {SERVICE_IDS.map((service) => (
            <Connection
              key={service}
              service={service}
              connected={Boolean(connections?.[service])}
              loaded={connectionsLoaded}
              onConnect={onConnect}
            />
          ))}
          <span className="mx-1 h-6 w-px bg-line" aria-hidden="true" />
          {showLogout ? (
            <>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-surface-3 text-xs font-bold text-fg lg:hidden" title={username || undefined}>
                {initials(username)}
              </span>
              <span className="hidden max-w-[140px] truncate text-sm font-semibold text-fg-muted lg:inline" title={username || undefined}>
                {username || 'Signed in'}
              </span>
              <button type="button" onClick={onLogout} aria-label="Log out" title="Log out" className={ICON_BUTTON}>
                <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            </>
          ) : (
            <span className="hidden text-sm text-fg-subtle xl:inline">Self-hosted</span>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
