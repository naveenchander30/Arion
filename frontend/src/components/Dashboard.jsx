import { useId, useMemo, useState } from 'react'
import { ArrowRight, Check, ChevronDown, History, Plus, Unplug } from 'lucide-react'
import { endpoints, errorMessage } from '../api'
import { isActive, summarizeJobs, useAppData, waitingForReview } from '../lib/appData'
import { cn } from '../lib/cn'
import { SERVICE_IDS, serviceName } from '../lib/constants'
import { elapsedBetween, formatCount, formatDateTime, parseApiDate, timeAgo } from '../lib/format'
import { hrefFor, Link } from '../lib/router'
import { useCancel } from '../lib/useCancel'
import { useConnect } from '../lib/useConnect'
import { useNow } from '../lib/useNow'
import { Direction, ServiceIcon } from './brand'
import { Page, SectionHeading } from './layout'
import LiveSyncCard from './LiveSyncCard'
import Button from './ui/Button'
import { Badge, Callout, Card, Segmented, Skeleton, StatusBadge } from './ui/primitives'

const INITIAL_ROWS = 8

function SetupStep({ number, done, title, description, action }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-3 px-5 py-4">
      <span
        className={cn(
          'tnum flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
          done ? 'border-success/30 bg-success/15 text-success' : 'border-line-strong text-fg-subtle',
        )}
        aria-hidden="true"
      >
        {done ? <Check className="h-3.5 w-3.5" /> : number}
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <p className={cn('text-sm font-medium', done ? 'text-fg-muted' : 'text-fg')}>
          {title}
          <span className="sr-only">{done ? ' (done)' : ' (to do)'}</span>
        </p>
        <p className="mt-0.5 text-[13px] text-fg-subtle">{description}</p>
      </div>
      {action}
    </li>
  )
}

/** First-run guide: connect both libraries, then run a sync. */
function SetupChecklist({ connections, onConnect, pending }) {
  const bothConnected = SERVICE_IDS.every((id) => connections[id])
  const done = SERVICE_IDS.filter((id) => connections[id]).length

  return (
    <Card as="section" aria-labelledby="setup-title" className="overflow-hidden">
      <div className="flex items-baseline justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <h2 id="setup-title" className="text-[15px] font-semibold tracking-tight text-fg">
            Get set up
          </h2>
          <p className="mt-0.5 text-[13px] text-fg-muted">Three steps and your playlists start moving.</p>
        </div>
        <span className="tnum shrink-0 text-[13px] text-fg-subtle">{done} of 3 done</span>
      </div>
      <ol className="divide-y divide-line">
        {SERVICE_IDS.map((service, index) => (
          <SetupStep
            key={service}
            number={index + 1}
            done={connections[service]}
            title={`Connect ${serviceName(service)}`}
            description={
              connections[service]
                ? 'Connected.'
                : service === 'spotify'
                  ? 'Sign in with Spotify so MuSync can read and add to your playlists.'
                  : 'Hand over the session of a browser that is signed in. Takes about a minute.'
            }
            action={
              !connections[service] && (
                <Button variant="secondary" size="sm" onClick={() => onConnect(service)} loading={pending === service}>
                  <ServiceIcon service={service} className="h-4 w-4" title="" />
                  Connect
                </Button>
              )
            }
          />
        ))}
        <SetupStep
          number={3}
          done={false}
          title="Run your first sync"
          description={
            bothConnected ? 'Pick a direction and watch it match your library.' : 'Available once both services are connected.'
          }
          action={
            bothConnected ? (
              <Button variant="primary" size="sm" href={hrefFor('/sync')}>
                Start a sync
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            ) : null
          }
        />
      </ol>
    </Card>
  )
}

/**
 * A headline number. On phones it lies flat to save height: label and note on
 * the left, the number on the right across both rows. From `sm` up it stacks.
 */
function StatTile({ label, value, children }) {
  return (
    <Card className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-5 py-4 sm:block sm:p-5">
      <p className="text-[13px] text-fg-muted">{label}</p>
      <p className="col-start-2 row-span-2 row-start-1 text-[28px] font-semibold leading-none tracking-tight text-fg sm:mt-2">
        {value}
      </p>
      <div className="mt-1 text-[13px] text-fg-subtle sm:mt-3">{children}</div>
    </Card>
  )
}

