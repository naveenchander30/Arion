import { useSyncExternalStore } from 'react'

/**
 * A very small hash router (#/sync, #/review/<jobId>).
 *
 * Hash URLs need no server rewrite rules, so the same build works when served
 * by Flask, nginx, or any static host, and the OAuth callbacks that land on
 * `/?auth=...` keep working unchanged.
 */

const ROUTES = [
  { name: 'overview', pattern: /^\/$/ },
  { name: 'sync', pattern: /^\/sync$/ },
  { name: 'review', pattern: /^\/review$/ },
  { name: 'review', pattern: /^\/review\/([^/]+)$/, params: ['jobId'] },
  { name: 'schedules', pattern: /^\/schedules$/ },
  { name: 'settings', pattern: /^\/settings$/ },
]

export function currentPath() {
  const hash = window.location.hash.replace(/^#/, '')
  const path = hash.split('?')[0]
  return path.startsWith('/') ? path : '/'
}

/** A hand-edited or truncated link can hold a broken escape such as "%E0%A4"; keep it as typed. */
function decode(segment) {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

export function matchRoute(path) {
  for (const route of ROUTES) {
    const match = path.match(route.pattern)
    if (match) {
      const params = {}
      ;(route.params || []).forEach((key, index) => {
        params[key] = decode(match[index + 1])
      })
      return { name: route.name, params, path }
    }
  }
  return { name: 'not-found', params: {}, path }
}

function subscribe(onChange) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

/** The current route, re-rendering the caller whenever the hash changes. */
export function useRoute() {
  const path = useSyncExternalStore(subscribe, currentPath, () => '/')
  return matchRoute(path)
}

export function navigate(to) {
  window.location.hash = to
}

export function hrefFor(to) {
  return `#${to}`
}

/** An in-app link. Plain anchors keep middle-click, copy-link and the back button working. */
export function Link({ to, children, ...props }) {
  return (
    <a href={hrefFor(to)} {...props}>
      {children}
    </a>
  )
}
