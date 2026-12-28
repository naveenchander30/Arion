import { useEffect, useState } from 'react'
import { ArrowLeftRight, ArrowRight, Check, Info, Play, TriangleAlert, X } from 'lucide-react'
import { endpoints, errorMessage } from '../api'
import { isActive, useAppData } from '../lib/appData'
import { cn } from '../lib/cn'
import { AUTO_MATCH_THRESHOLD, otherService, serviceName } from '../lib/constants'
import { elapsedBetween, formatCount } from '../lib/format'
import { hrefFor } from '../lib/router'
import { useConnect } from '../lib/useConnect'
import { useNow } from '../lib/useNow'
import { useStalled } from '../lib/useStalled'
import { ServiceIcon } from './brand'
import { Page } from './layout'
import LiveSyncCard from './LiveSyncCard'
import Button from './ui/Button'
import { Callout, Card, Dot, Eyebrow, Skeleton } from './ui/primitives'
import { useToast } from './ui/Toast'

function ServiceSlot({ role, service, connected, loaded, onConnect, pending }) {
  return (
    <div className="min-w-0 flex-1 rounded-xl border border-line bg-surface-2/50 p-4">
      <Eyebrow>{role}</Eyebrow>
      <div className="mt-3 flex items-center gap-3">
        <ServiceIcon service={service} className="h-9 w-9" title="" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold tracking-tight text-fg">{serviceName(service)}</p>
          {!loaded ? (
            <Skeleton className="mt-1.5 h-3 w-20" />
          ) : connected ? (
            <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-fg-muted">
              <Dot tone="success" />
              Connected
            </p>
          ) : (
            <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-warning">
              <Dot tone="warning" />
              Not connected
            </p>
          )}
        </div>
        {loaded && !connected && (
          <Button variant="secondary" size="sm" onClick={() => onConnect(service)} loading={pending === service}>
            Connect
          </Button>
        )}
      </div>
    </div>
  )
}

function Step({ number, children }) {
  return (
    <li className="flex gap-3.5">
      <span
        className="tnum mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-3 font-mono text-2xs font-medium text-fg-muted"
        aria-hidden="true"
      >
        {number}
      </span>
      <span className="text-sm leading-relaxed text-fg-muted">{children}</span>
    </li>
  )
}

