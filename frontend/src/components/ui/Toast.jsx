import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { cn } from '../../lib/cn'

const ToastContext = createContext(null)

const TONES = {
  success: { icon: CircleCheck, className: 'text-success' },
  error: { icon: CircleAlert, className: 'text-danger' },
  info: { icon: Info, className: 'text-accent' },
}

const DEFAULT_DURATION = 4500

/**
 * App-wide notifications. Replaces window.alert():
 *   const toast = useToast()
 *   toast({ title: 'Sync started', description: 'You can leave this page.' })
 *   toast.error('Could not save')
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const timers = useRef(new Map())
  const counter = useRef(0)

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setToasts((current) => current.filter((item) => item.id !== id))
  }, [])

  const push = useCallback(
    (input) => {
      const options = typeof input === 'string' ? { title: input } : input
      counter.current += 1
      const id = counter.current
      const entry = { id, tone: 'success', duration: DEFAULT_DURATION, ...options }
      setToasts((current) => [...current.slice(-3), entry])
      if (entry.duration > 0) timers.current.set(id, setTimeout(() => dismiss(id), entry.duration))
      return id
    },
    [dismiss],
  )

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach((timer) => clearTimeout(timer))
  }, [])

  const api = useMemo(() => {
    const toast = (input) => push(input)
    toast.success = (title, description) => push({ title, description, tone: 'success' })
    toast.error = (title, description) => push({ title, description, tone: 'error', duration: 7000 })
    toast.info = (title, description) => push({ title, description, tone: 'info' })
    toast.dismiss = dismiss
    return toast
  }, [push, dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-[76px] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6 md:items-end md:px-6"
      >
        {toasts.map((item) => {
          const tone = TONES[item.tone] || TONES.info
          const Icon = tone.icon
          return (
            <div
              key={item.id}
              role={item.tone === 'error' ? 'alert' : 'status'}
              className="pointer-events-auto flex w-full max-w-sm animate-scale-in items-start gap-3 rounded-xl border border-line bg-surface px-3.5 py-3 shadow-pop"
            >
              <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', tone.className)} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-fg">{item.title}</p>
                {item.description && (
                  // Server errors can be a paragraph of stack-trace prose. Show the start; the rest is in the tooltip.
                  <p
                    className="mt-0.5 line-clamp-3 break-words text-[13px] text-fg-muted"
                    title={typeof item.description === 'string' && item.description.length > 120 ? item.description : undefined}
                  >
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="-mr-1 -mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside <ToastProvider>')
  return context
}
