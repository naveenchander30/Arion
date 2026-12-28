import { useId, useMemo, useState } from 'react'
import { ArrowRight, Check, ChevronDown, Plus, Unplug } from 'lucide-react'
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
import SongMarks from './SongMarks'
import Button from './ui/Button'
import { Callout, Card, Rows, Segmented, Skeleton, StatusBadge } from './ui/primitives'

const INITIAL_ROWS = 8

function SetupStep({ number, done, title, description, action }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-3 px-5 py-5 sm:px-7">
      <span
        className={cn(
          'tnum flex h-9 w-9 shrink-0 items-center justify-center border-[1.5px] text-base font-extrabold',
          done ? 'border-success text-success' : 'border-line-strong text-fg',
        )}
        aria-hidden="true"
      >
        {done ? <Check className="h-5 w-5" /> : number}
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <p className={cn('text-[17px] font-bold', done ? 'text-fg-muted' : 'text-fg')}>
          {title}
          <span className="sr-only">{done ? ' (done)' : ' (to do)'}</span>
        </p>
        <p className="mt-0.5 text-[15px] text-fg-subtle">{description}</p>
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
      <div className="flex items-baseline justify-between gap-4 border-b border-line px-5 py-6 sm:px-7">
        <div>
          <h2 id="setup-title" className="display text-3xl text-fg">
            Get set up
          </h2>
          <p className="mt-2 font-serif text-lg text-fg-muted">Three steps and your playlists start moving.</p>
        </div>
        <span className="tnum shrink-0 font-serif text-base italic text-fg-subtle">{done} of 3 done</span>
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
                  ? 'Sign in with Spotify so Arion can read and add to your playlists.'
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
              <Button variant="primary" href={hrefFor('/sync')}>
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

/** What the recent syncs add up to, as a statement. */
function Totals({ totals, completed, failures }) {
  const { added, toReview, syncs } = totals
  return (
    <section aria-label="Totals">
      <p className="display text-[40px] text-fg sm:text-[56px] lg:text-[68px]">
        <span className="block">
          <span>{formatCount(added)}</span> {added === 1 ? 'song' : 'songs'} carried across.
        </span>{' '}
        {toReview > 0 && (
          <span className="block text-accent">
            <span>{formatCount(toReview)}</span> {toReview === 1 ? 'needs' : 'need'} you.
          </span>
        )}
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 font-serif text-lg text-fg-muted">
        <span>
          {formatCount(syncs)} {syncs === 1 ? 'sync' : 'syncs'}: <span>
            {completed} completed
            {failures > 0 && ` · ${failures} failed`}
          </span>
        </span>
        {toReview > 0 ? (
          <Link to="/review" className="inline-flex items-center gap-1.5 font-sans text-base font-bold text-fg underline decoration-accent decoration-2 underline-offset-[6px] hover:text-accent">
            Review them
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : (
          <span>Nothing needs your attention</span>
        )}
        <Button variant="primary" size="lg" href={hrefFor('/sync')} className="font-sans max-sm:mt-3 sm:ml-auto">
          <Plus className="h-5 w-5" aria-hidden="true" />
          New sync
        </Button>
      </div>
      {syncs >= 50 && <p className="mt-2 font-serif text-base italic text-fg-subtle">Totals cover your 50 most recent syncs.</p>}
    </section>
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
    <li>
      <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-6 gap-y-3 py-5 sm:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[290px_minmax(0,1fr)_minmax(210px,auto)] lg:gap-x-10">
        <div className="min-w-0">
          <Direction source={job.source_service} target={job.target_service} className="max-w-full text-[17px] font-bold text-fg" />
          <p className="mt-1 text-sm text-fg-subtle">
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

        <SongMarks
          added={job.added_tracks || 0}
          toReview={job.failed_tracks || 0}
          className="sm:order-last sm:col-span-2 lg:order-none lg:col-span-1"
        />

        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5 sm:flex-col sm:items-end">
          <StatusBadge status={job.status} />
          <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-[15px]">
            {active ? (
              <span className="tnum font-bold text-fg">{job.progress_percentage || 0}%</span>
            ) : job.status === 'success' && !job.dry_run && !job.added_tracks && !toReview && job.already_there > 0 ? (
              <span className="text-fg-muted">Already up to date</span>
            ) : (
              <span className="tnum text-fg-muted">
                <span className="font-bold text-fg">{formatCount(job.added_tracks)}</span> {job.dry_run ? 'to add' : 'added'}
              </span>
            )}
            {toReview > 0 && (
              <Link
                to={`/review/${job.id}`}
                className="tnum whitespace-nowrap font-bold text-fg underline decoration-accent decoration-2 underline-offset-[5px] hover:text-accent"
              >
                {formatCount(toReview)} to review
              </Link>
            )}
            {failed && (
              <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-controls={panelId}
                className="inline-flex items-center gap-1 font-bold text-fg underline decoration-danger decoration-2 underline-offset-[5px] hover:text-danger"
              >
                Why?
                <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {failed && open && (
        <div id={panelId} className="pb-5">
          {detail?.loading ? (
            <Skeleton className="h-11 w-full" />
          ) : (
            <p className="break-words border-l-4 border-danger bg-danger/10 px-4 py-3 font-mono text-sm leading-relaxed text-fg">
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
      <Skeleton className="h-14 w-full max-w-2xl" />
      <Skeleton className="mt-3 h-14 w-64" />
      <Rows as="div" className="mt-16">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="flex items-center gap-10 py-6">
            <Skeleton className="h-10 w-56" />
            <Skeleton className="hidden h-8 flex-1 sm:block" />
            <Skeleton className="ml-auto h-8 w-28" />
          </div>
        ))}
      </Rows>
    </div>
  )
}

/** What the marks in the history mean. */
function Legend() {
  return (
    <p className="mt-4 hidden flex-wrap gap-x-7 gap-y-1 font-serif text-base italic text-fg-subtle sm:flex" aria-hidden="true">
      {[
        ['h-3 bg-fg', 'Added'],
        ['h-4 bg-accent', 'Waiting for you'],
      ].map(([look, label]) => (
        <span key={label} className="inline-flex items-baseline gap-2">
          <span className={cn('w-[3px]', look)} />
          {label}
        </span>
      ))}
      <span className="ml-auto">One mark per song; in a long sync, one per few songs</span>
    </p>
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
      quiet
      description={description}
    >
      {!loaded ? (
        <LoadingState />
      ) : (
        <div className="space-y-14">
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
              <Totals totals={totals} completed={completed} failures={failures} />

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
                {rows.length > 0 ? (
                  <Rows>
                    {rows.map((job) => (
                      <JobRow key={job.id} job={job} now={now} />
                    ))}
                  </Rows>
                ) : (
                  <p className="border-y-[1.5px] border-fg py-10 font-serif text-lg text-fg-muted">No syncs match this filter.</p>
                )}
                {rows.length > 0 && <Legend />}
                {visible.length > INITIAL_ROWS && (
                  <Button variant="secondary" className="mt-6" onClick={() => setExpanded((value) => !value)}>
                    {expanded ? 'Show fewer' : `Show all ${visible.length}`}
                  </Button>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </Page>
  )
}