/** Shown after a sync that was started from this page has finished. */
function SyncResult({ job, onDismiss }) {
  const ok = job.status === 'success'
  const took = job.completed_at ? elapsedBetween(job.started_at, job.completed_at) : null
  const toReview = job.failed_tracks || 0

  return (
    <Card as="section" aria-label="Sync result" className="animate-scale-in p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <span
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
            ok ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger',
          )}
          aria-hidden="true"
        >
          {ok ? <Check className="h-5 w-5" /> : <X className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold tracking-tight text-fg">{ok ? 'Sync complete' : 'Sync failed'}</h2>
          {ok ? (
            <p className="mt-1 text-sm text-fg-muted">
              <span className="tnum font-medium text-fg">{formatCount(job.added_tracks)}</span> matched
              {' · '}
              <span className="tnum font-medium text-fg">{formatCount(toReview)}</span> to review
              {took && ` · took ${took}`}
            </p>
          ) : (
            <p className="mt-1 break-words font-mono text-[13px] leading-relaxed text-fg-muted">
              {job.error_message || 'The server did not record a reason.'}
            </p>
          )}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onDismiss}>
          {ok ? 'Done' : 'Dismiss'}
        </Button>
        {toReview > 0 && (
          <Button variant="primary" href={hrefFor(`/review/${job.id}`)}>
            Review {formatCount(toReview)} {toReview === 1 ? 'track' : 'tracks'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    </Card>
  )
}

const STARTED_KEY = 'musync_started_job'

function readStartedJob() {
  try {
    return sessionStorage.getItem(STARTED_KEY)
  } catch {
    return null
  }
}

function writeStartedJob(jobId) {
  try {
    if (jobId) sessionStorage.setItem(STARTED_KEY, jobId)
    else sessionStorage.removeItem(STARTED_KEY)
  } catch {
    // Without storage the result card simply does not survive leaving the page.
  }
}

/** Start a sync: pick the direction, check both ends are connected, go. */
export default function SyncPanel() {
  const { connections, connectionsLoaded, jobs, activeJob, refreshJobs } = useAppData()
  const { connect, pending } = useConnect()
  const toast = useToast()
  const now = useNow(5000)

  const [source, setSource] = useState('spotify')
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState(null)
  // Kept for the tab's lifetime so the result is still here after a look at another screen.
  const [startedJobId, setStartedJobIdState] = useState(readStartedJob)
  const setStartedJobId = (jobId) => {
    writeStartedJob(jobId)
    setStartedJobIdState(jobId)
  }
  const [result, setResult] = useState(null)
  const [ignoreStalled, setIgnoreStalled] = useState(false)

  const target = otherService(source)
  const ready = connections[source] && connections[target]
  const stalled = useStalled(activeJob, now)
  const busy = Boolean(activeJob) && !(stalled && ignoreStalled)

  // When the sync started here finishes, load its final numbers (or its error).
  const startedJob = startedJobId ? jobs.find((job) => job.id === startedJobId) : null
  const finished = Boolean(startedJob) && !isActive(startedJob)
  useEffect(() => {
    if (!finished) return undefined
    let cancelled = false
    endpoints.jobs
      .getById(startedJobId)
      .then(({ data }) => {
        if (!cancelled) setResult(data)
      })
      .catch(() => {
        if (!cancelled) setResult(startedJob)
      })
    return () => {
      cancelled = true
    }
    // `startedJob` is read once when the job finishes; its identity changes on every poll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, startedJobId])

  const start = async () => {
    setStarting(true)
    setError(null)
    setResult(null)
    try {
      const request = source === 'spotify' ? endpoints.sync.spotifyToYt : endpoints.sync.ytToSpotify
      const { data } = await request()
      setIgnoreStalled(false)
      await refreshJobs()
      setStartedJobId(data.job_id)
      toast.success('Sync started', 'It keeps running if you leave this page.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Could not start the sync.'))
      // The server records a sync before it queues it, so a failed start can still leave one behind.
      refreshJobs()
    } finally {
      setStarting(false)
    }
  }

  const sourceName = serviceName(source)
  const targetName = serviceName(target)
  const threshold = Math.round(AUTO_MATCH_THRESHOLD * 100)

  const startError = error && (
    <Callout tone="danger" icon={TriangleAlert} title="The sync did not start">
      {error}
    </Callout>
  )

  return (
    <Page title="Sync" description="Copy every playlist from one library to the other." width="max-w-[760px]">
      <div className="space-y-6">
        {result && !activeJob && (
          <SyncResult
            job={result}
            onDismiss={() => {
              setResult(null)
              setStartedJobId(null)
            }}
          />
        )}

        {/* The server records a sync before handing it to a worker. If that hand-off fails,
            the sync shows up as queued, and the reason must not disappear with the form. */}
        {busy && startError}

        {activeJob && <LiveSyncCard job={activeJob} />}

        {activeJob && stalled && !ignoreStalled && (
          <Callout
            tone="warning"
            icon={TriangleAlert}
            title={stalled === 'queued' ? 'No worker has picked this sync up' : 'This sync has gone quiet'}
            action={
              <Button variant="secondary" size="sm" onClick={() => setIgnoreStalled(true)}>
                Start another
              </Button>
            }
          >
            {stalled === 'queued'
              ? 'Check that the background worker is running. Until it is, queued syncs will wait here.'
              : 'It has not reported progress for a while. If the worker was restarted, it will not finish.'}
          </Callout>
        )}

        {busy ? (
          !stalled && (
            <p className="text-center text-[13px] text-fg-subtle">
              You can start another sync when this one finishes. It keeps running if you leave this page.
            </p>
          )
        ) : (
          <>
            <Card as="section" aria-label="Direction" className="p-4 sm:p-5">
              <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
                <ServiceSlot
                  role="From"
                  service={source}
                  connected={connections[source]}
                  loaded={connectionsLoaded}
                  onConnect={connect}
                  pending={pending}
                />
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={() => setSource(target)}
                  aria-label={`Swap direction. Currently ${sourceName} to ${targetName}`}
                  title="Swap direction"
                  className="h-9 w-9 self-center rounded-full"
                >
                  <ArrowLeftRight className="h-4 w-4 rotate-90 sm:rotate-0" aria-hidden="true" />
                </Button>
                <ServiceSlot
                  role="To"
                  service={target}
                  connected={connections[target]}
                  loaded={connectionsLoaded}
                  onConnect={connect}
                  pending={pending}
                />
              </div>
            </Card>

            <section aria-labelledby="what-happens">
              <h2 id="what-happens" className="mb-3 text-[15px] font-semibold tracking-tight text-fg">
                What happens
              </h2>
              <ol className="space-y-2.5">
                <Step number={1}>
                  Reads every playlist in your <span className="text-fg">{sourceName}</span> library.
                </Step>
                <Step number={2}>
                  Searches <span className="text-fg">{targetName}</span> for each track and scores the results on title,
                  artist, album and length. Close calls also get a cover-art comparison.
                </Step>
                <Step number={3}>
                  Adds matches that score <span className="tnum text-fg">{threshold}%</span> or higher to a playlist with
                  the same name, creating it if it does not exist.
                </Step>
                <Step number={4}>Sets everything else aside for you to review. It never guesses.</Step>
              </ol>
            </section>

            <Callout icon={Info} title="Good to know">
              Sync only adds tracks; nothing is removed or reordered on either side. It does not yet compare against what
              is already in the target playlist, so running the same sync twice can leave duplicates.
            </Callout>

            {startError}

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <p className="text-[13px] text-fg-subtle">
                {!connectionsLoaded
                  ? 'Checking your connections…'
                  : ready
                    ? `Ready to copy ${sourceName} playlists to ${targetName}.`
                    : 'Connect both services to start.'}
              </p>
              <Button variant="primary" size="lg" onClick={start} disabled={!ready} loading={starting} className="ml-auto">
                {!starting && <Play className="h-4 w-4" aria-hidden="true" />}
                Start sync
              </Button>
            </div>
          </>
        )}
      </div>
    </Page>
  )
}
