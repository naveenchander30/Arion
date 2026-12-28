import { cn } from '../lib/cn'
import { elapsedBetween, formatCount } from '../lib/format'
import { useNow } from '../lib/useNow'
import { AlbumArt, Direction } from './brand'
import Crossing from './Crossing'
import Button from './ui/Button'
import { Badge, Card, StatusBadge } from './ui/primitives'

function Stat({ label, value }) {
  return (
    <div>
      <dt className="font-serif text-base italic text-fg-subtle">{label}</dt>
      <dd className="tnum text-2xl font-extrabold tracking-[-0.03em] text-fg">{value}</dd>
    </div>
  )
}

/**
 * The sync that is running right now: what is being matched, how far across it
 * is and how the counts are moving. `job` is the job detail from
 * GET /api/jobs/:id. Without `onCancel` the card is display only.
 */
export default function LiveSyncCard({ job, className, staticClock = false, onCancel, cancelling = false }) {
  const now = useNow(1000, { enabled: !staticClock })
  if (!job) return null

  const queued = job.status === 'pending'
  const art = job.current_track_image_url
  const elapsed = staticClock ? null : elapsedBetween(job.started_at, null, now)
  const percent = Math.max(0, Math.min(100, job.progress_percentage || 0))

  let title = job.current_playlist_name ? `Opening ${job.current_playlist_name}` : 'Reading your playlists'
  let detail = 'Matching starts in a moment.'
  if (queued) {
    title = 'Waiting for a worker'
    detail = 'The sync starts as soon as one is free.'
  } else if (job.current_track_name) {
    title = job.current_track_name
    detail = job.current_track_artist || 'Unknown artist'
  }

  return (
    <Card as="section" aria-label="Sync in progress" className={cn('p-5 sm:p-7', className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <StatusBadge status={job.status} />
          {job.dry_run && <Badge title="Nothing is changed">Preview</Badge>}
          <Direction short source={job.source_service} target={job.target_service} className="text-sm font-semibold text-fg-muted" />
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {elapsed && (
            <span className="tnum text-sm text-fg-subtle" title="Time since this sync started">
              {elapsed}
            </span>
          )}
          {onCancel && (
            <Button variant="secondary" size="sm" onClick={onCancel} loading={cancelling}>
              {cancelling ? 'Stopping' : 'Cancel'}
            </Button>
          )}
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Sync progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={queued ? undefined : percent}
        className="mt-5"
      >
        <Crossing progress={percent / 100} width={960} rise={70} count={52} dolphin={0.13} className="hidden sm:block" />
        <Crossing progress={percent / 100} width={420} rise={40} count={24} dolphin={0.2} className="sm:hidden" />
      </div>

      <div className="mt-5 flex items-center gap-4 sm:gap-5">
        <AlbumArt src={art} alt={art ? 'Album art' : ''} className="h-16 w-16 sm:h-20 sm:w-20" />
        <div className="min-w-0 flex-1" aria-live="off">
          <p className="truncate text-xl font-extrabold tracking-[-0.025em] text-fg sm:text-[28px] sm:leading-tight">{title}</p>
          <p className="truncate text-[15px] text-fg-muted">
            {detail}
            {job.current_track_name && job.current_playlist_name && !queued && (
              <span className="text-fg-subtle">
                {' '}
                in <span>{job.current_playlist_name}</span>
              </span>
            )}
          </p>
        </div>
        <span className="tnum shrink-0 text-3xl font-extrabold tracking-[-0.04em] text-fg sm:text-5xl">{queued ? '–' : `${percent}%`}</span>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
        <Stat label={job.dry_run ? 'To add' : 'Added'} value={formatCount(job.added_tracks)} />
        <Stat label="Already there" value={formatCount(job.already_there)} />
        <Stat label="To review" value={formatCount(job.failed_tracks)} />
        <Stat label="Playlists" value={job.total_playlists ? formatCount(job.total_playlists) : '–'} />
      </dl>
    </Card>
  )
}
