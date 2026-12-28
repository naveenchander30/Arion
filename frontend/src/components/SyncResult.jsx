import { ArrowRight, Ban, Check, ChevronDown, Eye, Play, X } from 'lucide-react'
import { waitingForReview } from '../lib/appData'
import { cn } from '../lib/cn'
import { elapsedBetween, formatCount } from '../lib/format'
import { hrefFor } from '../lib/router'
import { Direction } from './brand'
import Button from './ui/Button'
import { Badge, Card } from './ui/primitives'

function Count({ value, children }) {
  return (
    <span className="whitespace-nowrap">
      <span className="tnum font-medium text-fg">{formatCount(value)}</span> {children}
    </span>
  )
}

/** Counts in one line, separated by dots. Zeroes are left out unless marked `always`. */
function Counts({ items, className }) {
  const shown = items.filter((item) => item.value || item.always)
  return (
    <p className={cn('text-sm text-fg-muted', className)}>
      {shown.map((item, index) => (
        <span key={item.label}>
          {index > 0 && ' · '}
          <Count value={item.value}>{item.label}</Count>
        </span>
      ))}
    </p>
  )
}

const OUTCOMES = {
  success: { title: 'Sync complete', icon: Check, tone: 'bg-success/15 text-success' },
  cancelled: { title: 'Sync cancelled', icon: Ban, tone: 'bg-surface-3 text-fg-muted' },
  failed: { title: 'Sync failed', icon: X, tone: 'bg-danger/15 text-danger' },
  preview: { title: 'Preview', icon: Eye, tone: 'bg-accent/15 text-accent' },
}

function Header({ outcome, children }) {
  const { title, icon: Icon, tone } = OUTCOMES[outcome]
  return (
    <div className="flex items-start gap-4">
      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', tone)} aria-hidden="true">
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold tracking-tight text-fg">{title}</h2>
        {children}
      </div>
    </div>
  )
}

function Notes({ notes }) {
  if (!notes?.length) return null
  return (
    <ul className="mt-4 space-y-1 border-t border-line pt-4 text-[13px] text-fg-muted">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  )
}

/** Shown after a sync that was started from this page has ended. */
export function SyncResult({ job, onDismiss }) {
  const took = job.completed_at ? elapsedBetween(job.started_at, job.completed_at) : null
  const toReview = waitingForReview(job)

  return (
    <Card as="section" aria-label="Sync result" className="animate-scale-in p-5 sm:p-6">
      <Header outcome={OUTCOMES[job.status] ? job.status : 'failed'}>
        {job.status === 'failed' && (
          <p className="mt-1 break-words text-sm text-fg-muted">{job.error_message || 'The server did not record a reason.'}</p>
        )}
        <Counts
          className="mt-1"
          items={[
            { value: job.added_tracks, label: 'added', always: true },
            { value: job.already_there, label: 'already there' },
            { value: toReview, label: 'to review' },
          ]}
        />
        {job.status === 'cancelled' && (
          <p className="mt-1 text-[13px] text-fg-subtle">What was added stays. Start the sync again to do the rest.</p>
        )}
        {job.status === 'success' && took && <p className="mt-1 text-[13px] text-fg-subtle">Took {took}</p>}
      </Header>
      <Notes notes={job.notes} />
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onDismiss}>
          {job.status === 'success' ? 'Done' : 'Dismiss'}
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

function PreviewPlaylist({ entry }) {
  const changes = entry.to_add + entry.to_review
  const hidden = changes - entry.tracks.length
  const summary = (
    <>
      <span className="min-w-0 flex-1 basis-40 truncate text-sm font-medium text-fg">
        {entry.playlist}
        {entry.creates_playlist && entry.to_add > 0 && <Badge className="ml-2 align-middle">New playlist</Badge>}
      </span>
      <Counts
        className="text-[13px]"
        items={[
          { value: entry.to_add, label: 'to add', always: changes === 0 && !entry.already_there },
          { value: entry.to_review, label: 'to review' },
          { value: entry.already_there, label: 'already there' },
          { value: entry.left_out, label: 'left out' },
        ]}
      />
    </>
  )
  const row = 'flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 sm:px-6'

  if (!changes) return <li className={cn(row, 'pr-[52px]')}>{summary}</li>
  return (
    <li>
      <details className="group">
        <summary
          className={cn(row, 'cursor-pointer list-none transition-colors hover:bg-surface-2/60 [&::-webkit-details-marker]:hidden')}
        >
          {summary}
          <ChevronDown className="h-4 w-4 shrink-0 text-fg-subtle transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <ul className="max-h-80 overflow-y-auto border-t border-line bg-surface-2/40 px-5 py-2 sm:px-6">
          {entry.tracks.map((track, index) => (
            <li key={`${track.title}-${index}`} className="flex items-baseline gap-3 py-1.5 text-[13px]">
              <span className="min-w-0 flex-1 truncate text-fg">
                {track.title} <span className="text-fg-subtle">{track.artists}</span>
              </span>
              <span className={cn('shrink-0', track.action === 'add' ? 'text-success' : 'text-warning')}>
                {track.action === 'add' ? 'Add' : track.reason ? `Review: ${track.reason}` : 'Review'}
              </span>
            </li>
          ))}
          {hidden > 0 && <li className="py-1.5 text-[13px] text-fg-subtle">and {formatCount(hidden)} more</li>}
        </ul>
      </details>
    </li>
  )
}

/** What a sync would do, playlist by playlist. */
export function PreviewResult({ job, onDismiss, onStart, starting, startDisabled }) {
  const playlists = job.preview || []
  return (
    <Card as="section" aria-label="Preview result" className="animate-scale-in overflow-hidden">
      <div className="p-5 sm:p-6">
        <Header outcome="preview">
          <Direction source={job.source_service} target={job.target_service} className="mt-1 text-[13px] text-fg-muted" />
          <Counts
            className="mt-2"
            items={[
              { value: job.added_tracks, label: 'to add', always: true },
              { value: job.failed_tracks, label: 'to review' },
              { value: job.already_there, label: 'already there' },
            ]}
          />
          <p className="mt-1 text-[13px] text-fg-subtle">Nothing has been changed.</p>
        </Header>
        <Notes notes={job.notes} />
      </div>
      {playlists.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {playlists.map((entry, index) => (
            <PreviewPlaylist key={`${entry.playlist}-${index}`} entry={entry} />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-4 sm:px-6">
        <Button variant="ghost" onClick={onDismiss}>
          Close
        </Button>
        <Button variant="primary" onClick={onStart} loading={starting} disabled={startDisabled}>
          {!starting && <Play className="h-4 w-4" aria-hidden="true" />}
          Run this sync
        </Button>
      </div>
    </Card>
  )
}
