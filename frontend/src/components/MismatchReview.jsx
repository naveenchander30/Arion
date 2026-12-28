import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CircleCheck, ExternalLink, RefreshCw, SearchX, TriangleAlert } from 'lucide-react'
import { endpoints, errorMessage, IS_DEMO } from '../api'
import { isActive, useAppData, waitingForReview } from '../lib/appData'
import { cn } from '../lib/cn'
import { AUTO_MATCH_THRESHOLD, serviceName } from '../lib/constants'
import { candidateUrl, formatCount, formatTrackLength, parseTargetInput, timeAgo, videoTypeLabel } from '../lib/format'
import { hrefFor, Link } from '../lib/router'
import { useNow } from '../lib/useNow'
import { AlbumArt, Confidence, Direction, ServiceIcon } from './brand'
import { Page } from './layout'
import Button from './ui/Button'
import { Badge, Callout, Card, EmptyState, Eyebrow, Field, Input, Kbd, Skeleton } from './ui/primitives'
import { useToast } from './ui/Toast'

const artistText = (artists) => (Array.isArray(artists) ? artists.filter(Boolean).join(', ') : artists || '')

/** /review: every recent sync that still has tracks waiting. */
function ReviewIndex() {
  const { jobs, jobsLoaded } = useAppData()
  const now = useNow(60_000)
  const waiting = jobs.filter((job) => waitingForReview(job) > 0)

  return (
    <Page
      title="Review"
      description="Tracks MuSync would not add on its own. Choose the right version, or leave them out."
      width="max-w-[760px]"
    >
      {!jobsLoaded ? (
        <Card className="divide-y divide-line" aria-busy="true">
          {[0, 1].map((key) => (
            <div key={key} className="flex items-center gap-4 px-5 py-4">
              <Skeleton className="h-4 w-52" />
              <Skeleton className="ml-auto h-5 w-24 rounded-full" />
            </div>
          ))}
        </Card>
      ) : waiting.length === 0 ? (
        <Card>
          <EmptyState
            icon={CircleCheck}
            title="Nothing to review"
            description="Every track in your recent syncs was matched with confidence."
            action={
              <Button variant="secondary" href={hrefFor('/sync')}>
                Start a sync
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {waiting.map((job) => (
              <li key={job.id}>
                <Link
                  to={`/review/${job.id}`}
                  className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-surface-2/60"
                >
                  <div className="min-w-0 flex-1">
                    <Direction source={job.source_service} target={job.target_service} className="text-sm font-medium text-fg" />
                    <p className="mt-0.5 text-[13px] text-fg-subtle">
                      {job.job_type === 'scheduled_sync' ? 'Scheduled sync' : 'Manual sync'} · {timeAgo(job.started_at, now)}
                    </p>
                  </div>
                  <Badge tone="warning">
                    <span className="tnum">{formatCount(job.failed_tracks)}</span> to review
                  </Badge>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-fg"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Page>
  )
}

function CandidateRow({ number, candidate, targetService, primary, busy, disabled, onUse }) {
  const artists = artistText(candidate.artists)
  const usable = Boolean(targetService === 'ytmusic' ? candidate.videoId : candidate.uri)
  // The sample tracks in the demo do not exist, so there is nothing to open.
  const listenUrl = IS_DEMO ? null : candidateUrl(targetService, candidate)
  const facts = [candidate.album_name, formatTrackLength(candidate.duration_ms), videoTypeLabel(candidate.videoType)].filter(Boolean)
  const title = candidate.title || 'Untitled'

  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-3 px-4 py-3.5 sm:px-5">
      <span className="hidden lg:block">
        <Kbd>{number}</Kbd>
      </span>
      <AlbumArt src={candidate.thumbnail_url} className="h-12 w-12" />
      <div className="min-w-0 flex-1 basis-44">
        <p className="truncate text-sm font-medium text-fg">{title}</p>
        <p className="truncate text-[13px] text-fg-muted">{artists || 'Unknown artist'}</p>
        {facts.length > 0 && <p className="truncate text-xs text-fg-subtle">{facts.join(' · ')}</p>}
        {candidate.reasons?.length > 0 && <p className="mt-0.5 text-xs text-warning">{candidate.reasons.join(' · ')}</p>}
      </div>
      <Confidence score={candidate.match_score} />
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {listenUrl && (
          <Button
            variant="ghost"
            size="icon"
            href={listenUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`Listen to ${title} on ${serviceName(targetService)} (opens in a new tab)`}
            title="Listen"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
        <Button
          variant={primary ? 'primary' : 'secondary'}
          size="sm"
          onClick={onUse}
          loading={busy}
          disabled={disabled || !usable}
          aria-label={`Use ${title}${artists ? ` by ${artists}` : ''}`}
        >
          Use this
        </Button>
      </div>
    </li>
  )
}

/** Paste a link when none of the candidates is right. */
function CustomLink({ targetService, hasCandidates, disabled, busy, onSubmit }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState(null)
  const isYouTube = targetService === 'ytmusic'

  const submit = (event) => {
    event.preventDefault()
    const parsed = parseTargetInput(targetService, value)
    if (parsed.error) {
      setError(parsed.error)
      return
    }
    setError(null)
    onSubmit(parsed.payload)
  }

  return (
    <form onSubmit={submit} noValidate>
      <Field
        label={hasCandidates ? 'None of these? Paste the right one' : 'Paste a link to the right track'}
        hint={isYouTube ? 'A YouTube Music or YouTube link, or the 11-character video ID.' : 'A Spotify track link, URI or ID.'}
        error={error}
      >
        {(fieldProps) => (
          <div className="flex gap-2">
            <Input
              {...fieldProps}
              mono
              value={value}
              onChange={(event) => {
                setValue(event.target.value)
                if (error) setError(null)
              }}
              placeholder={isYouTube ? 'https://music.youtube.com/watch?v=…' : 'https://open.spotify.com/track/…'}
              autoComplete="off"
              spellCheck={false}
              disabled={disabled}
            />
            <Button type="submit" variant="secondary" loading={busy} disabled={disabled}>
              Add
            </Button>
          </div>
        )}
      </Field>
    </form>
  )
}

/** /review/:jobId: work through one sync's unmatched tracks. */
function ReviewQueue({ jobId }) {
  const { refreshJobs } = useAppData()
  const toast = useToast()
  const now = useNow(60_000)
  const regionRef = useRef(null)

  const [status, setStatus] = useState('loading') // loading | ready | missing | error
  const [loadError, setLoadError] = useState(null)
  const [job, setJob] = useState(null)
  const [items, setItems] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [working, setWorking] = useState(null) // { itemId, key } while a resolve request is in flight

  const load = useCallback(async () => {
    setStatus('loading')
    try {
      const [jobResponse, reviewResponse] = await Promise.all([endpoints.jobs.getById(jobId), endpoints.sync.getReview(jobId)])
      const list = Array.isArray(reviewResponse.data) ? reviewResponse.data : []
      setJob(jobResponse.data)
      setItems(list)
      setSelectedId((current) => (list.some((item) => item.id === current) ? current : (list[0]?.id ?? null)))
      setStatus('ready')
    } catch (error) {
      if (error?.response?.status === 404) setStatus('missing')
      else {
        setLoadError(errorMessage(error, 'Could not load this review.'))
        setStatus('error')
      }
    }
  }, [jobId])

  useEffect(() => {
    load()
  }, [load])

  const index = items.findIndex((item) => item.id === selectedId)
  const selected = index === -1 ? null : items[index]
  const targetService = job?.target_service
  const sourceService = job?.source_service

  // Shortcuts only work while focus is inside the queue, so park focus there.
  const focusRegion = () => regionRef.current?.focus({ preventScroll: true })
  useEffect(() => {
    if (status === 'ready' && items.length > 0) focusRegion()
    // Run when the queue first appears, not on every resolved item.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  const move = (delta) => {
    if (items.length < 2 || index === -1) return
    setSelectedId(items[(index + delta + items.length) % items.length].id)
  }

  /** Answer one item, then move on to the next. */
  const settle = async (item, key, request, { title, detail, failure }) => {
    if (working) return
    setWorking({ itemId: item.id, key })
    try {
      await request()
      const at = items.findIndex((entry) => entry.id === item.id)
      const remaining = items.filter((entry) => entry.id !== item.id)
      setItems(remaining)
      setSelectedId(remaining.length ? remaining[Math.min(at, remaining.length - 1)].id : null)
      toast.success(title, detail)
      refreshJobs()
      focusRegion()
    } catch (error) {
      toast.error(failure, errorMessage(error))
    } finally {
      setWorking(null)
    }
  }

  const resolve = (item, payload, key, detail) =>
    settle(item, key, () => endpoints.sync.resolveMismatch(item.id, payload), {
      title: `Added to ${item.playlist_name || 'the playlist'}`,
      detail,
      failure: 'Could not add that track',
    })

  const leaveOut = (item) =>
    settle(item, 'leave-out', () => endpoints.sync.dismissMismatch(item.id), {
      title: `Left out “${item.track_name}”`,
      detail: 'Later syncs will leave it out too.',
      failure: 'Could not leave that track out',
    })

  const acceptCandidate = (item, candidate, position) => {
    const payload = targetService === 'ytmusic' ? { videoId: candidate.videoId } : { uri: candidate.uri }
    if (!Object.values(payload)[0]) return
    resolve(item, payload, `candidate-${position}`, `${candidate.title || 'Track'} · ${artistText(candidate.artists)}`)
  }

  const onKeyDown = (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
    const element = event.target
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName) || element.isContentEditable) return
    const key = event.key.toLowerCase()
    if (key === 'j' || key === 's') {
      event.preventDefault()
      move(1)
    } else if (key === 'k') {
      event.preventDefault()
      move(-1)
    } else if (/^[1-5]$/.test(key) && selected) {
      const candidate = selected.candidates?.[Number(key) - 1]
      if (candidate) {
        event.preventDefault()
        acceptCandidate(selected, candidate, Number(key) - 1)
      }
    }
  }

  const back = { to: '/review', label: 'All reviews' }

  if (status === 'loading') {
    return (
      <Page title="Review" back={back}>
        <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]" aria-busy="true">
          <Card className="hidden space-y-3 p-4 lg:block">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-12 w-full" />
            ))}
          </Card>
          <Card className="space-y-4 p-5">
            <Skeleton className="h-5 w-64" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </Card>
        </div>
      </Page>
    )
  }

  if (status === 'missing') {
    return (
      <Page title="Review" back={back}>
        <Card>
          <EmptyState icon={SearchX} title="That sync was not found" description="It may have been removed, or the link is out of date." />
        </Card>
      </Page>
    )
  }

  if (status === 'error') {
    return (
      <Page title="Review" back={back}>
        <Callout
          tone="danger"
          icon={TriangleAlert}
          title="Could not load this review"
          action={
            <Button variant="secondary" size="sm" onClick={load}>
              Try again
            </Button>
          }
        >
          {loadError}
        </Callout>
      </Page>
    )
  }

  const candidates = selected?.candidates || []
  const threshold = Math.round(AUTO_MATCH_THRESHOLD * 100)
  const searchFailed = selected?.reason?.startsWith('The search failed')
  const busyHere = selected && working?.itemId === selected.id

  return (
    <Page
      title="Review"
      back={back}
      description={
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <Direction source={sourceService} target={targetService} />
          <span className="text-fg-subtle">· {timeAgo(job?.started_at, now)}</span>
        </span>
      }
      actions={
        isActive(job) && (
          <Button variant="secondary" size="sm" onClick={load}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        )
      }
    >
      {isActive(job) && (
        <Callout icon={RefreshCw} className="mb-5">
          This sync is still running, so more tracks may land here. Refresh to see them.
        </Callout>
      )}

      {items.length === 0 ? (
        <Card>
          <EmptyState
            icon={CircleCheck}
            title="All caught up"
            description="Every track from this sync has been dealt with."
            action={
              <Button variant="secondary" href={hrefFor('/')}>
                Back to overview
              </Button>
            }
          />
        </Card>
      ) : (
        <div
          ref={regionRef}
          tabIndex={-1}
          role="group"
          aria-label={`Review queue, ${items.length} ${items.length === 1 ? 'track' : 'tracks'} left`}
          onKeyDown={onKeyDown}
          className="grid items-start gap-5 outline-none lg:grid-cols-[300px_minmax(0,1fr)]"
        >
          {/* Queue (desktop) */}
          <Card as="nav" aria-label="Tracks to review" className="hidden overflow-hidden lg:block">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <Eyebrow>Queue</Eyebrow>
              <span className="tnum text-xs text-fg-subtle">{items.length} left</span>
            </div>
            <ul className="max-h-[62vh] overflow-y-auto p-1.5">
              {items.map((item) => {
                const current = item.id === selectedId
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      aria-current={current ? 'true' : undefined}
                      className={cn(
                        'block w-full rounded-lg px-3 py-2.5 text-left transition-colors',
                        current ? 'bg-surface-2' : 'hover:bg-surface-2/60',
                      )}
                    >
                      <span className={cn('block truncate text-[13.5px] font-medium', current ? 'text-fg' : 'text-fg-muted')}>
                        {item.track_name}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-fg-subtle">{item.artist_names || 'Unknown artist'}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line px-4 py-3 text-xs text-fg-subtle">
              <span className="inline-flex items-center gap-1">
                <Kbd>J</Kbd>
                <Kbd>K</Kbd> move
              </span>
              <span className="inline-flex items-center gap-1">
                <Kbd>1</Kbd>–<Kbd>5</Kbd> choose
              </span>
              <span className="inline-flex items-center gap-1">
                <Kbd>S</Kbd> skip
              </span>
            </div>
          </Card>

          {/* The track being decided */}
          {selected && (
            <Card as="section" aria-label={`Deciding ${selected.track_name}`} className="overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 lg:hidden">
                <span className="tnum text-[13px] text-fg-muted">
                  {index + 1} of {items.length}
                </span>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" onClick={() => move(-1)} disabled={items.length < 2} aria-label="Previous track">
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => move(1)} disabled={items.length < 2} aria-label="Next track">
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>

              <div className="px-4 py-5 sm:px-5">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle">
                  <ServiceIcon service={sourceService} className="h-3.5 w-3.5" title="" />
                  <span>From {serviceName(sourceService)}</span>
                  {selected.playlist_name && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        in <span className="text-fg-muted">{selected.playlist_name}</span>
                      </span>
                    </>
                  )}
                </p>
                <h2 className="mt-2 text-lg font-semibold leading-snug tracking-tight text-fg">{selected.track_name}</h2>
                <p className="mt-0.5 text-sm text-fg-muted">
                  {selected.artist_names || 'Unknown artist'}
                  {selected.query_album_name && <span className="text-fg-subtle"> · {selected.query_album_name}</span>}
                </p>
                {selected.query_isrc && (
                  <p className="mt-1.5 font-mono text-xs text-fg-subtle">
                    ISRC <span className="text-fg-muted">{selected.query_isrc}</span>
                  </p>
                )}

                {searchFailed ? (
                  <Callout tone="danger" icon={TriangleAlert} title="The search for this track failed" className="mt-4">
                    <span className="break-words">{selected.reason.replace(/^The search failed: /, '')}</span>
                  </Callout>
                ) : (
                  <p className="mt-4 text-[13px] text-fg-subtle">
                    {candidates.length > 0 && 'The closest result is not certain: '}
                    <span className="font-medium text-fg-muted">{selected.reason}.</span>
                    {candidates.length > 0 && ` MuSync only adds on its own at ${threshold}% or higher.`}
                  </p>
                )}
              </div>

              {candidates.length > 0 && (
                <div className="border-t border-line">
                  <div className="px-4 pt-4 sm:px-5">
                    <Eyebrow>Closest on {serviceName(targetService)}</Eyebrow>
                  </div>
                  <ol className="mt-1 divide-y divide-line">
                    {candidates.map((candidate, position) => (
                      <CandidateRow
                        key={`${candidate.videoId || candidate.uri || 'candidate'}-${position}`}
                        number={position + 1}
                        candidate={candidate}
                        targetService={targetService}
                        primary={position === 0}
                        busy={busyHere && working.key === `candidate-${position}`}
                        disabled={Boolean(working)}
                        onUse={() => acceptCandidate(selected, candidate, position)}
                      />
                    ))}
                  </ol>
                </div>
              )}

              <div className="space-y-4 border-t border-line bg-surface-2/40 px-4 py-4 sm:px-5">
                <CustomLink
                  key={selected.id}
                  targetService={targetService}
                  hasCandidates={candidates.length > 0}
                  disabled={Boolean(working)}
                  busy={busyHere && working.key === 'custom'}
                  onSubmit={(payload) => resolve(selected, payload, 'custom', 'Added from the link you pasted.')}
                />
                <div className="flex justify-end gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => leaveOut(selected)}
                    loading={busyHere && working.key === 'leave-out'}
                    disabled={Boolean(working)}
                  >
                    Leave out for good
                  </Button>
                  {items.length > 1 && (
                    <Button variant="ghost" size="sm" onClick={() => move(1)} disabled={Boolean(working)}>
                      Skip for now
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          )}
        </div>
      )}
    </Page>
  )
}

export default function MismatchReview({ jobId }) {
  return jobId ? <ReviewQueue jobId={jobId} /> : <ReviewIndex />
}
