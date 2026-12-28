import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { endpoints, IS_DEMO } from '../api'
import { usePolling } from './usePolling'

const AppDataContext = createContext(null)

const ACTIVE_STATUSES = new Set(['running', 'pending'])
export const isActive = (job) => ACTIVE_STATUSES.has(job?.status)

const pickListFields = (job) => ({
  status: job.status,
  progress_percentage: job.progress_percentage,
  added_tracks: job.added_tracks,
  failed_tracks: job.failed_tracks,
  completed_at: job.completed_at,
})

/** Poll quickly only while a sync is in flight; otherwise stay quiet. */
const ACTIVE_POLL_MS = IS_DEMO ? 900 : 2500
const IDLE_POLL_MS = 10_000
const AUTH_POLL_MS = 20_000

/**
 * Server state shared by every screen inside the app shell: which services
 * are connected, the recent job list and the detail of the job in flight.
 */
export function AppDataProvider({ children, onUnauthorized }) {
  const [connections, setConnections] = useState({ spotify: false, ytmusic: false })
  const [connectionsLoaded, setConnectionsLoaded] = useState(false)
  const [jobs, setJobs] = useState([])
  const [jobsLoaded, setJobsLoaded] = useState(false)
  const [activeJob, setActiveJob] = useState(null)
  const [unreachable, setUnreachable] = useState(false)

  // Keep the latest callback without making every refresh function depend on it.
  const unauthorized = useRef(onUnauthorized)
  useEffect(() => {
    unauthorized.current = onUnauthorized
  })

  const handleError = useCallback((error) => {
    if (error?.response?.status === 401) unauthorized.current?.()
    else if (!error?.response) setUnreachable(true)
  }, [])

  const refreshConnections = useCallback(async () => {
    try {
      const { data } = await endpoints.auth.status()
      setConnections({ spotify: Boolean(data?.spotify), ytmusic: Boolean(data?.ytmusic) })
      setConnectionsLoaded(true)
      setUnreachable(false)
    } catch (error) {
      handleError(error)
    }
  }, [handleError])

  const refreshJobs = useCallback(async () => {
    try {
      const { data } = await endpoints.jobs.getByUser()
      let list = Array.isArray(data) ? data : []

      // The list omits the live fields (current track, totals); the detail has them.
      let detail = null
      const active = list.find(isActive)
      if (active) {
        try {
          detail = (await endpoints.jobs.getById(active.id)).data
          // The two requests are moments apart; show one set of numbers everywhere.
          list = list.map((job) => (job.id === detail.id ? { ...job, ...pickListFields(detail) } : job))
        } catch {
          detail = active
        }
      }

      setJobs(list)
      setActiveJob(detail)
      setJobsLoaded(true)
      setUnreachable(false)
    } catch (error) {
      handleError(error)
    }
  }, [handleError])

  const hasActiveJob = Boolean(activeJob)
  usePolling(refreshJobs, hasActiveJob ? ACTIVE_POLL_MS : IDLE_POLL_MS)
  usePolling(refreshConnections, AUTH_POLL_MS)

  const refresh = useCallback(() => Promise.all([refreshConnections(), refreshJobs()]), [refreshConnections, refreshJobs])

  const value = useMemo(
    () => ({
      connections,
      connectionsLoaded,
      jobs,
      jobsLoaded,
      activeJob,
      unreachable,
      refresh,
      refreshJobs,
      refreshConnections,
    }),
    [connections, connectionsLoaded, jobs, jobsLoaded, activeJob, unreachable, refresh, refreshJobs, refreshConnections],
  )

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
}

export function useAppData() {
  const context = useContext(AppDataContext)
  if (!context) throw new Error('useAppData must be used inside <AppDataProvider>')
  return context
}

/** Totals across the jobs the API returned (it sends the 50 most recent). */
export function summarizeJobs(jobs) {
  let matched = 0
  let toReview = 0
  for (const job of jobs) {
    matched += job.added_tracks || 0
    toReview += job.failed_tracks || 0
  }
  return { syncs: jobs.length, matched, toReview }
}