function JobRow({ job, now }) {
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState(null)
  const panelId = useId()

  const failed = job.status === 'failed'
  const active = isActive(job)
  const toReview = waitingForReview(job)
  const took = !active && job.completed_at ? elapsedBetween(job.started_at, job.completed_at) : null
  const started = parseApiDate(job.started_at)

  // The list endpoint leaves out the error text, so fetch it only when asked for.
  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (!next || detail) return
    setDetail({ loading: true })
    try {
      const { data } = await endpoints.jobs.getById(job.id)
      setDetail({ message: data?.error_message || 'The server did not record a reason for this failure.' })
    } catch (error) {
      setDetail({ message: errorMessage(error, 'Could not load the details.') })
    }
  }

  return (
    <li className="border-t border-line first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-5 py-3.5">
        <div className="w-[104px] shrink-0">
          <StatusBadge status={job.status} />
        </div>

        <div className="min-w-0 flex-1 basis-56">
          <Direction source={job.source_service} target={job.target_service} className="text-sm font-medium text-fg" />
          <p className="mt-0.5 truncate text-[13px] text-fg-subtle">
            {job.dry_run ? 'Preview' : job.job_type === 'scheduled_sync' ? 'Scheduled' : 'Manual'}
            {started && (
              <>
                {' · '}
                <time dateTime={started.toISOString()} title={formatDateTime(started)}>
                  {timeAgo(started, now)}
                </time>
              </>
            )}
            {took && ` · took ${took}`}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {active ? (
            <span className="tnum font-mono text-[13px] text-fg-muted">{job.progress_percentage || 0}%</span>
          ) : job.status === 'success' && !job.dry_run && !job.added_tracks && !toReview && job.already_there > 0 ? (
            <span className="text-[13px] text-fg-muted">Already up to date</span>
          ) : (
            <span className="tnum text-[13px] text-fg-muted">
              <span className="font-medium text-fg">{formatCount(job.added_tracks)}</span> {job.dry_run ? 'to add' : 'added'}
            </span>
          )}
          {toReview > 0 && (
            <Link to={`/review/${job.id}`} className="rounded-full transition-opacity hover:opacity-80">
              <Badge tone="warning">
                <span className="tnum">{formatCount(toReview)}</span> to review
              </Badge>
            </Link>
          )}
          {failed && (
            <button
              type="button"
              onClick={toggle}
              aria-expanded={open}
              aria-controls={panelId}
              className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[13px] font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              Why?
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {failed && open && (
        <div id={panelId} className="px-5 pb-4">
          {detail?.loading ? (
            <Skeleton className="h-11 w-full" />
          ) : (
            <p className="break-words rounded-lg border border-danger/20 bg-danger/10 px-3 py-2.5 font-mono text-[13px] leading-relaxed text-fg">
              {detail?.message}
            </p>
          )}
        </div>
      )}
    </li>
  )
}

function LoadingState() {
  return (
    <div aria-busy="true" aria-label="Loading your syncs">
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <Card key={key} className="p-5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="mt-3 h-7 w-16" />
            <Skeleton className="mt-4 h-3.5 w-32" />
          </Card>
        ))}
      </div>
      <Card className="mt-8 divide-y divide-line">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="flex items-center gap-4 px-5 py-4">
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-4 w-48" />
            <Skeleton className="ml-auto h-4 w-20" />
          </div>
        ))}
      </Card>
    </div>
  )
}

const FILTERS = {
  all: () => true,
  success: (job) => job.status === 'success',
  failed: (job) => job.status === 'failed',
  review: (job) => waitingForReview(job) > 0,
}

