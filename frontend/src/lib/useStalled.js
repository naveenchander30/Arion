import { useEffect, useState } from 'react'
import { parseApiDate } from './format'

const QUEUE_LIMIT_MS = 90_000
const SILENCE_LIMIT_MS = 5 * 60_000
const AGE_LIMIT_MS = 12 * 3600_000

/**
 * Decide whether an in-flight job has probably died.
 *
 * The API has no heartbeat and no cancel, so a job whose worker crashed stays
 * "running" for ever. We call it stalled when it has waited in the queue too
 * long, has reported nothing new for several minutes, or is implausibly old.
 * Returns null, 'queued' or 'silent'.
 */
export function stalledReason(job, lastChangeAt, now) {
  if (!job) return null
  const started = parseApiDate(job.started_at)
  const age = started ? now - started.getTime() : 0

  if (job.status === 'pending') return age > QUEUE_LIMIT_MS ? 'queued' : null
  if (job.status === 'running') {
    if (age > AGE_LIMIT_MS) return 'silent'
    return now - lastChangeAt > SILENCE_LIMIT_MS ? 'silent' : null
  }
  return null
}

/** Track when a job last reported something new and report if it has stalled. */
export function useStalled(job, now) {
  const signature = job
    ? [job.id, job.status, job.progress_percentage, job.added_tracks, job.failed_tracks, job.current_track_name].join('|')
    : ''
  const [lastChangeAt, setLastChangeAt] = useState(() => Date.now())

  useEffect(() => {
    setLastChangeAt(Date.now())
  }, [signature])

  return stalledReason(job, lastChangeAt, now)
}
