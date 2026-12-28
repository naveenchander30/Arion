import { useEffect, useState } from 'react'
import { ArrowLeftRight, Eye, Info, Play, TriangleAlert } from 'lucide-react'
import { endpoints, errorMessage } from '../api'
import { isActive, useAppData } from '../lib/appData'
import { AUTO_MATCH_THRESHOLD, otherService, serviceName } from '../lib/constants'
import { useCancel } from '../lib/useCancel'
import { useConnect } from '../lib/useConnect'
import { useNow } from '../lib/useNow'
import { useStalled } from '../lib/useStalled'
import { ServiceIcon } from './brand'
import { Page } from './layout'
import LiveSyncCard from './LiveSyncCard'
import { PreviewResult, SyncResult } from './SyncResult'
import Button from './ui/Button'
import { Callout, Card, Dot, Eyebrow, Skeleton } from './ui/primitives'
import { useToast } from './ui/Toast'

function ServiceSlot({ role, service, account, connected, loaded, onConnect, pending }) {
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
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] text-fg-muted">
              <Dot tone="success" />
              <span className="truncate">{account || 'Connected'}</span>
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
  const { connections, accounts, connectionsLoaded, jobs, activeJob, refreshJobs } = useAppData()
  const { connect, pending } = useConnect()
  const toast = useToast()
  const now = useNow(5000)

  const [source, setSource] = useState('spotify')
  const [starting, setStarting] = useState(null) // null | 'sync' | 'preview'
  const [error, setError] = useState(null)
  // Kept for the tab's lifetime so the result is still here after a look at another screen.
  const [startedJobId, setStartedJobIdState] = useState(readStartedJob)
  const setStartedJobId = (jobId) => {
    writeStartedJob(jobId)
    setStartedJobIdState(jobId)
  }
  const [result, setResult] = useState(null)
  const { cancel, cancelling } = useCancel(activeJob)

  const target = otherService(source)
  const ready = connections[source] && connections[target]
  const stalled = useStalled(activeJob, now)
  const busy = Boolean(activeJob)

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

  const start = async (from, { dryRun = false } = {}) => {
    setStarting(dryRun ? 'preview' : 'sync')
    setError(null)
    setSource(from)
    try {
      const request = from === 'spotify' ? endpoints.sync.spotifyToYt : endpoints.sync.ytToSpotify
      const { data } = await request({ dryRun })
      setResult(null)
      await refreshJobs()
      setStartedJobId(data.job_id)
      toast.success(dryRun ? 'Preview started' : 'Sync started', 'It keeps running if you leave this page.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Could not start the sync.'))
      // It may have been refused because of a sync this page does not know about yet.
      refreshJobs()
    } finally {
      setStarting(null)
    }
  }

  const dismissResult = () => {
    setResult(null)
    setStartedJobId(null)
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
        {result &&
          !busy &&
          (result.dry_run && result.status === 'success' ? (
            <PreviewResult
              job={result}
              onDismiss={dismissResult}
              onStart={() => start(result.source_service)}
              starting={starting === 'sync'}
              startDisabled={!ready || Boolean(starting)}
            />
          ) : (
            <SyncResult job={result} onDismiss={dismissResult} />
          ))}

        {busy && startError}

        {busy && <LiveSyncCard job={activeJob} onCancel={cancel} cancelling={cancelling} />}

        {busy && stalled && (
          <Callout
            tone="warning"
            icon={TriangleAlert}
            title={stalled === 'queued' ? 'No worker has picked this sync up' : 'This sync has gone quiet'}
          >
            {stalled === 'queued'
              ? 'Check that the background worker is running. The sync starts as soon as it is.'
              : 'It has not reported progress for a while. If the worker was restarted, cancel this sync and start it again; it continues where it stopped.'}
          </Callout>
        )}

        {busy ? (
          !stalled && (
            <p className="text-center text-[13px] text-fg-subtle">
              It keeps running if you leave this page.{' '}
              {activeJob.dry_run ? 'A preview changes nothing.' : 'Cancelling keeps what it already added.'}
            </p>
          )
        ) : (
          <>
            <Card as="section" aria-label="Direction" className="p-4 sm:p-5">
              <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
                <ServiceSlot
                  role="From"
                  service={source}
                  account={accounts[source]}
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
                  account={accounts[target]}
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
                  Reads every playlist in your <span className="text-fg">{sourceName}</span> library and skips the tracks{' '}
                  <span className="text-fg">{targetName}</span> already has.
                </Step>
                <Step number={2}>
                  Searches <span className="text-fg">{targetName}</span> for the rest and scores the results on title,
                  artist and length. Close calls also get a cover-art comparison.
                </Step>
                <Step number={3}>
                  Adds matches that score <span className="tnum text-fg">{threshold}%</span> or higher to a playlist with
                  the same name, creating it if it does not exist.
                </Step>
                <Step number={4}>Sets everything else aside for you to review, and remembers your answers.</Step>
              </ol>
            </section>

            <Callout icon={Info} title="Good to know">
              A sync only adds tracks; nothing is removed or reordered on either side. Running it again adds only what is
              new. Preview shows what it would do without changing anything.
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
              <div className="ml-auto flex gap-2">
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => start(source, { dryRun: true })}
                  disabled={!ready || Boolean(starting)}
                  loading={starting === 'preview'}
                >
                  {starting !== 'preview' && <Eye className="h-4 w-4" aria-hidden="true" />}
                  Preview
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => start(source)}
                  disabled={!ready || Boolean(starting)}
                  loading={starting === 'sync'}
                >
                  {starting !== 'sync' && <Play className="h-4 w-4" aria-hidden="true" />}
                  Start sync
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Page>
  )
}
