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
import { Callout, Card, Dot, Eyebrow, Rows, Skeleton } from './ui/primitives'
import { useToast } from './ui/Toast'

/** One shore: a service, who is signed in there, and a way in when nobody is. */
function Shore({ role, service, account, connected, loaded, onConnect, pending }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-start p-5 sm:p-7 md:[&+&]:pl-14">
      <Eyebrow>{role}</Eyebrow>
      <p className="display mt-3 flex items-center gap-3 text-[32px] text-fg lg:text-[44px]">
        <ServiceIcon service={service} className="h-8 w-8 lg:h-10 lg:w-10" title="" />
        {serviceName(service)}
      </p>
      <div className="mt-4 flex min-h-9 max-w-full items-center gap-4">
        {!loaded ? (
          <Skeleton className="h-4 w-28" />
        ) : (
          <p className="flex min-w-0 items-center gap-2 text-[15px] text-fg-muted">
            <Dot tone={connected ? 'success' : 'accent'} />
            <span className="truncate">{connected ? account || 'Connected' : 'Not connected'}</span>
          </p>
        )}
        {loaded && !connected && (
          <Button variant="accent" size="sm" onClick={() => onConnect(service)} loading={pending === service}>
            Connect
          </Button>
        )}
      </div>
    </div>
  )
}

function Step({ number, children }) {
  return (
    <li className="grid grid-cols-[2.5rem_1fr] py-4">
      <span className="tnum text-xl font-extrabold leading-7 text-accent" aria-hidden="true">
        {number}
      </span>
      <span className="font-serif text-lg leading-7 text-fg-muted">{children}</span>
    </li>
  )
}

const STARTED_KEY = 'arion_started_job'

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
    <Page title="Sync" description="Copy every playlist from one library to the other." width="max-w-[1000px]">
      <div className="space-y-8">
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
            <p className="font-serif text-lg italic text-fg-subtle">
              It keeps running if you leave this page.{' '}
              {activeJob.dry_run ? 'A preview changes nothing.' : 'Cancelling keeps what it already added.'}
            </p>
          )
        ) : (
          <>
            <Card as="section" aria-label="Direction" className="relative flex flex-col divide-y-[1.5px] divide-line-strong md:flex-row md:divide-x-[1.5px] md:divide-y-0">
              <Shore
                role="From"
                service={source}
                account={accounts[source]}
                connected={connections[source]}
                loaded={connectionsLoaded}
                onConnect={connect}
                pending={pending}
              />
              <Shore
                role="To"
                service={target}
                account={accounts[target]}
                connected={connections[target]}
                loaded={connectionsLoaded}
                onConnect={connect}
                pending={pending}
              />
              <button
                type="button"
                onClick={() => setSource(target)}
                aria-label={`Swap direction. Currently ${sourceName} to ${targetName}`}
                title="Swap direction"
                className="group absolute right-5 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center !border-0 bg-fg text-canvas transition-colors hover:bg-accent hover:text-accent-fg md:left-1/2 md:right-auto md:-translate-x-1/2"
              >
                <ArrowLeftRight
                  className="h-5 w-5 rotate-90 transition-transform duration-300 group-active:rotate-[270deg] md:rotate-0 md:group-active:rotate-180"
                  aria-hidden="true"
                />
              </button>
            </Card>

            {startError}

            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
              <p className="font-serif text-lg text-fg-muted">
                {!connectionsLoaded
                  ? 'Checking your connections…'
                  : ready
                    ? `Ready to copy ${sourceName} playlists to ${targetName}.`
                    : 'Connect both services to start.'}
              </p>
              <div className="flex flex-wrap gap-3">
                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => start(source, { dryRun: true })}
                  disabled={!ready || Boolean(starting)}
                  loading={starting === 'preview'}
                >
                  {starting !== 'preview' && <Eye className="h-5 w-5" aria-hidden="true" />}
                  Preview
                </Button>
                <Button
                  variant="accent"
                  size="lg"
                  onClick={() => start(source)}
                  disabled={!ready || Boolean(starting)}
                  loading={starting === 'sync'}
                >
                  {starting !== 'sync' && <Play className="h-5 w-5" aria-hidden="true" />}
                  Start sync
                </Button>
              </div>
            </div>

            <section aria-labelledby="what-happens" className="!mt-16">
              <h2 id="what-happens" className="mb-4 text-xl font-extrabold tracking-[-0.02em] text-fg">
                What happens
              </h2>
              <Rows as="ol">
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
              </Rows>
            </section>

            <Callout icon={Info} title="Good to know">
              A sync only adds tracks; nothing is removed or reordered on either side. Running it again adds only what is
              new. Preview shows what it would do without changing anything.
            </Callout>
          </>
        )}
      </div>
    </Page>
  )
}
