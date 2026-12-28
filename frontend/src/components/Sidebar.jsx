import { ArrowLeftRight, CalendarClock, LayoutDashboard, ListChecks, LogOut, Moon, Settings, Sun } from 'lucide-react'
import { cn } from '../lib/cn'
import { SERVICE_IDS, serviceName } from '../lib/constants'
import { initials } from '../lib/format'
import { Link } from '../lib/router'
import { useTheme } from '../lib/theme'
import { ServiceIcon } from './brand'
import Logo from './Logo'
import { Dot, Eyebrow } from './ui/primitives'

export const NAV_ITEMS = [
  { name: 'overview', to: '/', label: 'Overview', icon: LayoutDashboard },
  { name: 'sync', to: '/sync', label: 'Sync', icon: ArrowLeftRight },
  { name: 'review', to: '/review', label: 'Review', icon: ListChecks },
  { name: 'schedules', to: '/schedules', label: 'Schedules', icon: CalendarClock },
  { name: 'settings', to: '/settings', label: 'Settings', icon: Settings },
]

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
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg',
        className,
      )}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  )
}

function ConnectionRow({ service, connected, loaded, onConnect }) {
  return (
    <li className="flex h-9 items-center gap-2.5 rounded-lg px-2.5">
      <ServiceIcon service={service} className="h-4 w-4" title="" />
      <span className="min-w-0 flex-1 truncate text-[13px] text-fg-muted">{serviceName(service)}</span>
      {!loaded ? (
        <span className="skeleton h-3 w-12" />
      ) : connected ? (
        <span className="inline-flex items-center gap-1.5 text-xs text-fg-subtle">
          <Dot tone="success" />
          Connected
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onConnect(service)}
          className="rounded-md px-1.5 py-0.5 text-xs font-medium text-accent transition-colors hover:bg-accent/10"
        >
          Connect
        </button>
      )}
    </li>
  )
}

/**
 * Desktop navigation rail: where you are, what needs attention (the review
 * count) and whether both libraries are connected.
 */
export default function Sidebar({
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
    <aside className="hidden w-[236px] shrink-0 flex-col border-r border-line bg-canvas md:flex">
      <div className="flex h-14 items-center px-4">
        <Link to="/" aria-label="MuSync home" className="rounded-md">
          <Logo markClassName="h-6 w-6" />
        </Link>
      </div>

      <nav aria-label="Main" className="px-2 pt-2">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const active = currentPage === item.name
            const Icon = item.icon
            return (
              <li key={item.name}>
                <Link
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] font-medium transition-colors duration-150',
                    active ? 'bg-surface-2 text-fg' : 'text-fg-muted hover:bg-surface-2/60 hover:text-fg',
                  )}
                >
                  <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-fg' : 'text-fg-subtle')} aria-hidden="true" />
                  <span className="flex-1">{item.label}</span>
                  {item.name === 'review' && reviewCount > 0 && (
                    <>
                      <span className="sr-only">
                        , {reviewCount} {reviewCount === 1 ? 'track' : 'tracks'} to review
                      </span>
                      <span
                        className="tnum inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-warning/15 px-1.5 text-2xs font-semibold text-warning"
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

      <div className="mt-auto px-2 pb-3">
        <Eyebrow className="px-2.5 pb-1.5">Connections</Eyebrow>
        <ul>
          {SERVICE_IDS.map((service) => (
            <ConnectionRow
              key={service}
              service={service}
              connected={Boolean(connections?.[service])}
              loaded={connectionsLoaded}
              onConnect={onConnect}
            />
          ))}
        </ul>

        <div className="mt-3 flex items-center gap-2 border-t border-line px-1 pt-3">
          {showLogout ? (
            <>
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-2xs font-semibold text-fg-muted"
                aria-hidden="true"
              >
                {initials(username)}
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-fg-muted" title={username || undefined}>
                {username || 'Signed in'}
              </span>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <span className="flex-1 px-1.5 text-xs text-fg-subtle">Self-hosted</span>
          )}
          <ThemeToggle />
        </div>
      </div>
    </aside>
  )
}
