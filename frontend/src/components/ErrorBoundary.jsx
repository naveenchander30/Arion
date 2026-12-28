import { Component } from 'react'
import { REPO_URL } from '../lib/constants'
import Logo from './Logo'
import Button from './ui/Button'

/**
 * Last line of defence: if a screen throws while rendering, show a way out
 * instead of a blank page. Deliberately free of context (theme, toasts, data)
 * so it still renders when one of those is what broke.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('MuSync crashed while rendering', error, info?.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-6 py-16 text-center text-fg">
        <Logo markClassName="h-9 w-9" withText={false} />
        <h1 className="mt-6 text-[22px] font-semibold tracking-tight">Something broke on this screen</h1>
        <p className="mt-2 max-w-md text-sm text-fg-muted">
          Your syncs and schedules are safe on the server; this is a display problem. Reloading usually clears it.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={() => window.location.reload()}>
            Reload
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              window.location.hash = '#/'
              window.location.reload()
            }}
          >
            Back to overview
          </Button>
        </div>
        <details className="mt-8 w-full max-w-md text-left">
          <summary className="cursor-pointer text-[13px] text-fg-subtle">Details for a bug report</summary>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-surface-2 p-3 font-mono text-xs text-fg-muted">
            {String(error?.message || error)}
          </pre>
          <a
            href={`${REPO_URL}/issues`}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block text-[13px] font-medium text-accent underline-offset-4 hover:underline"
          >
            Report it on GitHub
          </a>
        </details>
      </div>
    )
  }
}