/** Overview: what is happening now, what needs attention, and what has run. */
export default function Dashboard() {
  const { connections, connectionsLoaded, jobs, jobsLoaded, activeJob } = useAppData()
  const { connect, pending } = useConnect()
  const now = useNow(30_000)
  const [filter, setFilter] = useState('all')
  const [expanded, setExpanded] = useState(false)

  const totals = useMemo(() => summarizeJobs(jobs), [jobs])
  const { cancel, cancelling } = useCancel(activeJob)
  const counts = useMemo(
    () => ({
      success: jobs.filter(FILTERS.success).length,
      failed: jobs.filter(FILTERS.failed).length,
      review: jobs.filter(FILTERS.review).length,
    }),
    [jobs],
  )

  const completed = jobs.filter((job) => FILTERS.success(job) && !job.dry_run).length
  const failures = jobs.filter((job) => FILTERS.failed(job) && !job.dry_run).length

  const loaded = connectionsLoaded && jobsLoaded
  const firstRun = loaded && jobs.length === 0
  const disconnected = connectionsLoaded ? SERVICE_IDS.filter((id) => !connections[id]) : []
  const lastSuccess = jobs.find((job) => job.status === 'success' && !job.dry_run)

  const visible = jobs.filter(FILTERS[filter])
  const rows = expanded ? visible : visible.slice(0, INITIAL_ROWS)

  let description = 'Keep your Spotify and YouTube Music playlists in step.'
  if (activeJob) description = 'A sync is running. You can leave this page; it carries on in the background.'
  else if (lastSuccess) description = `Last successful sync started ${timeAgo(lastSuccess.started_at, now)}.`

  return (
    <Page
      title="Overview"
      description={description}
      actions={
        !firstRun && (
          <Button variant="primary" href={hrefFor('/sync')}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New sync
          </Button>
        )
      }
    >
      {!loaded ? (
        <LoadingState />
      ) : (
        <div className="space-y-8">
          {firstRun && <SetupChecklist connections={connections} onConnect={connect} pending={pending} />}

          {!firstRun &&
            disconnected.map((service) => (
              <Callout
                key={service}
                tone="warning"
                icon={Unplug}
                title={`${serviceName(service)} is not connected`}
                action={
                  <Button variant="secondary" size="sm" onClick={() => connect(service)} loading={pending === service}>
                    Reconnect
                  </Button>
                }
              >
                Syncs that use it cannot run until you sign in again.
              </Callout>
            ))}

          {activeJob && <LiveSyncCard job={activeJob} onCancel={cancel} cancelling={cancelling} />}

          {jobs.length > 0 && (
            <>
              <section aria-label="Totals">
                <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
                  <StatTile label="Tracks added" value={formatCount(totals.added)}>
                    {totals.added > 0 ? 'Across your recent syncs' : 'Nothing added yet'}
                  </StatTile>
                  <StatTile label="Waiting for review" value={formatCount(totals.toReview)}>
                    {totals.toReview > 0 ? (
                      <Link to="/review" className="inline-flex items-center gap-1 font-medium text-accent underline-offset-4 hover:underline">
                        Review them
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    ) : (
                      'Nothing needs your attention'
                    )}
                  </StatTile>
                  <StatTile label="Syncs run" value={formatCount(totals.syncs)}>
                    {completed} completed
                    {failures > 0 && ` · ${failures} failed`}
                  </StatTile>
                </div>
                {jobs.length >= 50 && (
                  <p className="mt-2.5 text-xs text-fg-subtle">Totals cover your 50 most recent syncs.</p>
                )}
              </section>

              <section aria-labelledby="history-title">
                <SectionHeading
                  title={<span id="history-title">Recent syncs</span>}
                  action={
                    <Segmented
                      label="Filter syncs"
                      size="sm"
                      value={filter}
                      onChange={(value) => {
                        setFilter(value)
                        setExpanded(false)
                      }}
                      options={[
                        { value: 'all', label: 'All', count: jobs.length },
                        { value: 'success', label: 'Completed', count: counts.success },
                        { value: 'failed', label: 'Failed', count: counts.failed },
                        { value: 'review', label: 'To review', count: counts.review },
                      ]}
                    />
                  }
                />
                <Card className="overflow-hidden">
                  {rows.length > 0 ? (
                    <ul>
                      {rows.map((job) => (
                        <JobRow key={job.id} job={job} now={now} />
                      ))}
                    </ul>
                  ) : (
                    <div className="flex flex-col items-center px-6 py-10 text-center">
                      <History className="h-5 w-5 text-fg-subtle" aria-hidden="true" />
                      <p className="mt-3 text-sm text-fg-muted">No syncs match this filter.</p>
                    </div>
                  )}
                  {visible.length > INITIAL_ROWS && (
                    <div className="border-t border-line px-3 py-2">
                      <Button variant="ghost" size="sm" className="w-full" onClick={() => setExpanded((value) => !value)}>
                        {expanded ? 'Show fewer' : `Show all ${visible.length}`}
                      </Button>
                    </div>
                  )}
                </Card>
              </section>
            </>
          )}
        </div>
      )}
    </Page>
  )
}
